import base64
import os
import re
import smtplib
from datetime import datetime, timezone
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

import httpx
from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .models import AppSettings, CVProfile, EaseApplyApplication, EaseApplySettings, Job, User
from .notifier import BREVO_API_URL, is_brevo_configured

NO_CV_ERROR_MSG = "You cannot access Ease Apply because no CV is uploaded. Please upload a CV first."
MULTI_CV_REQUIRED_MSG = "You have multiple CVs uploaded. Please select which CV to use for Ease Apply first."
EMAIL_CONSENT_REQUIRED_MSG = (
    "Email consent is OFF. Please enable 'Use my email address to apply to jobs with my selected CV' first."
)
BLOCKED_PORTAL_MSG = (
    "Indeed and LinkedIn auto-apply is Coming Soon (automated login is strictly disabled)."
)
MAX_EASE_APPLY_RETRIES = 4

TRACKING_PARAMS = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "trk", "fbclid", "gclid"}
APPLY_EMAIL_RE = re.compile(
    r"\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b"
)
PREFERRED_HIRING_PREFIXES = ("careers", "jobs", "hr", "hiring", "talent", "recruit", "apply", "people")


def is_playwright_env_enabled() -> bool:
    return (os.getenv("ENABLE_PLAYWRIGHT_FALLBACK") or "").strip().lower() in ("1", "true", "yes", "on")


def normalize_apply_url(raw_url: Optional[str]) -> str:
    url = str(raw_url or "").strip()
    if not url:
        return ""
    if url.lower().startswith("mailto:"):
        return url.lower().split("?")[0].strip()
    try:
        p = urlparse(url)
        kept = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=False) if k.lower() not in TRACKING_PARAMS]
        clean_path = re.sub(r"/{2,}", "/", p.path or "").rstrip("/")
        return urlunparse((p.scheme.lower(), p.netloc.lower(), clean_path, "", urlencode(kept, doseq=True), ""))
    except Exception:
        return url.rstrip("/")


def classify_apply_channel(apply_url: Optional[str], description: Optional[str] = "") -> Tuple[str, Optional[str]]:
    """
    Three-pronged channel classifier:
      - indeed / linkedin -> ("blocked_portal", None)
      - mailto: or hiring email in description -> ("gmail", target_email)
      - public ATS / external web form -> ("http_form", None)
    """
    url = (apply_url or "").strip()
    low_url = url.lower()

    if "linkedin.com" in low_url or "indeed.com" in low_url:
        return "blocked_portal", None

    if low_url.startswith("mailto:"):
        addr = url[7:].split("?")[0].strip()
        if "@" in addr:
            return "gmail", addr

    # Look for explicit hiring email in job description
    if description:
        found = APPLY_EMAIL_RE.findall(description)
        for addr in found:
            local_part = addr.split("@")[0].lower()
            if any(local_part.startswith(pref) for pref in PREFERRED_HIRING_PREFIXES):
                return "gmail", addr

    return "http_form", None


def can_retry_application(app_row: EaseApplyApplication) -> bool:
    if not app_row:
        return False
    if app_row.channel == "blocked_portal":
        return False
    if bool(getattr(app_row, "auto_removed", False)):
        return False
    if app_row.status not in ("failed", "needs_cv"):
        return False
    return int(getattr(app_row, "retry_count", 0) or 0) < MAX_EASE_APPLY_RETRIES


def serialize_ease_apply_application(a: EaseApplyApplication) -> Dict[str, Any]:
    retries = int(getattr(a, "retry_count", 0) or 0)
    auto_rem = bool(getattr(a, "auto_removed", False))
    return {
        "id": a.id,
        "user_id": a.user_id,
        "job_id": a.job_id,
        "normalized_url": a.normalized_url,
        "company": a.company,
        "title": a.title,
        "cv_id": a.cv_id,
        "channel": a.channel,
        "status": a.status,
        "retry_count": retries,
        "max_retries": MAX_EASE_APPLY_RETRIES,
        "auto_removed": auto_rem,
        "can_retry": can_retry_application(a),
        "error_reason": a.error_reason,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "sent_at": a.sent_at.isoformat() if a.sent_at else None,
    }


