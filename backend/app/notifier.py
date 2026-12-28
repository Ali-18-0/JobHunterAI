import asyncio
import os
import random
import re
import smtplib
import time
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import formataddr
import httpx

_WHATSAPP_SEND_LOCK: asyncio.Lock | None = None
_LAST_WHATSAPP_SEND_TS: float = 0.0


def normalize_whatsapp_number(raw: str | None) -> str:
    """Normalize a WhatsApp phone number to digits with country code (e.g. 03001234567 -> 923001234567)."""
    if not raw:
        return ""
    digits = re.sub(r"\D", "", str(raw))
    if digits.startswith("00"):
        digits = digits[2:]
    if len(digits) == 11 and digits.startswith("03"):
        digits = "92" + digits[1:]
    if 10 <= len(digits) <= 15:
        return digits
    return ""


def _format_date_ymd(raw: str | None) -> str:
    """Format ISO-like date/datetime strings as YYYY-MM-DD (stripping T...Z / time suffixes)."""
    if not raw:
        return ""
    s = str(raw).strip()
    if not s:
        return ""
    m = re.match(r"^(\d{4}-\d{2}-\d{2})(?:[T\s].*)?$", s)
    if m:
        return m.group(1)
    return s


def _should_send_boundary_note() -> bool:
    val = os.getenv("WHATSAPP_DIGEST_BOUNDARY_NOTE", "true").strip().lower()
    return val not in ("0", "false", "no", "off")


def _clean_snippet(text: str | None, max_len: int = 140) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"<[^>]+>", " ", str(text))
    # Strip raw markdown/code fences and JSON-like braces so WhatsApp cards stay crisp
    cleaned = re.sub(r"```[\s\S]*?```", " ", cleaned)
    cleaned = re.sub(r"[`*_~#\[\]{}]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if not cleaned:
        return ""
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 1].rsplit(" ", 1)[0].rstrip(" ,;:-") + "…"


def _clean_apply_url(raw_url: str | None) -> str:
    u = str(raw_url or "").strip()
    if not u or " " in u:
        return ""
    if u.startswith("http://") or u.startswith("https://"):
        return u
    return ""


_NUM_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"]


def _ordinal_badge(idx: int) -> str:
    return _NUM_EMOJIS[idx - 1] if 1 <= idx <= len(_NUM_EMOJIS) else f"#{idx}"


def _format_whatsapp_job_card(idx: int, job) -> str:
    title = (getattr(job, "title", "") or "Untitled Role").strip()
    company = (getattr(job, "company", "") or "Company").strip()
    raw_score = getattr(job, "match_score", None)
    url = _clean_apply_url(getattr(job, "apply_url", None))

    loc = (getattr(job, "location", "") or "").strip()
    work_mode = (getattr(job, "work_mode", "") or "").strip()
    job_type = (getattr(job, "job_type", "") or "").strip()
    loc_parts = []
    if loc:
        loc_parts.append(loc)
    mode_bits = [b for b in (work_mode, job_type) if b and b.lower() not in ("unknown", "unspecified")]
    if mode_bits:
        loc_parts.append(f"({' • '.join(mode_bits)})" if loc else " • ".join(mode_bits))
    loc_text = " ".join(loc_parts) if loc_parts else "Location N/A"

    lines = [
        "━━━━━━━━━━━━━━━━━━━━",
        f"{_ordinal_badge(idx)} *{title}*",
        f"🏢 {company} | 📍 {loc_text}",
    ]
    if raw_score is not None and float(raw_score) > 0:
        lines.append(f"📊 Match: *{int(round(float(raw_score)))}%*")

    summary = _clean_snippet(getattr(job, "description", None), max_len=140) or _clean_snippet(
        getattr(job, "match_reason", None), max_len=140
    )
    if summary:
        lines.append(f"• {summary}")

    if url:
        lines.append(f"🔗 Apply → {url}")

    return "\n".join(lines)


