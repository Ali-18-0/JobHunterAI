from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from ..database import SessionLocal
from ..models import User, AppSettings, Job, AgentLog
from .collector import run_job_collection
from .matcher import match_all_jobs_with_cvs
from .telegram import send_telegram_message
from .email_service import send_email_alert

def log_agent(db: Session, user_id: int, level: str, message: str):
    db.add(AgentLog(user_id=user_id, level=level, message=message))
    db.commit()

def classify_source_group(source: str) -> str:
    s = (source or "").lower()
    if s in ["remotive", "arbeitnow"]:
        return "Source 1: Global Remote APIs (Remotive & Arbeitnow)"
    if s == "linkedin":
        return "Source 2: LinkedIn Public Jobs"
    if s == "jsearch":
        return "Source 3: JSearch Live Aggregator (LinkedIn, Indeed & Glassdoor)"
    return "Other Sources"

def group_jobs_by_source(jobs: list[Job]) -> list[tuple[str, list[Job]]]:
    order = [
        "Source 1: Global Remote APIs (Remotive & Arbeitnow)",
        "Source 2: LinkedIn Public Jobs",
        "Source 3: JSearch Live Aggregator (LinkedIn, Indeed & Glassdoor)",
        "Other Sources"
    ]
    buckets = {k: [] for k in order}
    for j in jobs:
        buckets[classify_source_group(j.source)].append(j)
    return [(k, buckets[k]) for k in order if buckets[k]]

def format_telegram_digest(jobs: list[Job]) -> str:
    lines = [f"<b>JobHunter AI — {len(jobs)} New Matched Opportunities</b>\n"]
    grouped = group_jobs_by_source(jobs[:12])

    for group_title, group_jobs in grouped:
        lines.append(f"<b>=== {group_title} ({len(group_jobs)}) ===</b>")
        for j in group_jobs:
            badge = f"[{j.job_type} | {j.stipend_status}]" if j.job_type in ["Internship", "Trainee"] else f"[{j.job_type}]"
            lines.append(
                f"• <b>{j.title}</b> at <b>{j.company}</b>\n"
                f"  Match: {j.match_score}% ({j.best_cv_name or 'General'}) | {badge}\n"
                f"  Mode: {j.work_mode} | Location: {j.location or 'Remote'}\n"
                f"  Apply: {j.apply_url}\n"
            )
    return "\n".join(lines)

def format_email_digest(jobs: list[Job], user_name: str) -> str:
    grouped = group_jobs_by_source(jobs[:20])
    sections_html = ""

    for group_title, group_jobs in grouped:
        cards = ""
        for j in group_jobs:
            cards += f"""
            <div style="border:1px solid #e2e8f0; border-radius:10px; padding:14px; margin-bottom:10px; background:#ffffff;">
                <h3 style="margin:0 0 6px 0; color:#1e293b; font-size:15px;">{j.title} — <span style="color:#4f46e5;">{j.company}</span></h3>
                <p style="margin:0 0 8px 0; font-size:13px; color:#475569;">
                    <strong>Match:</strong> {j.match_score}% ({j.best_cv_name or 'General'}) |
                    <strong>Type:</strong> {j.job_type} ({j.stipend_status}) |
                    <strong>Mode:</strong> {j.work_mode} |
                    <strong>Location:</strong> {j.location or 'Remote'}
                </p>
                <a href="{j.apply_url}" style="display:inline-block; background:#4f46e5; color:#fff; padding:7px 14px; border-radius:6px; text-decoration:none; font-size:12px; font-weight:bold;">
                    Apply Directly
                </a>
            </div>
            """
        sections_html += f"""
        <div style="margin-top:20px; margin-bottom:16px;">
            <div style="background:#eef2ff; border-left:4px solid #4f46e5; padding:8px 12px; border-radius:6px; margin-bottom:10px;">
                <strong style="color:#312e81; font-size:14px;">{group_title} ({len(group_jobs)} Jobs)</strong>
            </div>
            {cards}
        </div>
        """

    return f"""
    <div style="font-family:Arial,sans-serif; max-width:650px; margin:auto; background:#f8fafc; padding:20px; border-radius:12px;">
        <h2 style="color:#0f172a; margin-bottom:4px;">JobHunter AI — New Job Digest for {user_name}</h2>
        <p style="color:#64748b; font-size:14px; margin-top:0;">Found <strong>{len(jobs)}</strong> new opportunities matching your uploaded CV profile(s), organized by source:</p>
        {sections_html}
    </div>
    """

