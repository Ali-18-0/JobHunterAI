import html
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from .models import AgentLog, EaseApplyApplication, InboxMessage, Job, User

SCRIPT_STYLE_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)
HTML_TAG_RE = re.compile(r"<[^>]+>")
CTRL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def sanitize_inbox_text(raw: Optional[str], max_len: int = 4000) -> str:
    """Strip HTML/scripts/control chars and normalize whitespace safely before persistence or display."""
    if not raw:
        return ""
    text = str(raw)
    text = SCRIPT_STYLE_RE.sub(" ", text)
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"</(?:p|div|li|tr|h[1-6])>", "\n", text, flags=re.IGNORECASE)
    text = HTML_TAG_RE.sub(" ", text)
    text = html.unescape(text)
    text = CTRL_CHARS_RE.sub("", text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    return text.strip()[:max_len]


def _company_slug_email(company: Optional[str]) -> str:
    clean = re.sub(r"[^a-z0-9]", "", (company or "").lower())
    if len(clean) >= 3:
        return f"careers@{clean[:24]}.com"
    return "no-reply@jobhunter.ai"


def _fmt_applied_on(dt: Optional[datetime]) -> str:
    if not dt:
        return datetime.now(timezone.utc).strftime("%b %d, %Y • %I:%M %p UTC")
    try:
        return dt.strftime("%b %d, %Y • %I:%M %p UTC")
    except Exception:
        return str(dt)


def _serialize_inbox_item(row: InboxMessage) -> Dict[str, Any]:
    return {
        "id": row.id,
        "user_id": row.user_id,
        "category": row.category or "message",
        "sender_name": sanitize_inbox_text(row.sender_name, 200) or "JobHunter AI",
        "sender_email": sanitize_inbox_text(row.sender_email, 200) or None,
        "company": sanitize_inbox_text(row.company, 200) or None,
        "role_title": sanitize_inbox_text(row.role_title, 200) or None,
        "subject": sanitize_inbox_text(row.subject, 300) or "Update",
        "body_text": sanitize_inbox_text(row.body_text, 4000),
        "status_badge": sanitize_inbox_text(row.status_badge, 40) or "Received",
        "applied_on": sanitize_inbox_text(row.applied_on, 80) or None,
        "job_id": row.job_id,
        "is_read": bool(row.is_read),
        "is_deleted": bool(row.is_deleted),
        "source": row.source or "system",
        "created_at": row.created_at,
    }


def get_inbox_counts(db: Session, user_id: int) -> Dict[str, int]:
    rows = (
        db.query(InboxMessage.category, InboxMessage.is_read)
        .filter(InboxMessage.user_id == user_id, InboxMessage.is_deleted == False)
        .all()
    )
    counts = {"all": 0, "message": 0, "alert": 0, "update": 0, "unread": 0}
    for cat, is_read in rows:
        counts["all"] += 1
        c_key = (cat or "message").lower()
        if c_key in ("message", "alert", "update"):
            counts[c_key] += 1
        if not bool(is_read):
            counts["unread"] += 1
    return counts


def sync_inbox_events_for_user(db: Session, user: User) -> Dict[str, Any]:
    """
    Idempotently ingest recent Ease Apply outcomes, top matched job alerts,
    and scan summary updates into inbox_messages for `user`.
    Never duplicates existing (or soft-deleted) event_keys.
    """
    existing_keys = {
        r[0]
        for r in db.query(InboxMessage.event_key)
        .filter(InboxMessage.user_id == user.id, InboxMessage.event_key.isnot(None))
        .all()
        if r[0]
    }
    first_name = (user.full_name or "there").strip().split(" ")[0]
    created = 0

    def _add_if_new(event_key: str, **fields) -> None:
        nonlocal created
        if event_key in existing_keys:
            return
        existing_keys.add(event_key)
        row = InboxMessage(
            user_id=user.id,
            event_key=event_key,
            category=fields.get("category", "message"),
            sender_name=sanitize_inbox_text(fields.get("sender_name"), 200) or "JobHunter AI",
            sender_email=sanitize_inbox_text(fields.get("sender_email"), 200) or None,
            company=sanitize_inbox_text(fields.get("company"), 200) or None,
            role_title=sanitize_inbox_text(fields.get("role_title"), 200) or None,
            subject=sanitize_inbox_text(fields.get("subject"), 300) or "Notification",
            body_text=sanitize_inbox_text(fields.get("body_text"), 3500),
            status_badge=sanitize_inbox_text(fields.get("status_badge"), 40) or "Received",
            applied_on=sanitize_inbox_text(fields.get("applied_on"), 80) or None,
            job_id=fields.get("job_id"),
            is_read=bool(fields.get("is_read", False)),
            is_deleted=False,
            source=fields.get("source", "system"),
        )
        if fields.get("created_at"):
            row.created_at = fields["created_at"]
        db.add(row)
        created += 1

    # 1. Recent Ease Apply applications (up to 15 latest)
    ea_apps = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.user_id == user.id)
        .order_by(EaseApplyApplication.id.desc())
        .limit(15)
        .all()
    )
    for app in ea_apps:
        ekey = f"ea:{app.id}:{app.status}"
        comp = app.company or "Employer"
        role = app.title or "Role"
        when_str = _fmt_applied_on(app.sent_at or app.created_at)

        if app.status == "sent":
            _add_if_new(
                ekey,
                category="message",
                sender_name=f"{comp} Careers",
                sender_email=_company_slug_email(comp),
                company=comp,
                role_title=role,
                subject=f"Application received for {role}",
                body_text=(
                    f"Hi {first_name},\n\n"
                    f"Your application for the {role} position at {comp} was submitted via Ease Apply ({app.channel}). "
                    f"Your selected CV and profile details were attached cleanly.\n\n"
                    f"You can monitor updates or check the original posting anytime from your JobHunter AI workspace.\n\n"
                    f"Best regards,\n{comp} Recruiting / Ease Apply"
                ),
                status_badge="Received",
                applied_on=when_str,
                job_id=app.job_id,
                source="ease_apply",
                created_at=app.sent_at or app.created_at,
            )
        elif app.status == "pending_approval":
            _add_if_new(
                ekey,
                category="update",
                sender_name=f"{comp} Careers",
                sender_email=_company_slug_email(comp),
                company=comp,
                role_title=role,
                subject=f"Queued for approval: {role}",
                body_text=(
                    f"Hi {first_name},\n\n"
                    f"Your Ease Apply application for {role} at {comp} is queued and waiting for your approval.\n\n"
                    f"Review it in Ease Apply or reply `/easeapply approve {app.id}` on WhatsApp to submit."
                ),
                status_badge="Under Review",
                applied_on=when_str,
                job_id=app.job_id,
                source="ease_apply",
                created_at=app.created_at,
            )
        elif app.status in ("failed", "expired", "removed_blocked", "needs_cv"):
            reason = sanitize_inbox_text(app.error_reason, 300) or "Submission could not be completed automatically."
            _add_if_new(
                ekey,
                category="alert",
                sender_name="Ease Apply Alert",
                sender_email="alerts@jobhunter.ai",
                company=comp,
                role_title=role,
                subject=f"Action needed: {role} at {comp}",
                body_text=(
                    f"Hi {first_name},\n\n"
                    f"Ease Apply could not auto-submit your application for {role} at {comp} "
                    f"(Status: {app.status.replace('_', ' ')}, Retries: {int(getattr(app, 'retry_count', 0) or 0)}/4).\n\n"
                    f"Details: {reason}\n\n"
                    f"Tip: For blocked portals (Indeed/LinkedIn), open the direct job link manually to apply."
                ),
                status_badge="Alert",
                applied_on=when_str,
                job_id=app.job_id,
                source="ease_apply",
                created_at=app.created_at,
            )

    # 2. Top high-match discovered jobs (up to 4 latest >= 60%)
    top_jobs = (
        db.query(Job)
        .filter(Job.user_id == user.id, Job.is_active == True, Job.match_score >= 60.0)
        .order_by(Job.match_score.desc(), Job.id.desc())
        .limit(4)
        .all()
    )
    for j in top_jobs:
        ekey = f"job_rec:{j.id}"
        sc = int(round(float(j.match_score or 0)))
        comp = j.company or "Company"
        loc = j.location or "Remote"
        reason = sanitize_inbox_text(j.match_reason, 280) or f"Strong {sc}% skill alignment with your uploaded CV."
        _add_if_new(
            ekey,
            category="alert",
            sender_name=f"{comp} Careers",
            sender_email=_company_slug_email(comp),
            company=comp,
            role_title=j.title,
            subject=f"Job Recommendation: {j.title} ({sc}% Match)",
            body_text=(
                f"Hi {first_name},\n\n"
                f"Based on your CV profile, we found a {sc}% match for {j.title} at {comp} ({loc} • {j.job_type or 'Full-time'} • {j.work_mode or 'On-site'}).\n\n"
                f"Why it matches: {reason}\n\n"
                f"Open Job List to review full requirements, generate an AI Cover Letter, or queue in Ease Apply."
            ),
            status_badge="Alert",
            applied_on=_fmt_applied_on(j.created_at),
            job_id=j.id,
            source="system",
            created_at=j.created_at,
        )

    # 3. Latest scan execution summaries (up to 3 distinct runs)
    recent_logs = (
        db.query(AgentLog)
        .filter(AgentLog.user_id == user.id, AgentLog.level.in_(("SUCCESS", "ERROR")))
        .order_by(AgentLog.id.desc())
        .limit(12)
        .all()
    )
    seen_runs = set()
    for lg in recent_logs:
        run_key = lg.run_id or f"log_{lg.id}"
        if run_key in seen_runs:
            continue
        seen_runs.add(run_key)
        if len(seen_runs) > 3:
            break
        ekey = f"scan_run:{run_key}"
        clean_msg = sanitize_inbox_text(lg.message, 400)
        is_err = (lg.level or "").upper() == "ERROR"
        _add_if_new(
            ekey,
            category="update" if not is_err else "alert",
            sender_name="System Alert",
            sender_email="system@jobhunter.ai",
            company="JobHunter AI",
            role_title="Auto-Scan Report",
            subject="Scan Completed — New Job Summary" if not is_err else "Scan Alert — Attention Needed",
            body_text=(
                f"Hi {first_name},\n\n"
                f"{clean_msg}\n\n"
                f"Visit Scan History for the full step-by-step trace or Job List to inspect newly discovered matches."
            ),
            status_badge="Alert" if is_err else "Received",
            applied_on=_fmt_applied_on(lg.created_at),
            source="system",
            created_at=lg.created_at,
        )

    if created > 0:
        db.commit()

    counts = get_inbox_counts(db, user.id)
    return {"synced": created, "unread_count": counts["unread"], "counts": counts}