def build_whatsapp_digest_chunks(
    matched_jobs,
    recipient_name: str | None = None,
    max_chars: int = 3500,
    filter_label: str | None = None,
) -> list[str]:
    """Build clean WhatsApp digest message(s): short header, numbered job cards, clean dividers, safe chunking."""
    if not matched_jobs:
        return []

    display_name = (recipient_name or "").strip() or "there"
    total = len(matched_jobs)
    plural = "job" if total == 1 else "jobs"
    filter_line = f"\n→ Filter: {filter_label.strip()}" if (filter_label or "").strip() else ""
    header = (
        f"🚀 *JobHunter Auto-Scan Digest*\n"
        f"Hi {display_name} • *{total}* new matched {plural}{filter_line}"
    )
    footer = (
        "────────────────────\n"
        "For more information, visit your application — log in to your JobHunter AI account "
        "to review full details and track applications."
    )

    cards = [_format_whatsapp_job_card(i, job) for i, job in enumerate(matched_jobs, start=1)]

    # Single-message first: if the entire digest fits within max_chars, send as one message
    single_msg = f"{header}\n\n" + "\n\n".join(cards) + f"\n\n{footer}"
    if len(single_msg) <= max_chars:
        return [single_msg.strip()]

    # Otherwise split ONLY between complete job cards (never mid-card or mid-URL)
    groups: list[list[str]] = []
    current_group: list[str] = []
    first_budget = max(800, max_chars - len(header) - 40)
    next_budget = max(800, max_chars - 120 - len(footer) - 20)
    current_len = 0

    for card in cards:
        budget = first_budget if not groups else next_budget
        add_len = len(card) + (2 if current_group else 0)
        if current_group and (current_len + add_len > budget):
            groups.append(current_group)
            current_group = [card]
            current_len = len(card)
        else:
            current_group.append(card)
            current_len += add_len
    if current_group:
        groups.append(current_group)

    total_parts = len(groups)
    messages: list[str] = []
    for idx, group in enumerate(groups, start=1):
        body = "\n\n".join(group)
        if idx == 1:
            part_header = header if total_parts == 1 else f"{header}\n(Part 1/{total_parts})"
        else:
            part_header = f"*JobHunter AI — Matched Jobs Digest (Part {idx}/{total_parts})*"

        if idx == total_parts:
            messages.append(f"{part_header}\n\n{body}\n\n{footer}".strip())
        else:
            messages.append(f"{part_header}\n\n{body}".strip())

    return messages


def build_whatsapp_digest(
    matched_jobs,
    recipient_name: str | None = None,
    max_items: int | None = None,
) -> str:
    """Build a single structured email-style WhatsApp digest string."""
    subset = list(matched_jobs[:max_items]) if max_items else list(matched_jobs)
    chunks = build_whatsapp_digest_chunks(subset, recipient_name=recipient_name, max_chars=100000)
    return chunks[0] if chunks else ""


def send_whatsapp_text_sync(whatsapp_number: str | None, text: str) -> bool:
    """Send a single WhatsApp text message synchronously via POST /send (used for one-time welcome messages)."""
    digits = normalize_whatsapp_number(whatsapp_number)
    body = (text or "").strip()
    if not digits or not body:
        return False
    api_key = os.getenv("WHATSAPP_SERVICE_API_KEY", "").strip()
    if not api_key:
        return False
    base_url = os.getenv("WHATSAPP_SERVICE_URL", "http://127.0.0.1:3001").strip().rstrip("/")
    try:
        with httpx.Client(timeout=10.0) as client:
            resp = client.post(
                f"{base_url}/send",
                headers={"x-api-key": api_key},
                json={"to": digits, "message": body},
            )
            return resp.status_code == 200
    except Exception as exc:
        print(f"[WHATSAPP WELCOME WARNING] Failed to send welcome message to {digits}: {exc}")
        return False