def compute_job_apply_eligibility(
    apply_url: Optional[str],
    description: Optional[str],
    ea_cfg: Optional[EaseApplySettings],
    cv_count: int,
    playwright_env_enabled: Optional[bool] = None,
) -> Dict[str, Any]:
    """Compute per-job Ease Apply eligibility badge and channel metadata."""
    pw_env = is_playwright_env_enabled() if playwright_env_enabled is None else bool(playwright_env_enabled)
    url = (apply_url or "").strip()
    channel, target_email = classify_apply_channel(url, description or "")

    # 1. Blocked portals (Indeed / LinkedIn) are ALWAYS non-applicable for auto-queue
    if channel == "blocked_portal":
        return {
            "channel": "blocked_portal",
            "code": "blocked_portal",
            "badge": "🚫 Blocked (Indeed / LinkedIn)",
            "detail": "Auto-login disabled (Coming Soon) — open the external link manually to apply.",
            "can_auto_queue": False,
            "playwright_active": False,
        }

    # 2. Missing CV or no direct apply channel
    if cv_count <= 0:
        return {
            "channel": "needs_cv",
            "code": "needs_cv",
            "badge": "⚠️ Needs CV / Check",
            "detail": "Upload a CV first to unlock Ease Apply for this job.",
            "can_auto_queue": False,
            "playwright_active": False,
        }

    if channel == "gmail" and target_email:
        email_on = bool(ea_cfg and ea_cfg.use_user_email_enabled)
        if email_on:
            return {
                "channel": "gmail",
                "code": "email_apply",
                "badge": "✉️ Email Apply",
                "detail": f"Direct hiring email ({target_email}) & user email consent enabled.",
                "can_auto_queue": True,
                "playwright_active": False,
            }
        return {
            "channel": "gmail",
            "code": "email_consent_off",
            "badge": "✉️ Email Apply (Consent OFF)",
            "detail": f"Hiring email ({target_email}) found — enable User Email Consent in Ease Apply to send.",
            "can_auto_queue": True,
            "playwright_active": False,
        }

    if not url or not url.lower().startswith(("http://", "https://")):
        return {
            "channel": "needs_cv",
            "code": "needs_cv",
            "badge": "⚠️ Needs CV / Check",
            "detail": "No direct application URL or hiring email available.",
            "can_auto_queue": False,
            "playwright_active": False,
        }

    pw_user = bool(ea_cfg and ea_cfg.playwright_fallback_enabled)
    pw_active = bool(pw_env and pw_user)
    if pw_active:
        return {
            "channel": "playwright",
            "code": "form_playwright_on",
            "badge": "🌐 Form / Playwright (Active)",
            "detail": "Public ATS/web form — server Playwright fallback is active.",
            "can_auto_queue": True,
            "playwright_active": True,
        }

    return {
        "channel": "http_form",
        "code": "form_playwright_off",
        "badge": "🌐 Form / Playwright (Disabled)",
        "detail": "Public ATS/web form — Playwright fallback is disabled (HTTP check only; manual apply may be needed).",
        "can_auto_queue": True,
        "playwright_active": False,
    }


def get_or_create_ease_apply_settings(db: Session, user_id: int) -> EaseApplySettings:
    ea = db.query(EaseApplySettings).filter(EaseApplySettings.user_id == user_id).first()
    if not ea:
        ea = EaseApplySettings(
            user_id=user_id,
            enabled=False,
            use_user_email_enabled=False,
            selected_cv_id=None,
            mode="approval",
            daily_cap=10,
            playwright_fallback_enabled=False,
        )
        db.add(ea)
        db.commit()
        db.refresh(ea)
    return ea


def get_user_cvs_ordered(db: Session, user_id: int) -> List[CVProfile]:
    return (
        db.query(CVProfile)
        .filter(CVProfile.user_id == user_id)
        .order_by(CVProfile.id.desc())
        .all()
    )


def validate_cv_gate(
    db: Session,
    user_id: int,
    ea_cfg: EaseApplySettings,
    require_selected_if_multi: bool = True,
) -> Tuple[List[CVProfile], Optional[CVProfile]]:
    """
    Strict CV Security Gate:
      - 0 CVs -> HTTP 400 NO_CV_ERROR_MSG
      - 1 CV -> auto-bind selected_cv_id to that single CV
      - 2+ CVs -> require explicit valid selected_cv_id when require_selected_if_multi=True
    """
    cvs = get_user_cvs_ordered(db, user_id)
    if not cvs:
        raise HTTPException(status_code=400, detail=NO_CV_ERROR_MSG)

    cv_by_id = {c.id: c for c in cvs}
    selected = cv_by_id.get(ea_cfg.selected_cv_id) if ea_cfg.selected_cv_id else None

    if len(cvs) == 1:
        single = cvs[0]
        if ea_cfg.selected_cv_id != single.id:
            ea_cfg.selected_cv_id = single.id
            db.commit()
            db.refresh(ea_cfg)
        return cvs, single

    # Multiple CVs exist
    if selected is None:
        if ea_cfg.selected_cv_id is not None:
            ea_cfg.selected_cv_id = None
            db.commit()
            db.refresh(ea_cfg)
        if require_selected_if_multi:
            raise HTTPException(status_code=400, detail=MULTI_CV_REQUIRED_MSG)
    return cvs, selected