def list_inbox_messages(
    db: Session,
    user: User,
    category: Optional[str] = None,
    q: Optional[str] = None,
    unread_only: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> Dict[str, Any]:
    # Auto-sync once if inbox has zero messages so new users immediately see their real activity
    total_any = db.query(InboxMessage.id).filter(InboxMessage.user_id == user.id).first()
    if total_any is None:
        sync_inbox_events_for_user(db, user)

    query = db.query(InboxMessage).filter(
        InboxMessage.user_id == user.id,
        InboxMessage.is_deleted == False,
    )
    cat_low = (category or "all").strip().lower()
    if cat_low in ("message", "messages"):
        query = query.filter(InboxMessage.category == "message")
    elif cat_low in ("alert", "alerts"):
        query = query.filter(InboxMessage.category == "alert")
    elif cat_low in ("update", "updates"):
        query = query.filter(InboxMessage.category == "update")

    if unread_only:
        query = query.filter(InboxMessage.is_read == False)

    q_clean = (q or "").strip()
    if q_clean:
        like = f"%{q_clean}%"
        query = query.filter(
            or_(
                InboxMessage.sender_name.ilike(like),
                InboxMessage.company.ilike(like),
                InboxMessage.role_title.ilike(like),
                InboxMessage.subject.ilike(like),
                InboxMessage.body_text.ilike(like),
            )
        )

    total = query.count()
    lim = max(1, min(100, int(limit or 50)))
    off = max(0, int(offset or 0))
    rows = (
        query.order_by(InboxMessage.created_at.desc(), InboxMessage.id.desc())
        .offset(off)
        .limit(lim)
        .all()
    )
    counts = get_inbox_counts(db, user.id)
    return {
        "items": [_serialize_inbox_item(r) for r in rows],
        "total": total,
        "unread_count": counts["unread"],
        "counts": counts,
    }