async def send_whatsapp_digest(
    whatsapp_number: str | None,
    matched_jobs,
    recipient_name: str | None = None,
) -> bool:
    """Send structured WhatsApp digest via the local Baileys gateway with 5-10s pacing between recipients."""
    global _WHATSAPP_SEND_LOCK, _LAST_WHATSAPP_SEND_TS

    if not matched_jobs:
        return False

    digits = normalize_whatsapp_number(whatsapp_number)
    if not digits:
        return False

    api_key = os.getenv("WHATSAPP_SERVICE_API_KEY", "").strip()
    if not api_key:
        print("[WHATSAPP ALERT] WHATSAPP_SERVICE_API_KEY not configured; skipping WhatsApp digest.")
        return False

    base_url = os.getenv("WHATSAPP_SERVICE_URL", "http://127.0.0.1:3001").strip().rstrip("/")
    chunks = build_whatsapp_digest_chunks(matched_jobs, recipient_name=recipient_name)
    if not chunks:
        return False

    if _WHATSAPP_SEND_LOCK is None:
        _WHATSAPP_SEND_LOCK = asyncio.Lock()

    try:
        async with _WHATSAPP_SEND_LOCK:
            now_mono = time.monotonic()
            if _LAST_WHATSAPP_SEND_TS > 0:
                target_gap = random.uniform(5.0, 10.0)
                elapsed = now_mono - _LAST_WHATSAPP_SEND_TS
                if elapsed < target_gap:
                    await asyncio.sleep(target_gap - elapsed)

            all_ok = True
            any_sent = False
            async with httpx.AsyncClient(timeout=15) as client:
                for i, message in enumerate(chunks):
                    if i > 0:
                        await asyncio.sleep(1.0)
                    resp = await client.post(
                        f"{base_url}/send",
                        headers={"x-api-key": api_key},
                        json={"to": digits, "message": message},
                    )
                    if resp.status_code == 200:
                        any_sent = True
                    else:
                        all_ok = False
                        print(
                            f"[WHATSAPP ALERT WARNING] Gateway returned HTTP {resp.status_code} "
                            f"(chunk {i + 1}/{len(chunks)}): {resp.text[:200]}"
                        )

                if any_sent:
                    if _should_send_boundary_note():
                        try:
                            await asyncio.sleep(1.0)
                            boundary_resp = await client.post(
                                f"{base_url}/send",
                                headers={"x-api-key": api_key},
                                json={"to": digits, "message": "A new message will be sent after this."},
                            )
                            if boundary_resp.status_code != 200:
                                print(
                                    f"[WHATSAPP ALERT WARNING] End-of-scan boundary note failed "
                                    f"(HTTP {boundary_resp.status_code}): {boundary_resp.text[:200]}"
                                )
                        except Exception as b_err:
                            print(f"[WHATSAPP ALERT WARNING] Failed to send end-of-scan boundary note: {b_err}")
                    else:
                        print("[WHATSAPP ALERT] End-of-scan boundary note skipped (WHATSAPP_DIGEST_BOUNDARY_NOTE=false).")

            _LAST_WHATSAPP_SEND_TS = time.monotonic()
            return all_ok
    except Exception as exc:
        print(f"[WHATSAPP ALERT WARNING] Failed to reach WhatsApp gateway: {exc}")
        return False


async def send_telegram_message(bot_token: str, chat_id: str, text: str) -> bool:
    if not bot_token or not chat_id:
        return False
    url = f"https://api.telegram.org/bot{bot_token.strip()}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                url,
                json={"chat_id": chat_id.strip(), "text": text, "parse_mode": "HTML"}
            )
            return resp.status_code == 200
    except Exception as e:
        print(f"[TELEGRAM ERROR] {e}")
        return False


BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"


def is_brevo_configured() -> bool:
    return bool(
        (os.getenv("BREVO_API_KEY") or "").strip()
        and (os.getenv("BREVO_SENDER_EMAIL") or "").strip()
    )


def _parse_recipients(recipients_str: str) -> list[str]:
    if not recipients_str:
        return []
    return [r.strip() for r in str(recipients_str).split(",") if "@" in r.strip()]


def _build_brevo_request(
    recipients_str: str,
    subject: str,
    html_body: str,
    sender_name: str = "",
    fallback_sender_email: str = "",
):
    api_key = (os.getenv("BREVO_API_KEY") or "").strip()
    sender_email = (os.getenv("BREVO_SENDER_EMAIL") or "").strip() or (fallback_sender_email or "").strip()
    default_name = (os.getenv("BREVO_SENDER_NAME") or "JobHunter AI").strip() or "JobHunter AI"
    resolved_name = (sender_name or "").strip() or default_name
    recipients = _parse_recipients(recipients_str)
    if not api_key or not sender_email or not recipients:
        return None, None

    headers = {
        "api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    payload = {
        "sender": {"name": resolved_name, "email": sender_email},
        "to": [{"email": addr} for addr in recipients],
        "subject": subject,
        "htmlContent": html_body,
    }
    return headers, payload