def count_sent_today(db: Session, user_id: int) -> int:
    now_utc = datetime.now(timezone.utc)
    start_of_day = now_utc.replace(hour=0, minute=0, second=0, microsecond=0)
    return (
        db.query(EaseApplyApplication)
        .filter(
            EaseApplyApplication.user_id == user_id,
            EaseApplyApplication.status == "sent",
            EaseApplyApplication.sent_at >= start_of_day,
        )
        .count()
    )


def find_duplicate_application(
    db: Session,
    user_id: int,
    normalized_url: str,
    company: str,
    title: str,
) -> Optional[EaseApplyApplication]:
    active_statuses = ("pending_approval", "sent")
    if normalized_url:
        by_url = (
            db.query(EaseApplyApplication)
            .filter(
                EaseApplyApplication.user_id == user_id,
                EaseApplyApplication.normalized_url == normalized_url,
                EaseApplyApplication.status.in_(active_statuses),
            )
            .first()
        )
        if by_url:
            return by_url

    comp_low = (company or "").strip().lower()
    title_low = (title or "").strip().lower()
    if comp_low and title_low:
        return (
            db.query(EaseApplyApplication)
            .filter(
                EaseApplyApplication.user_id == user_id,
                func.lower(EaseApplyApplication.company) == comp_low,
                func.lower(EaseApplyApplication.title) == title_low,
                EaseApplyApplication.status.in_(active_statuses),
            )
            .first()
        )
    return None


def _find_cv_physical_file(upload_dir: str, user_id: int, cv: CVProfile) -> Optional[str]:
    if not upload_dir or not os.path.isdir(upload_dir) or not cv or not cv.filename:
        return None
    base_name = os.path.basename(cv.filename)
    prefix = f"user_{user_id}_"
    matches = []
    try:
        for fname in os.listdir(upload_dir):
            if fname.startswith(prefix) and fname.endswith(f"_{base_name}"):
                fpath = os.path.join(upload_dir, fname)
                if os.path.isfile(fpath):
                    matches.append(fpath)
    except Exception:
        return None
    if not matches:
        return None
    matches.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    return matches[0]


