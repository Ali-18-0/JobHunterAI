import httpx
from ..config import settings
from ..models import Job

async def send_telegram_message(text: str, bot_token: str = "", chat_id: str = "") -> bool:
    token = bot_token or settings.telegram_bot_token
    cid = chat_id or settings.telegram_chat_id
    if not token or not cid:
        return False

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": cid,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True
    }
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            return resp.status_code == 200
    except Exception:
        return False

def format_job_telegram_alert(job: Job) -> str:
    eligibility = "Fresher / Student Friendly" if job.is_fresher_friendly else "Standard / Entry-to-Mid"
    posted = job.posted_at[:10] if job.posted_at else "Not specified"
    deadline = job.deadline if job.deadline else "Not specified"
    cv_name = job.best_cv_name or "General CV"
    reason = job.match_reason or "Relevant IT/CS role"

    return (
        f"🚀 <b>New Job Match ({job.match_score}%)</b>\n\n"
        f"💼 <b>Role:</b> {job.title}\n"
        f"🏢 <b>Company:</b> {job.company}\n"
        f"📍 <b>Location:</b> {job.location} ({job.work_mode})\n"
        f"📌 <b>Type:</b> {job.job_type} | 💰 <b>Stipend:</b> {job.stipend_status}\n"
        f"🎓 <b>Eligibility:</b> {eligibility}\n"
        f"📅 <b>Posted:</b> {posted} | ⏳ <b>Deadline:</b> {deadline}\n\n"
        f"📄 <b>Best CV:</b> {cv_name}\n"
        f"✨ <b>Why it matches:</b> {reason}\n\n"
        f"🔗 <a href='{job.apply_url}'>Apply Now</a>"
    )