async def run_user_agent_cycle(user_id: int) -> dict:
    db: Session = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            return {"status": "skipped", "reason": "User inactive or not found"}

        cfg = db.query(AppSettings).filter(AppSettings.user_id == user_id).first()
        if not cfg:
            cfg = AppSettings(user_id=user_id)
            db.add(cfg)
            db.commit()

        log_agent(db, user_id, "INFO", "Starting job discovery cycle across active sources...")
        collected = await run_job_collection(db, user_id)
        matched = match_all_jobs_with_cvs(db, user_id)

        query = db.query(Job).filter(
            Job.user_id == user_id,
            Job.notified == False,
            Job.match_score >= cfg.min_match_score
        )
        if cfg.include_internships_trainee and not cfg.include_regular_jobs:
            query = query.filter(Job.job_type.in_(["Internship", "Trainee"]))
        elif cfg.include_regular_jobs and not cfg.include_internships_trainee:
            query = query.filter(~Job.job_type.in_(["Internship", "Trainee"]))

        new_matches = query.order_by(Job.match_score.desc()).all()

        tg_sent = False
        email_sent = False

        if new_matches:
            if cfg.telegram_bot_token and cfg.telegram_chat_id:
                tg_msg = format_telegram_digest(new_matches)
                tg_sent = await send_telegram_message(tg_msg, cfg.telegram_bot_token, cfg.telegram_chat_id)

            if cfg.email_enabled and cfg.smtp_email and cfg.smtp_app_password and cfg.recipient_emails:
                html_body = format_email_digest(new_matches, user.full_name)
                email_sent = send_email_alert(
                    cfg.smtp_email,
                    cfg.smtp_app_password,
                    cfg.recipient_emails,
                    f"JobHunter AI: {len(new_matches)} New Matched Jobs Found",
                    html_body
                )

            if tg_sent or email_sent:
                for j in new_matches:
                    j.notified = True
                db.commit()

        now = datetime.now()
        cfg.last_run_at = now.strftime("%Y-%m-%d %I:%M %p")
        cfg.next_run_at = (now + timedelta(hours=cfg.search_interval_hours)).strftime("%Y-%m-%d %I:%M %p")
        db.commit()

        summary = (
            f"Cycle complete: +{collected['total_added']} new jobs "
            f"(Global: {collected['remotive_added'] + collected['arbeitnow_added']}, "
            f"LinkedIn: {collected['linkedin_added']}, JSearch: {collected['jsearch_added']}). "
            f"Matched: {len(new_matches)} | Telegram: {'Sent' if tg_sent else 'Skipped'} | Email: {'Sent' if email_sent else 'Skipped'}"
        )
        log_agent(db, user_id, "SUCCESS", summary)
        return {
            "status": "completed",
            "collected": collected,
            "matched": matched,
            "notified_count": len(new_matches),
            "telegram_sent": tg_sent,
            "email_sent": email_sent,
            "last_run_at": cfg.last_run_at,
            "next_run_at": cfg.next_run_at
        }
    except Exception as e:
        log_agent(db, user_id, "ERROR", f"Agent cycle failed: {str(e)}")
        return {"status": "error", "detail": str(e)}
    finally:
        db.close()

async def run_full_agent_cycle():
    db: Session = SessionLocal()
    try:
        active_users = db.query(User).filter(User.is_active == True).all()
        user_ids = [u.id for u in active_users]
    finally:
        db.close()

    results = {}
    for uid in user_ids:
        db_check = SessionLocal()
        cfg = db_check.query(AppSettings).filter(AppSettings.user_id == uid).first()
        auto_enabled = cfg.auto_search_enabled if cfg else True
        db_check.close()

        if auto_enabled:
            results[uid] = await run_user_agent_cycle(uid)
    return results