async def _send_gmail_application(
    db: Session,
    user: User,
    cv: CVProfile,
    target_email: str,
    job_title: str,
    company: str,
    upload_dir: str,
) -> Tuple[bool, Optional[str]]:
    """Send job application email + CV attachment using user's connected email / SMTP or Brevo (Reply-To user email)."""
    user_cfg = db.query(AppSettings).filter(AppSettings.user_id == user.id).first()
    cv_path = _find_cv_physical_file(upload_dir, user.id, cv)
    subject = f"Application for {job_title} — {user.full_name}"
    skills_str = (cv.extracted_skills or "Relevant technical & professional skills")[:350]
    summary_str = (cv.ai_summary or f"Experienced candidate applying for {job_title}.")[:500]
    html_body = (
        f"<div style='font-family:Arial,sans-serif;line-height:1.6;color:#0f172a;'>"
        f"<p>Dear {company} Hiring Team,</p>"
        f"<p>I am writing to apply for the <strong>{job_title}</strong> position at <strong>{company}</strong>. "
        f"Please find my resume (<strong>{cv.filename}</strong>) attached for your review.</p>"
        f"<p><strong>Profile Summary:</strong> {summary_str}</p>"
        f"<p><strong>Key Skills:</strong> {skills_str}</p>"
        f"<p>Best regards,<br/><strong>{user.full_name}</strong><br/>{user.email}</p>"
        f"</div>"
    )

    # 1. Prefer user's own connected Gmail SMTP credentials if configured
    if user_cfg and (user_cfg.smtp_email or "").strip() and (user_cfg.smtp_app_password or "").strip():
        try:
            msg = MIMEMultipart()
            msg["Subject"] = subject
            msg["From"] = formataddr((user.full_name, user_cfg.smtp_email.strip()))
            msg["To"] = target_email
            msg["Reply-To"] = user.email
            msg.attach(MIMEText(html_body, "html"))
            if cv_path and os.path.isfile(cv_path):
                with open(cv_path, "rb") as f:
                    part = MIMEApplication(f.read(), Name=cv.filename)
                part["Content-Disposition"] = f'attachment; filename="{cv.filename}"'
                msg.attach(part)
            with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=15) as server:
                server.login(user_cfg.smtp_email.strip(), user_cfg.smtp_app_password.replace(" ", "").strip())
                server.sendmail(user_cfg.smtp_email.strip(), [target_email], msg.as_string())
            return True, None
        except Exception as exc:
            return False, f"Connected Gmail SMTP send failed: {exc}"

    # 2. Fall back to Brevo HTTPS REST API with user's email as Reply-To + base64 CV attachment
    if is_brevo_configured():
        api_key = (os.getenv("BREVO_API_KEY") or "").strip()
        sender_email = (os.getenv("BREVO_SENDER_EMAIL") or "").strip()
        payload: Dict[str, Any] = {
            "sender": {"name": user.full_name, "email": sender_email},
            "replyTo": {"name": user.full_name, "email": user.email},
            "to": [{"email": target_email}],
            "subject": subject,
            "htmlContent": html_body,
        }
        if cv_path and os.path.isfile(cv_path):
            try:
                with open(cv_path, "rb") as f:
                    b64 = base64.b64encode(f.read()).decode("ascii")
                payload["attachment"] = [{"name": cv.filename, "content": b64}]
            except Exception:
                pass
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    BREVO_API_URL,
                    headers={"api-key": api_key, "Content-Type": "application/json", "Accept": "application/json"},
                    json=payload,
                )
            if 200 <= resp.status_code < 300:
                return True, None
            return False, f"Brevo API error HTTP {resp.status_code}: {resp.text[:180]}"
        except Exception as exc:
            return False, f"Brevo API send failed: {exc}"

    return False, "No email delivery provider configured (connect Gmail SMTP in Settings or configure Brevo)."