def _send_legacy_smtp(
    smtp_email: str,
    app_password: str,
    recipients: list[str],
    subject: str,
    html_body: str,
    sender_name: str = "JobHunter AI",
) -> bool:
    if not smtp_email or not app_password or not recipients:
        return False
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = formataddr((sender_name, smtp_email.strip()))
        msg["To"] = ", ".join(recipients)
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=15) as server:
            server.login(smtp_email.strip(), app_password.replace(" ", "").strip())
            server.sendmail(smtp_email.strip(), recipients, msg.as_string())
        return True
    except Exception as e:
        print(f"[SMTP SEND ERROR] {e}", flush=True)
        return False


def send_email_alert(
    smtp_email: str = "",
    app_password: str = "",
    recipients_str: str = "",
    subject: str = "",
    html_body: str = "",
    sender_name: str = "JobHunter AI",
) -> bool:
    """Sync transactional email sender: uses Brevo HTTPS REST API via httpx when configured,
    falling back to legacy SMTP only if BREVO_API_KEY is not set."""
    recipients = _parse_recipients(recipients_str)
    if not recipients:
        return False

    if (os.getenv("BREVO_API_KEY") or "").strip():
        headers, payload = _build_brevo_request(
            recipients_str=recipients_str,
            subject=subject,
            html_body=html_body,
            sender_name=sender_name,
            fallback_sender_email=smtp_email,
        )
        if not headers or not payload:
            print(
                "[BREVO SEND ERROR] BREVO_API_KEY is set, but BREVO_SENDER_EMAIL is missing.",
                flush=True,
            )
            return False
        try:
            with httpx.Client(timeout=15) as client:
                resp = client.post(BREVO_API_URL, headers=headers, json=payload)
            if 200 <= resp.status_code < 300:
                return True
            print(
                f"[BREVO SEND ERROR] HTTP {resp.status_code}: {resp.text[:300]}",
                flush=True,
            )
            return False
        except Exception as e:
            print(f"[BREVO SEND ERROR] {type(e).__name__}: {e}", flush=True)
            return False

    return _send_legacy_smtp(
        smtp_email=smtp_email,
        app_password=app_password,
        recipients=recipients,
        subject=subject,
        html_body=html_body,
        sender_name=sender_name,
    )


async def send_email_alert_async(
    smtp_email: str = "",
    app_password: str = "",
    recipients_str: str = "",
    subject: str = "",
    html_body: str = "",
    sender_name: str = "JobHunter AI",
) -> bool:
    """Async transactional email sender using httpx.AsyncClient for non-blocking FastAPI routes."""
    recipients = _parse_recipients(recipients_str)
    if not recipients:
        return False

    if (os.getenv("BREVO_API_KEY") or "").strip():
        headers, payload = _build_brevo_request(
            recipients_str=recipients_str,
            subject=subject,
            html_body=html_body,
            sender_name=sender_name,
            fallback_sender_email=smtp_email,
        )
        if not headers or not payload:
            print(
                "[BREVO SEND ERROR] BREVO_API_KEY is set, but BREVO_SENDER_EMAIL is missing.",
                flush=True,
            )
            return False
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                resp = await client.post(BREVO_API_URL, headers=headers, json=payload)
            if 200 <= resp.status_code < 300:
                return True
            print(
                f"[BREVO SEND ERROR] HTTP {resp.status_code}: {resp.text[:300]}",
                flush=True,
            )
            return False
        except Exception as e:
            print(f"[BREVO SEND ERROR] {type(e).__name__}: {e}", flush=True)
            return False

    return await asyncio.to_thread(
        _send_legacy_smtp,
        smtp_email,
        app_password,
        recipients,
        subject,
        html_body,
        sender_name,
    )