async def _try_playwright_form_submit(
    apply_url: str,
    user: User,
    cv_path: Optional[str],
) -> Tuple[bool, Optional[str]]:
    """Headless Playwright fallback for JS-rendered public ATS forms (only when ENABLE_PLAYWRIGHT_FALLBACK=true)."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return False, "Playwright is not installed on the server (install playwright + chromium to enable headless form fallback)."

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, args=["--no-sandbox", "--disable-dev-shm-usage"])
            page = await browser.new_page()
            await page.goto(apply_url, wait_until="domcontentloaded", timeout=25000)

            # Check for login wall or CAPTCHA — strictly refuse bypass
            body_text = (await page.inner_text("body") or "").lower()
            if any(k in body_text for k in ("captcha", "verify you are human", "sign in to apply", "log in to apply")):
                await browser.close()
                return False, "Portal requires login or CAPTCHA verification — please apply manually via the link."

            # Fill standard name & email inputs if present
            name_parts = (user.full_name or "Applicant").strip().split(" ", 1)
            first_name = name_parts[0]
            last_name = name_parts[1] if len(name_parts) > 1 else ""

            for sel, val in (
                ('input[name*="first" i]', first_name),
                ('input[name*="last" i]', last_name),
                ('input[name="name" i], input[placeholder*="full name" i]', user.full_name),
                ('input[type="email"], input[name*="email" i]', user.email),
            ):
                if not val:
                    continue
                loc = page.locator(sel).first
                if await loc.count() > 0 and await loc.is_visible():
                    await loc.fill(val)

            if cv_path and os.path.isfile(cv_path):
                file_loc = page.locator('input[type="file"]').first
                if await file_loc.count() > 0:
                    await file_loc.set_input_files(cv_path)

            submit_btn = page.locator('button[type="submit"], input[type="submit"]').first
            if await submit_btn.count() > 0 and await submit_btn.is_visible():
                await submit_btn.click()
                await page.wait_for_timeout(2000)
                await browser.close()
                return True, None

            await browser.close()
            return False, "Could not locate a public submit button on this ATS form — please apply manually."
    except Exception as exc:
        return False, f"Playwright submission error: {type(exc).__name__}: {exc}"


async def _submit_public_ats_form(
    apply_url: str,
    user: User,
    cv: CVProfile,
    ea_cfg: EaseApplySettings,
    upload_dir: str,
) -> Tuple[bool, str, Optional[str]]:
    """
    Fast httpx check/submission for public ATS forms; falls back to Playwright only when
    ENABLE_PLAYWRIGHT_FALLBACK=true AND user enabled playwright_fallback_enabled.
    Returns (ok, final_channel, error_reason).
    """
    cv_path = _find_cv_physical_file(upload_dir, user.id, cv)

    # Quick HTTP reachability & public form detection
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            resp = await client.get(apply_url, headers={"User-Agent": "JobHunterAI-EaseApply/1.0"})
        if resp.status_code >= 400:
            return False, "http_form", f"Job portal returned HTTP {resp.status_code}."
        html_low = (resp.text or "").lower()
        if any(k in html_low for k in ("captcha", "cloudflare", "sign in to continue")):
            return False, "http_form", "Portal has login or anti-bot verification — please apply directly via the link."
    except Exception as exc:
        return False, "http_form", f"Could not reach application URL: {type(exc).__name__}: {exc}"

    # Use headless Playwright fallback if enabled on both server env and user settings
    if is_playwright_env_enabled() and bool(ea_cfg.playwright_fallback_enabled):
        ok, err = await _try_playwright_form_submit(apply_url, user, cv_path)
        return ok, "playwright", err

    return (
        False,
        "http_form",
        "External web form requires headless Playwright fallback (enable Playwright in Ease Apply settings + server ENABLE_PLAYWRIGHT_FALLBACK=true) or direct manual apply.",
    )


async def execute_ease_apply_application(
    db: Session,
    user: User,
    ea_cfg: EaseApplySettings,
    app_row: EaseApplyApplication,
    cv: Optional[CVProfile],
    upload_dir: str,
) -> EaseApplyApplication:
    """Execute a queued/approved Ease Apply application across the 3-channel router with retry cap (4) & auto-remove."""

    def _record_failure(reason: str, default_status: str = "failed") -> EaseApplyApplication:
        next_retries = int(getattr(app_row, "retry_count", 0) or 0) + 1
        app_row.retry_count = next_retries
        if next_retries >= MAX_EASE_APPLY_RETRIES:
            app_row.status = "expired"
            app_row.auto_removed = True
            app_row.error_reason = (
                f"{reason} (Reached {next_retries}/{MAX_EASE_APPLY_RETRIES} attempts — auto-removed from active retry queue.)"
            )
        else:
            app_row.status = default_status
            app_row.error_reason = reason
        db.commit()
        db.refresh(app_row)
        return app_row

    # Hard guard: already expired or blocked
    if app_row.channel == "blocked_portal" or app_row.status == "removed_blocked":
        app_row.channel = "blocked_portal"
        app_row.status = "removed_blocked"
        app_row.auto_removed = True
        app_row.error_reason = f"{BLOCKED_PORTAL_MSG} Auto-removed from retry queue."
        db.commit()
        db.refresh(app_row)
        return app_row

    if int(getattr(app_row, "retry_count", 0) or 0) >= MAX_EASE_APPLY_RETRIES:
        app_row.status = "expired"
        app_row.auto_removed = True
        app_row.error_reason = (
            f"Retry limit reached ({MAX_EASE_APPLY_RETRIES}/{MAX_EASE_APPLY_RETRIES}) — auto-removed from active retry queue."
        )
        db.commit()
        db.refresh(app_row)
        return app_row

    if not cv:
        return _record_failure(NO_CV_ERROR_MSG, default_status="needs_cv")

    if not bool(ea_cfg.use_user_email_enabled):
        return _record_failure(EMAIL_CONSENT_REQUIRED_MSG)

    sent_today = count_sent_today(db, user.id)
    cap = max(1, int(ea_cfg.daily_cap or 10))
    if sent_today >= cap:
        return _record_failure(f"Daily Ease Apply cap reached ({sent_today}/{cap}). Resets at 00:00 UTC.")

    job_obj = db.query(Job).filter(Job.id == app_row.job_id, Job.user_id == user.id).first() if app_row.job_id else None
    raw_url = (job_obj.apply_url if job_obj else None) or app_row.normalized_url
    desc = (job_obj.description if job_obj else "") or ""

    channel, target_email = classify_apply_channel(raw_url, desc)
    app_row.channel = channel
    app_row.cv_id = cv.id

    if channel == "blocked_portal":
        app_row.status = "removed_blocked"
        app_row.auto_removed = True
        app_row.error_reason = f"{BLOCKED_PORTAL_MSG} Auto-removed from retry queue."
        db.commit()
        db.refresh(app_row)
        return app_row

    if channel == "gmail" and target_email:
        ok, err = await _send_gmail_application(
            db=db,
            user=user,
            cv=cv,
            target_email=target_email,
            job_title=app_row.title,
            company=app_row.company,
            upload_dir=upload_dir,
        )
        if ok:
            app_row.status = "sent"
            app_row.sent_at = datetime.now(timezone.utc)
            app_row.error_reason = None
            app_row.auto_removed = False
            if job_obj:
                job_obj.status = "applied"
            db.commit()
            db.refresh(app_row)
            return app_row
        return _record_failure(err or "Email application delivery failed.")

    ok, final_channel, err = await _submit_public_ats_form(
        apply_url=raw_url,
        user=user,
        cv=cv,
        ea_cfg=ea_cfg,
        upload_dir=upload_dir,
    )
    app_row.channel = final_channel
    if ok:
        app_row.status = "sent"
        app_row.sent_at = datetime.now(timezone.utc)
        app_row.error_reason = None
        app_row.auto_removed = False
        if job_obj:
            job_obj.status = "applied"
        db.commit()
        db.refresh(app_row)
        return app_row
    return _record_failure(err or "Public ATS form submission failed.")


def serialize_ease_apply_overview(db: Session, user: User, ea_cfg: EaseApplySettings) -> Dict[str, Any]:
    cvs = get_user_cvs_ordered(db, user.id)
    cv_by_id = {c.id: c for c in cvs}
    selected_cv = cv_by_id.get(ea_cfg.selected_cv_id) if ea_cfg.selected_cv_id else None
    if len(cvs) == 1 and selected_cv is None:
        ea_cfg.selected_cv_id = cvs[0].id
        db.commit()
        db.refresh(ea_cfg)
        selected_cv = cvs[0]

    apps = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.user_id == user.id)
        .order_by(EaseApplyApplication.id.desc())
        .limit(50)
        .all()
    )
    sent_today = count_sent_today(db, user.id)
    cap = max(1, int(ea_cfg.daily_cap or 10))
    pw_env = is_playwright_env_enabled()

    counts = {
        "pending_approval": 0,
        "sent": 0,
        "failed": 0,
        "expired": 0,
        "removed_blocked": 0,
        "duplicate": 0,
        "needs_cv": 0,
    }
    for a in apps:
        if a.status in counts:
            counts[a.status] += 1

    return {
        "max_retries": MAX_EASE_APPLY_RETRIES,
        "settings": {
            "enabled": bool(ea_cfg.enabled),
            "use_user_email_enabled": bool(ea_cfg.use_user_email_enabled),
            "selected_cv_id": selected_cv.id if selected_cv else None,
            "mode": ea_cfg.mode if ea_cfg.mode in ("approval", "auto") else "approval",
            "daily_cap": cap,
            "playwright_fallback_enabled": bool(ea_cfg.playwright_fallback_enabled),
        },
        "cv_gate": {
            "cv_count": len(cvs),
            "locked_no_cv": len(cvs) == 0,
            "needs_cv_selection": len(cvs) > 1 and selected_cv is None,
            "lock_message": NO_CV_ERROR_MSG if len(cvs) == 0 else (MULTI_CV_REQUIRED_MSG if len(cvs) > 1 and selected_cv is None else ""),
            "selected_cv": (
                {"id": selected_cv.id, "name": selected_cv.name, "filename": selected_cv.filename, "target_role": selected_cv.target_role}
                if selected_cv
                else None
            ),
            "cvs": [
                {"id": c.id, "name": c.name, "filename": c.filename, "target_role": c.target_role}
                for c in cvs
            ],
        },
        "usage": {
            "sent_today": sent_today,
            "daily_cap": cap,
            "remaining_today": max(0, cap - sent_today),
        },
        "channels": {
            "gmail": {
                "label": "Gmail / Email Apply",
                "status": "ready" if bool(ea_cfg.use_user_email_enabled) else "consent_required",
                "user_email": user.email,
            },
            "http_form": {
                "label": "Public ATS Form + Playwright",
                "status": "playwright_ready" if (pw_env and bool(ea_cfg.playwright_fallback_enabled)) else "http_only",
                "playwright_env_enabled": pw_env,
            },
            "portals": {
                "label": "Indeed & LinkedIn Auto-Apply",
                "status": "coming_soon",
                "message": BLOCKED_PORTAL_MSG,
            },
        },
        "counts": counts,
        "applications": [serialize_ease_apply_application(a) for a in apps],
    }
