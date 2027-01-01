import json
import os
import re
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

import httpx
from fastapi import HTTPException
from sqlalchemy.orm import Session

from .ai_web_search import test_search_api_key
from .ats_checker import run_ats_check
from .ease_apply import (
    MAX_EASE_APPLY_RETRIES,
    compute_job_apply_eligibility,
    get_or_create_ease_apply_settings,
    is_playwright_env_enabled,
    serialize_ease_apply_overview,
)
from .inbox import list_inbox_messages, sync_inbox_events_for_user
from .llm_service import call_llm
from .models import AppSettings, CVProfile, EaseApplyApplication, EaseApplySettings, Job, User
from .notifier import normalize_whatsapp_number

DISABLED_FEATURE_MSG = "Currently this feature is disabled, please try again after some time."
AI_LIMITS_PAUSED_NOTICE = (
    "Currently the system AI agent is not working because its limit is reached and temporarily paused until reset. "
    "Add your own LLM to use AI right now, or continue with the bot options below."
)
USER_LLM_LIMIT_NO_FALLBACK_NOTICE = (
    "Your personal LLM limit is reached and no fallback AI is configured. "
    "Update your API key in the app or continue with the bot options below."
)
AI_UNAVAILABLE_BOTH_OFF_NOTICE = (
    "Currently the system AI is unavailable, so please enter/enable your own LLM in the app for AI responses, "
    "or use the bot options below."
)
ADMIN_FALLBACK_PERSONAL_LLM_NOTE = (
    "_Note: Your personal LLM is currently off — add your own free Groq API key in Web/Mobile Settings for best results._"
)
ROTATING_PRACTICAL_TIPS = [
    "_Tip: You can enable Source 1 or 2 right here by sending your key in brackets like `(YOUR_API_KEY)`._",
    "_Tip: Run an ATS Check on your CV right here before applying to spot missing keywords & quick fixes._",
    "_Tip: Want paid roles only? Just ask me to exclude unpaid internships for your IT searches._",
    "_Tip: Set an auto-scan timer (5h, 8h, 12h, or 1d) anytime so fresh jobs come to you automatically._",
    "_Tip: Send any updated PDF or DOCX CV right here to upload it or ask me to list/extract your saved CVs._",
    "_Tip: You can add up to 5 recipient emails for unlimited job digests right from this chat._",
]
WA_PAUSED_FINAL_MSG = (
    "🔕 WhatsApp alerts & assistant are now *paused (OFF)*.\n"
    "I won't send further messages or reply here until you re-enable WhatsApp Alerts in the JobHunter AI Web or Mobile app."
)
VOICE_UNAVAILABLE_MSG = (
    "🎤 *Voice Messages Unavailable*\n"
    "━━━━━━━━━━━━━━━━━━━━\n"
    "• Voice messages cannot be processed right now because your AI Agent is currently unavailable.\n"
    "→ Please send a text message or bot command instead."
)

RATE_LIMIT_MAX_MSGS = 6
RATE_LIMIT_WINDOW_SECS = 60.0
MEMORY_TTL_SECS = 30 * 60.0
MEMORY_MAX_MESSAGES = 6
PENDING_TTL_SECS = 10 * 60.0
MENU_TTL_SECS = 20 * 60.0
NOTICE_TTL_SECS = 30 * 60.0
MAX_USER_INPUT_CHARS = 800

# In-memory per-user stores (single-worker architecture)
_USER_RATE_WINDOWS: Dict[int, deque] = {}
_USER_CONVERSATION_MEMORY: Dict[int, Dict[str, Any]] = {}
_USER_PENDING_STATE: Dict[int, Dict[str, Any]] = {}
_USER_MENU_STATE: Dict[int, Dict[str, Any]] = {}
_USER_NOTICE_STATE: Dict[int, Dict[str, Any]] = {}
_USER_LONG_Q_NOTICE_TS: Dict[int, float] = {}
_USER_PERSONAL_LLM_OFF_NOTICE_TS: Dict[int, float] = {}
_USER_REMINDER_STATE: Dict[int, Dict[str, Any]] = {}
_USER_MSG_COUNTER: Dict[int, int] = {}
_USER_SCAN_SNAPSHOTS: Dict[int, List[Dict[str, Any]]] = {}
LONG_Q_COOLDOWN_SECS = 60.0
SCAN_SNAPSHOT_FRESH_SECS = 6 * 3600.0
MAX_SCAN_SNAPSHOTS_PER_USER = 3
PERSONAL_LLM_NOTICE_COOLDOWN_SECS = 10 * 60.0
SOFT_REMINDER_INTERVAL_MSGS = 4
SOFT_REMINDER_COOLDOWN_SECS = 120.0

CITY_OPTIONS = [
    "Overall Pakistan",
    "Karachi",
    "Lahore",
    "Islamabad",
    "Rawalpindi",
    "Faisalabad",
    "Multan",
    "Peshawar",
    "Quetta",
    "Sialkot",
    "Gujranwala",
    "Hyderabad",
]

NON_IT_TOP_FIELDS = [
    "Electrical Engineering",
    "Mechanical Engineering",
    "Civil Engineering",
    "Chemical Engineering",
    "Mechatronics & Robotics Engineering",
    "Industrial & Manufacturing Engineering",
    "Biomedical Engineering",
    "Aerospace & Avionics Engineering",
    "Petroleum & Gas Engineering",
    "Environmental Engineering",
    "MBBS / General Medicine & Clinical Practice",
    "BDS / Dental Surgery",
    "Pharm-D / Pharmacy & Pharmaceutical Sciences",
    "Doctor of Physical Therapy (DPT)",
    "Nursing & Allied Health Sciences",
    "Medical Lab Technology (MLT) & Diagnostics",
    "Biotechnology & Molecular Biology",
    "Microbiology & Biochemistry",
    "Chartered Accountancy (CA / ACCA)",
    "Accounting, Audit & Taxation",
    "Banking, Finance & Investment",
    "Business Administration (BBA / MBA - Management)",
    "Human Resource Management (HR)",
    "Supply Chain, Logistics & Operations",
    "Digital Marketing, Brand & Sales",
    "Economics & Public Policy",
    "Law (LLB / Corporate & Legal Affairs)",
    "Architecture & Urban Planning",
    "Interior & Product Design",
    "Graphic Design, Animation & Multimedia",
    "Mass Communication, Media & Journalism",
    "Psychology & Clinical Counseling",
    "Education, Teaching & Academic Research",
    "Agriculture & Food Sciences",
    "Mathematics, Statistics & Actuarial Science",
    "Other",
]

SOURCE_META = {
    "source_1": {
        "field": "enable_jsearch",
        "key_field": "jsearch_api_key",
        "label": "Source 1 (JSearch RapidAPI)",
        "provider_link": "https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch",
    },
    "source_2": {
        "field": "enable_ai_web_search",
        "key_field": "ai_web_search_api_key",
        "label": "Source 2 (Search API + Groq — Tavily/Serper)",
        "provider_link": "https://app.tavily.com or https://serper.dev",
    },
    "source_3": {
        "field": "enable_llm_web_search",
        "key_field": None,
        "label": "Source 3 (Web Search + LLM)",
        "provider_link": "https://console.groq.com",
    },
    "source_4": {
        "field": "enable_linkedin_public",
        "key_field": None,
        "label": "Source 4 (LinkedIn Public)",
        "provider_link": "",
    },
    "source_5": {
        "field": "enable_jobspy_public",
        "key_field": None,
        "label": "Source 5 (JobSpy Indeed & Glassdoor)",
        "provider_link": "",
    },
}

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")
BRACKET_RE = re.compile(r"\(([^()]+)\)")

# Strict security-block patterns (checked deterministically before LLM & fallback)
_WA_NUMBER_CHANGE_RE = re.compile(
    r"\b(?:change|update|edit|remove|replace|switch|badal|change\s+kar)\b.{0,35}\b(?:whatsapp\s*(?:number|no|num)|my\s*number|phone\s*number)\b"
    r"|\b(?:whatsapp\s*(?:number|no|num)|phone\s*number)\b.{0,30}\b(?:change|update|edit|remove|replace|badal)\b",
    re.IGNORECASE,
)
_WA_ALERTS_ON_RE = re.compile(
    r"\b(?:turn\s*on|enable|resume|start|activate|on\s*kar)\b.{0,30}\b(?:whatsapp\s*alerts?|whatsapp\s*notifications?|whatsapp\s*digests?)\b"
    r"|\b(?:whatsapp\s*alerts?|whatsapp\s*notifications?)\b.{0,25}\b(?:on|enable|resume|start)\b",
    re.IGNORECASE,
)
_LLM_SETTINGS_BLOCK_RE = re.compile(
    r"\b(?:turn\s*off|disable|enable|change|update|switch|modify|band|off\s*kar|change\s*kar|set)\b.{0,35}\b(?:my\s+)?(?:llm|ai\s*provider|ai\s*model|ai\s*engine|ai\s*settings|groq\s*model|gemini\s*model|ai_enabled|ai_provider|ai_model|ai_api_key)\b"
    r"|\b(?:llm|ai\s*provider|ai\s*model|ai\s*settings)\b.{0,30}\b(?:off|disable|band|change|update|remove)\b",
    re.IGNORECASE,
)
_SECURITY_BLOCK_RE = re.compile(
    r"\b(?:change|reset|update|forgot)\b.{0,25}\b(?:password|pass|2fa|two[\s-]?factor)\b"
    r"|\b(?:delete|remove|close|deactivate)\b.{0,25}\b(?:my\s+)?(?:account|profile\s+account)\b"
    r"|\b(?:enable|disable|turn\s*off|turn\s*on)\b.{0,20}\b(?:2fa|two[\s-]?factor|telegram|smtp|gmail\s*smtp)\b",
    re.IGNORECASE,
)


def extract_bracketed_value(text: str) -> Optional[str]:
    """Extract content inside parentheses, e.g. 'enable source 1 (KEY)' or '(KEY)'."""
    m = BRACKET_RE.search(text or "")
    if not m:
        return None
    val = m.group(1).strip()
    return val if val else None


def find_active_user_by_whatsapp(db: Session, raw_phone: str) -> Optional[User]:
    norm = normalize_whatsapp_number(raw_phone)
    if not norm:
        return None
    direct = (
        db.query(User)
        .filter(User.is_active == True, User.whatsapp_number == norm)
        .first()
    )
    if direct:
        return direct
    candidates = (
        db.query(User)
        .filter(User.is_active == True, User.whatsapp_number.isnot(None), User.whatsapp_number != "")
        .all()
    )
    for u in candidates:
        if normalize_whatsapp_number(u.whatsapp_number) == norm:
            return u
    return None


def get_primary_admin_groq_config(
    db: Session, get_user_settings_fn: Callable[[Session, int], AppSettings]
) -> Tuple[Optional[AppSettings], bool]:
    admin_user = (
        db.query(User)
        .filter(User.role == "admin", User.is_active == True)
        .order_by(User.id.asc())
        .first()
    )
    if not admin_user:
        return None, False
    admin_cfg = get_user_settings_fn(db, admin_user.id)
    if not admin_cfg:
        return None, False
    is_ready = (
        bool(admin_cfg.ai_enabled)
        and (admin_cfg.ai_provider or "").strip().lower() == "groq"
        and bool((admin_cfg.ai_api_key or "").strip())
    )
    return admin_cfg, is_ready


def _is_user_llm_ready(cfg: Optional[AppSettings]) -> bool:
    if not cfg or not bool(cfg.ai_enabled):
        return False
    prov = (cfg.ai_provider or "").strip().lower()
    return prov == "ollama" or bool((cfg.ai_api_key or "").strip())


def _is_user_groq_ready(cfg: Optional[AppSettings]) -> bool:
    if not cfg or not bool(cfg.ai_enabled):
        return False
    return (cfg.ai_provider or "").strip().lower() == "groq" and bool((cfg.ai_api_key or "").strip())


def _is_rate_limit_error(exc: Exception) -> bool:
    low = str(exc or "").lower()
    return any(k in low for k in ("429", "rate limit", "quota", "too many requests", "limit exceeded"))


def check_rate_limit(user_id: int) -> bool:
    now = time.monotonic()
    q = _USER_RATE_WINDOWS.setdefault(user_id, deque())
    while q and (now - q[0]) > RATE_LIMIT_WINDOW_SECS:
        q.popleft()
    if len(q) >= RATE_LIMIT_MAX_MSGS:
        return False
    q.append(now)
    return True


def _get_memory(user_id: int) -> List[Dict[str, str]]:
    entry = _USER_CONVERSATION_MEMORY.get(user_id)
    if not entry:
        return []
    if (time.monotonic() - entry.get("ts", 0.0)) > MEMORY_TTL_SECS:
        _USER_CONVERSATION_MEMORY.pop(user_id, None)
        return []
    return list(entry.get("messages", []))


def _append_memory(user_id: int, role: str, content: str) -> None:
    msgs = _get_memory(user_id)
    msgs.append({"role": role, "content": (content or "")[:600]})
    if len(msgs) > MEMORY_MAX_MESSAGES:
        msgs = msgs[-MEMORY_MAX_MESSAGES:]
    _USER_CONVERSATION_MEMORY[user_id] = {"ts": time.monotonic(), "messages": msgs}


def _get_pending(user_id: int) -> Optional[Dict[str, Any]]:
    entry = _USER_PENDING_STATE.get(user_id)
    if not entry:
        return None
    if (time.monotonic() - entry.get("ts", 0.0)) > PENDING_TTL_SECS:
        _USER_PENDING_STATE.pop(user_id, None)
        return None
    return entry


def _set_pending(user_id: int, state: Dict[str, Any]) -> None:
    payload = dict(state)
    payload["ts"] = time.monotonic()
    _USER_PENDING_STATE[user_id] = payload


def _clear_pending(user_id: int) -> None:
    _USER_PENDING_STATE.pop(user_id, None)


def _get_menu_state(user_id: int) -> Optional[Dict[str, Any]]:
    entry = _USER_MENU_STATE.get(user_id)
    if not entry:
        return None
    if (time.monotonic() - entry.get("ts", 0.0)) > MENU_TTL_SECS:
        _USER_MENU_STATE.pop(user_id, None)
        return None
    return entry


def _set_menu_state(user_id: int, screen: str, data: Optional[Dict[str, Any]] = None) -> None:
    _USER_MENU_STATE[user_id] = {
        "screen": screen,
        "data": data or {},
        "ts": time.monotonic(),
    }


def _clear_menu_state(user_id: int) -> None:
    _USER_MENU_STATE.pop(user_id, None)


def _consume_once_notice(user_id: int, notice_key: str, notice_text: str) -> str:
    """Return notice_text at most once per user per state window (deduplicated)."""
    now = time.monotonic()
    prev = _USER_NOTICE_STATE.get(user_id)
    if prev and prev.get("key") == notice_key and (now - float(prev.get("ts", 0.0))) < NOTICE_TTL_SECS:
        return ""
    _USER_NOTICE_STATE[user_id] = {"key": notice_key, "ts": now}
    return notice_text


def _clear_once_notice(user_id: int) -> None:
    _USER_NOTICE_STATE.pop(user_id, None)


def _consume_personal_llm_off_notice(user_id: int) -> str:
    """Emit personal-LLM-off notice at most once per 10-minute window (no per-message spam)."""
    now = time.monotonic()
    last_ts = float(_USER_PERSONAL_LLM_OFF_NOTICE_TS.get(user_id, 0.0))
    if last_ts > 0 and (now - last_ts) < PERSONAL_LLM_NOTICE_COOLDOWN_SECS:
        return ""
    _USER_PERSONAL_LLM_OFF_NOTICE_TS[user_id] = now
    return ADMIN_FALLBACK_PERSONAL_LLM_NOTE


def _consume_soft_settings_reminder(user_id: int, just_sent_llm_notice: bool) -> str:
    """Return one rotating practical tip every 4 user messages (3-5 window), never repeating back-to-back or dumping status."""
    now = time.monotonic()
    state = _USER_REMINDER_STATE.get(user_id) or {"count": 0, "last_ts": 0.0, "last_idx": -1}
    last_idx = int(state.get("last_idx", -1))
    if just_sent_llm_notice:
        _USER_REMINDER_STATE[user_id] = {"count": 0, "last_ts": now, "last_idx": last_idx}
        return ""
    next_count = int(state.get("count", 0)) + 1
    last_ts = float(state.get("last_ts", 0.0))
    if next_count >= SOFT_REMINDER_INTERVAL_MSGS and (now - last_ts) >= SOFT_REMINDER_COOLDOWN_SECS:
        next_idx = (last_idx + 1) % len(ROTATING_PRACTICAL_TIPS)
        _USER_REMINDER_STATE[user_id] = {"count": 0, "last_ts": now, "last_idx": next_idx}
        return ROTATING_PRACTICAL_TIPS[next_idx]
    _USER_REMINDER_STATE[user_id] = {"count": next_count, "last_ts": last_ts, "last_idx": last_idx}
    return ""


def _is_long_question_or_prose(text: str) -> bool:
    """Short non-menu input is <= 3 words; anything > 3 words triggers the long-question notice."""
    s = (text or "").strip()
    if not s:
        return False
    words = [w for w in re.split(r"\s+", s) if w]
    return len(words) > 3


def _consume_long_question_notice(user_id: int, reason_key: str) -> str:
    """Return a deduplicated reply stating the bot cannot understand long questions + exact Case A/B/C reason."""
    now = time.monotonic()
    last_ts = float(_USER_LONG_Q_NOTICE_TS.get(user_id, 0.0))
    if (now - last_ts) < LONG_Q_COOLDOWN_SECS:
        return ""
    _USER_LONG_Q_NOTICE_TS[user_id] = now

    if reason_key == "ai_limits_paused":
        return f"ℹ️ I can't understand long questions right now. {AI_LIMITS_PAUSED_NOTICE}"
    if reason_key == "user_limit_no_fallback":
        return f"ℹ️ I can't understand long questions right now. {USER_LLM_LIMIT_NO_FALLBACK_NOTICE}"
    return f"ℹ️ I can't understand long questions right now. {AI_UNAVAILABLE_BOTH_OFF_NOTICE}"


def _extract_error_reason(exc: Exception) -> str:
    if isinstance(exc, HTTPException):
        return str(exc.detail)
    return str(exc) or type(exc).__name__


def _get_user_email_slots(cfg: AppSettings, user: User) -> List[Dict[str, Any]]:
    """Return normalized 1..5 email slots with Slot 1 strictly locked to user.email."""
    primary = (user.email or "").strip()
    primary_low = primary.lower()
    raw_slots = getattr(cfg, "recipient_email_slots", None)
    parsed: List[Dict[str, Any]] = []
    if isinstance(raw_slots, str) and raw_slots.strip() and raw_slots.strip() != "[]":
        try:
            loaded = json.loads(raw_slots)
            if isinstance(loaded, list):
                for item in loaded:
                    if isinstance(item, dict):
                        e = str(item.get("email") or "").strip()
                        en = True if item.get("enabled") is None else bool(item.get("enabled"))
                        parsed.append({"email": e, "enabled": en})
        except Exception:
            pass
    if not parsed and (cfg.recipient_emails or "").strip():
        for e in _parse_emails(cfg.recipient_emails or ""):
            parsed.append({"email": e, "enabled": True})

    slot1_enabled = True
    for item in parsed:
        if item["email"].lower() == primary_low:
            slot1_enabled = bool(item["enabled"])
            break

    out: List[Dict[str, Any]] = []
    seen = set()
    if primary:
        out.append({"email": primary, "enabled": slot1_enabled, "locked": True})
        seen.add(primary_low)
    for item in parsed:
        e = item["email"]
        if not e:
            continue
        low = e.lower()
        if low in seen:
            continue
        seen.add(low)
        out.append({"email": e, "enabled": bool(item["enabled"]), "locked": False})
        if len(out) >= 5:
            break
    return out


def _format_email_slots_list(slots: List[Dict[str, Any]], master_enabled: bool) -> str:
    active_cnt = sum(1 for s in slots if s.get("enabled"))
    lines = [f"📧 *Email Alerts:* {'ON' if master_enabled else 'OFF'} ({len(slots)}/5 slots • {active_cnt} active)"]
    for i, s in enumerate(slots, start=1):
        lock_tag = " 🔒" if s.get("locked") else ""
        st = "ON" if s.get("enabled") else "OFF"
        lines.append(f"{i}. {s['email']}{lock_tag} — *{st}*")
    return "\n".join(lines)


def _parse_emails(raw: str) -> List[str]:
    if not raw:
        return []
    parts = [p.strip() for p in str(raw).replace(";", ",").replace("\n", ",").split(",") if p.strip()]
    out: List[str] = []
    seen = set()
    for p in parts:
        low = p.lower()
        if low not in seen:
            seen.add(low)
            out.append(p)
    return out


def _parse_json_list_safe(raw: Any, fallback: List[str]) -> List[str]:
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            val = json.loads(raw)
            if isinstance(val, list):
                return val
        except Exception:
            pass
    return list(fallback)


def _match_city(raw_city: str) -> str:
    cleaned = (raw_city or "").strip()
    if not cleaned:
        return "Overall Pakistan"
    low = cleaned.lower()
    if low in ("pakistan", "all pakistan", "overall", "overall pakistan", "anywhere", "all"):
        return "Overall Pakistan"
    for c in CITY_OPTIONS:
        if c.lower() == low or low in c.lower():
            return c
    return cleaned.title()


def _match_non_it_field(raw_field: str) -> Tuple[str, str, bool]:
    cleaned = (raw_field or "").strip()
    if not cleaned:
        return "Electrical Engineering", "", True
    low = cleaned.lower()
    for f in NON_IT_TOP_FIELDS:
        if f != "Other" and f.lower() == low:
            return f, "", True
    for f in NON_IT_TOP_FIELDS:
        if f != "Other" and (low in f.lower() or f.lower() in low):
            if len(low) >= 2:
                return f, "", True
    return "Other", cleaned, False


def _format_timer_label(cfg: AppSettings) -> str:
    if not bool(cfg.auto_search_enabled) or int(cfg.scan_interval_seconds or 0) <= 0:
        return "Off"
    secs = int(cfg.scan_interval_seconds or 0)
    mapping = {18000: "5 hours", 28800: "8 hours", 43200: "12 hours", 86400: "1 day"}
    return mapping.get(secs, f"{secs // 3600}h")


def _active_sources_summary(cfg: AppSettings) -> str:
    active = []
    if cfg.enable_jsearch:
        active.append("S1:JSearch")
    if getattr(cfg, "enable_ai_web_search", False):
        active.append("S2:Search+Groq")
    if getattr(cfg, "enable_llm_web_search", False):
        active.append("S3:Web+LLM")
    if cfg.enable_linkedin_public:
        active.append("S4:LinkedIn")
    if getattr(cfg, "enable_jobspy_public", True):
        active.append("S5:JobSpy")
    return ", ".join(active) if active else "None"


async def _test_jsearch_key(api_key: str) -> Dict[str, Any]:
    key = (api_key or "").strip()
    if not key:
        return {"ok": False, "error": "RapidAPI JSearch key is empty."}
    headers = {
        "X-RapidAPI-Key": key,
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
    }
    try:
        async with httpx.AsyncClient(timeout=15.0, headers=headers) as client:
            resp = await client.get(
                "https://jsearch.p.rapidapi.com/search-v2",
                params={"query": "software", "page": "1", "num_pages": "1"},
            )
            detail = ""
            try:
                body = resp.json()
                if isinstance(body, dict):
                    detail = str(body.get("message") or body.get("error") or "")[:180]
            except Exception:
                detail = (resp.text or "")[:180]

            rem = resp.headers.get("x-ratelimit-requests-remaining")
            quota_over = resp.status_code == 429 or (rem is not None and str(rem).isdigit() and int(rem) <= 0)
            if quota_over:
                return {"ok": False, "error": "Your JSearch RapidAPI monthly quota is exceeded."}
            if resp.status_code == 200:
                return {"ok": True, "message": "RapidAPI JSearch key verified."}
            return {"ok": False, "error": detail or f"RapidAPI returned HTTP {resp.status_code}."}
    except Exception as exc:
        return {"ok": False, "error": f"JSearch verification failed: {exc}"}


def _resolve_cv_selection(cvs: List[CVProfile], query: str) -> Tuple[Optional[CVProfile], Optional[str]]:
    if not cvs:
        return None, "You don't have any CVs uploaded yet. Send a PDF or DOCX file (≤5 MB) right here to upload one."
    q = (query or "").strip()
    if not q:
        if len(cvs) == 1:
            return cvs[0], None
        lines = ["You have multiple CVs. Reply with the CV number or name:"]
        for i, c in enumerate(cvs, start=1):
            lines.append(f"{i}. {c.name} ({c.filename})")
        return None, "\n".join(lines)

    num_match = re.match(r"^#?(\d+)$", q)
    if num_match:
        idx = int(num_match.group(1))
        if 1 <= idx <= len(cvs):
            return cvs[idx - 1], None

    q_low = q.lower()
    if q_low in ("latest", "last", "recent", "newest", "first"):
        return cvs[0], None

    matches = [
        c for c in cvs
        if q_low in (c.name or "").lower() or q_low in (c.filename or "").lower()
    ]
    if len(matches) == 1:
        return matches[0], None
    if len(matches) > 1:
        lines = ["Multiple CVs matched. Reply with the number:"]
        for i, c in enumerate(cvs, start=1):
            if c in matches:
                lines.append(f"{i}. {c.name} ({c.filename})")
        return None, "\n".join(lines)

    lines = [f"Couldn't find a CV matching '{q}'. Your CVs:"]
    for i, c in enumerate(cvs, start=1):
        lines.append(f"{i}. {c.name} ({c.filename})")
    return None, "\n".join(lines)


async def _verify_and_enable_source_with_key(
    db: Session,
    user: User,
    cfg: AppSettings,
    source_key: str,
    api_key_candidate: str,
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
) -> Tuple[bool, str]:
    key = (api_key_candidate or "").strip()
    if not key or " " in key or len(key) < 10:
        return False, "That doesn't look like a valid API key. Send it inside parentheses like `(YOUR_API_KEY)` or reply *cancel*."

    if source_key == "source_1":
        res = await _test_jsearch_key(key)
        if not res.get("ok"):
            return False, f"❌ JSearch key check failed: {res.get('error')}\nSource 1 remains OFF."
        try:
            apply_settings_fn(db, user, {"jsearch_api_key": key, "enable_jsearch": True})
            return True, "✅ RapidAPI key verified! *Source 1 (JSearch)* is now ON."
        except Exception as exc:
            return False, f"❌ Could not save Source 1: {_extract_error_reason(exc)}"

    if source_key == "source_2":
        if not _is_user_groq_ready(cfg):
            return False, "🔒 *Source 2 (Search API + Groq)* requires your personal Groq LLM enabled in the Web or Mobile app first."
        res = await test_search_api_key(key)
        if not res.get("ok"):
            return False, f"❌ Search API key check failed: {res.get('error')}\nSource 2 remains OFF."
        try:
            apply_settings_fn(db, user, {"ai_web_search_api_key": key, "enable_ai_web_search": True})
            return True, "✅ Tavily/Serper key verified! *Source 2 (Search API + Groq)* is now ON."
        except Exception as exc:
            return False, f"❌ Could not save Source 2: {_extract_error_reason(exc)}"

    return False, "❌ Invalid source for API key verification."


async def _toggle_source_with_rules(
    db: Session,
    user: User,
    cfg: AppSettings,
    source_key: str,
    enabled: bool,
    inline_key: Optional[str],
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
) -> Tuple[str, bool]:
    """
    Returns (message, entered_pending_state).
    Enforces Web-UI parity for Sources 1-5 & blocks Source 6.
    """
    if source_key in ("source_6", "global_apis"):
        return "🔒 Source 6 (Global Remote API) is currently unavailable and locked.", False

    meta = SOURCE_META.get(source_key)
    if not meta:
        return f"❌ Unknown source '{source_key}'. Valid sources: Source 1 to Source 5.", False

    if enabled:
        if source_key == "source_1":
            if inline_key:
                ok, msg = await _verify_and_enable_source_with_key(db, user, cfg, "source_1", inline_key, apply_settings_fn)
                return msg, False
            if not (cfg.jsearch_api_key or "").strip():
                _set_pending(user.id, {"type": "api_key", "source": "source_1"})
                return (
                    f"🔑 *Source 1 (JSearch)* requires a RapidAPI key ({meta['provider_link']}).\n"
                    f"Reply with your key inside parentheses like `(YOUR_RAPIDAPI_KEY)`, or reply *cancel*."
                ), True

        elif source_key == "source_2":
            if not _is_user_groq_ready(cfg):
                return (
                    "🔒 *Source 2 (Search API + Groq)* requires your personal *Groq LLM* to be enabled first.\n"
                    "Please enable Groq in the Web or Mobile app (AI & Sources), then turn on Source 2 here."
                ), False
            if inline_key:
                ok, msg = await _verify_and_enable_source_with_key(db, user, cfg, "source_2", inline_key, apply_settings_fn)
                return msg, False
            has_s2 = bool(
                (cfg.ai_web_search_api_key or "").strip()
                or (os.getenv("TAVILY_API_KEY") or "").strip()
                or (os.getenv("SERPER_API_KEY") or "").strip()
            )
            if not has_s2:
                _set_pending(user.id, {"type": "api_key", "source": "source_2"})
                return (
                    f"🔑 *Source 2 (Search API + Groq)* needs a Tavily or Serper key ({meta['provider_link']}).\n"
                    f"Reply with your key like `(YOUR_SEARCH_KEY)`, or reply *cancel*."
                ), True

        elif source_key == "source_3":
            if not _is_user_groq_ready(cfg):
                return (
                    "🔒 *Source 3 (Web Search + LLM)* requires your personal *Groq LLM* enabled (`ai_enabled = ON`, provider = `Groq`).\n"
                    "Please enable Groq in the Web or Mobile app first — LLM settings cannot be edited on WhatsApp."
                ), False

    try:
        apply_settings_fn(db, user, {meta["field"]: enabled})
        return f"✅ *{meta['label']}* is now *{'ON' if enabled else 'OFF'}*.", False
    except Exception as exc:
        return f"❌ Could not update {meta['label']}: {_extract_error_reason(exc)}", False


async def _format_ats_reply(cv: CVProfile, cfg: AppSettings, admin_cfg: Optional[AppSettings]) -> str:
    ats = await run_ats_check(cv, user_cfg=cfg, admin_cfg=admin_cfg)
    badge = "✅ ATS Pass" if ats["passed"] else "⚠️ Needs Work"
    mode_lbl = "AI Enhanced" if ats["analysis_mode"] == "llm" else "Standard Fallback"
    top_issues = "; ".join(ats["issues"][:2]) if ats["issues"] else "No major issues found."
    top_tips = "\n".join(f"• {s}" for s in ats["suggestions"][:2]) if ats["suggestions"] else "• Keep quantifying achievements."
    return (
        f"📊 *ATS Check — {cv.name}*\n"
        f"Score: *{ats['ats_score']}/100 ({ats['grade']})* • {badge} ({mode_lbl})\n"
        f"Key Gaps: {top_issues}\n"
        f"*Top Tips:*\n{top_tips}\n"
        f"_Tip: Refine those bullets in ChatGPT/an AI writer and send the updated PDF/DOCX right here to re-upload!_"
    )


def _format_cv_extract(cv: CVProfile) -> str:
    snippet = (cv.raw_text or "").strip().replace("\n", " ")[:340]
    return (
        f"📄 *{cv.name}* ({cv.filename})\n"
        f"• Role: {cv.target_role} | Level: {cv.experience_level}\n"
        f"• Skills: {(cv.extracted_skills or 'General')[:220]}\n"
        f"• Summary: {(cv.ai_summary or snippet)[:260]}"
    )


def _format_status_summary(
    db: Session,
    user: User,
    cfg: AppSettings,
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
) -> str:
    quota = get_whatsapp_quota_fn(user)
    cvs_count = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    emails = _parse_emails(cfg.recipient_emails or "")
    total_jobs = db.query(Job).filter(Job.user_id == user.id, Job.is_active == True).count()
    matching_jobs = (
        db.query(Job)
        .filter(
            Job.user_id == user.id,
            Job.is_active == True,
            Job.match_score >= float(cfg.min_match_score or 45.0),
        )
        .count()
    )
    non_matching = max(0, total_jobs - matching_jobs)
    block = "IT / CS" if (cfg.active_filter_block or "it") == "it" else f"Non-IT ({cfg.non_it_effective_field})"
    city = cfg.it_city if (cfg.active_filter_block or "it") == "it" else cfg.non_it_city
    return (
        f"📌 *Status — {user.full_name}*\n"
        f"• Jobs: *{total_jobs}* total (*{matching_jobs}* matching ≥{int(cfg.min_match_score or 45)}%, *{non_matching}* below)\n"
        f"• Track: {block} | City: {city}\n"
        f"• Sources: {_active_sources_summary(cfg)}\n"
        f"• Auto-Scan: {_format_timer_label(cfg)} | Last Scan: {cfg.last_run_at or 'Never'}\n"
        f"• WhatsApp Alerts: ON ({quota['used']}/{quota['limit']} digests today)\n"
        f"• Email Alerts: {'ON' if cfg.email_enabled else 'OFF'} ({len(emails)}/5) | CVs: {cvs_count}"
    )


def record_scan_job_snapshot(db: Session, user_id: int, scan_id: Optional[str] = None) -> None:
    """Persist an in-memory ordered snapshot of the latest scan's matched jobs for ordinal/name recall."""
    try:
        jobs = (
            db.query(Job)
            .filter(Job.user_id == user_id, Job.is_active == True)
            .order_by(Job.match_score.desc(), Job.id.desc())
            .limit(30)
            .all()
        )
        now_dt = datetime.now(timezone.utc)
        snap = {
            "scan_id": scan_id or f"scan_{int(now_dt.timestamp())}",
            "scanned_at_ts": time.monotonic(),
            "scanned_at_label": now_dt.strftime("%Y-%m-%d %H:%M UTC"),
            "jobs": [
                {
                    "index": idx,
                    "id": j.id,
                    "title": (j.title or "").strip(),
                    "company": (j.company or "").strip(),
                    "location": (j.location or "").strip(),
                    "apply_url": (j.apply_url or "").strip(),
                    "match_score": int(round(float(j.match_score or 0))),
                    "description": (j.description or "").strip(),
                    "match_reason": (j.match_reason or "").strip(),
                }
                for idx, j in enumerate(jobs, start=1)
            ],
        }
        hist = _USER_SCAN_SNAPSHOTS.setdefault(user_id, [])
        hist.insert(0, snap)
        if len(hist) > MAX_SCAN_SNAPSHOTS_PER_USER:
            del hist[MAX_SCAN_SNAPSHOTS_PER_USER:]
    except Exception as exc:
        print(f"[SCAN SNAPSHOT WARNING] Could not record snapshot for user {user_id}: {exc}")


def _format_recalled_job(job_rec: Dict[str, Any], detail_type: str = "full") -> str:
    idx = job_rec.get("index")
    prefix = f"#{idx} " if idx else ""
    title = job_rec.get("title") or "Untitled Role"
    company = job_rec.get("company") or "Company"
    score = job_rec.get("match_score", 0)
    loc = job_rec.get("location") or ""
    url = job_rec.get("apply_url") or ""
    desc = (job_rec.get("description") or "").strip()
    reason = (job_rec.get("match_reason") or "").strip()

    lines = [f"💼 *{prefix}{title}* — {company} ({score}% match)"]
    if loc:
        lines.append(f"📍 Location: {loc}")
    if detail_type in ("description", "full"):
        if desc:
            lines.append(f"📝 Description: {desc[:550]}{'…' if len(desc) > 550 else ''}")
        else:
            lines.append("📝 Full job description is not stored in this scan's data — showing available saved fields.")
            if reason:
                lines.append(f"💡 Match Note: {reason[:240]}")
    if url:
        lines.append(f"🔗 Apply: {url}")
    return "\n".join(lines)


def _handle_job_recall(
    db: Session,
    user: User,
    ordinal: Optional[int],
    job_query: str,
    detail_type: str = "full",
) -> str:
    snaps = _USER_SCAN_SNAPSHOTS.get(user.id) or []
    now_mono = time.monotonic()
    q_clean = (job_query or "").strip()

    # 1. Explicit job title / company lookup (resolves ambiguity immediately)
    if q_clean:
        q_low = q_clean.lower()
        for snap in snaps:
            for rec in snap.get("jobs", []):
                if q_low in (rec.get("title") or "").lower() or q_low in (rec.get("company") or "").lower():
                    return _format_recalled_job(rec, detail_type)
        # Fallback to DB jobs table
        db_jobs = (
            db.query(Job)
            .filter(Job.user_id == user.id, Job.is_active == True)
            .order_by(Job.match_score.desc(), Job.id.desc())
            .limit(100)
            .all()
        )
        for j in db_jobs:
            if q_low in (j.title or "").lower() or q_low in (j.company or "").lower():
                rec = {
                    "index": None,
                    "title": j.title,
                    "company": j.company,
                    "location": j.location,
                    "apply_url": j.apply_url,
                    "match_score": int(round(float(j.match_score or 0))),
                    "description": (j.description or "").strip(),
                    "match_reason": (j.match_reason or "").strip(),
                }
                return _format_recalled_job(rec, detail_type)
        return f"Couldn't find a saved job matching '{q_clean}' in your recent scans or dashboard."

    # 2. Ordinal lookup (e.g. "8th job name" / "8th job description")
    if ordinal is not None and ordinal >= 1:
        if not snaps:
            # Build transient list from DB if server restarted
            db_jobs = (
                db.query(Job)
                .filter(Job.user_id == user.id, Job.is_active == True)
                .order_by(Job.match_score.desc(), Job.id.desc())
                .limit(30)
                .all()
            )
            if not db_jobs:
                return "No scanned jobs are available yet. Reply *scan now* to run a fresh scan."
            if ordinal > len(db_jobs):
                return f"Your latest job list only has *{len(db_jobs)}* jobs, so job #{ordinal} doesn't exist."
            j = db_jobs[ordinal - 1]
            return _format_recalled_job(
                {
                    "index": ordinal,
                    "title": j.title,
                    "company": j.company,
                    "location": j.location,
                    "apply_url": j.apply_url,
                    "match_score": int(round(float(j.match_score or 0))),
                    "description": (j.description or "").strip(),
                    "match_reason": (j.match_reason or "").strip(),
                },
                detail_type,
            )

        latest = snaps[0]
        age_secs = now_mono - float(latest.get("scanned_at_ts", 0.0))
        recent_snaps = [s for s in snaps if (now_mono - float(s.get("scanned_at_ts", 0.0))) <= SCAN_SNAPSHOT_FRESH_SECS]

        # Disambiguate if multiple newer scans occurred OR latest snapshot is stale
        if len(recent_snaps) >= 2:
            times_list = ", ".join(f"Scan {i + 1} ({s['scanned_at_label']})" for i, s in enumerate(recent_snaps[:3]))
            return (
                f"You've had *{len(recent_snaps)}* recent scans ({times_list}). "
                f"Which scan's #{ordinal} job do you mean? Or just reply with the *job title or company name* and I'll look it up directly."
            )
        if age_secs > SCAN_SNAPSHOT_FRESH_SECS:
            return (
                f"Your last scan snapshot ({latest.get('scanned_at_label')}) is older than 6 hours, so job #{ordinal} may be from an earlier list. "
                f"Please reply with the *job title or company name* so I can pull the exact job for you."
            )

        jobs_list = latest.get("jobs") or []
        if ordinal > len(jobs_list):
            return f"Your latest scan ({latest.get('scanned_at_label')}) has *{len(jobs_list)}* jobs, so job #{ordinal} isn't in that list."
        return _format_recalled_job(jobs_list[ordinal - 1], detail_type)

    return _format_top_jobs(db, user, 5)


WA_DIVIDER = "━━━━━━━━━━━━━━━━━━━━"
_NUM_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"]
IT_OPTION_LABELS = {
    "it_all_jobs": "All IT/CS Jobs (Regular, Trainee & Internships)",
    "it_internships_freshers": "IT Internships & Freshers Only",
    "it_global_remote": "Global (Worldwide Remote)",
}

_QUESTION_ONLY_RE = re.compile(
    r"(?:\?\s*$|^(?:is|are|was|were|do|does|did|can|could|what|which|how|show|check|tell|kya|kia|batao|bata)\b)",
    re.IGNORECASE,
)


def _wa_ordinal(idx: int) -> str:
    return _NUM_EMOJIS[idx - 1] if 1 <= idx <= len(_NUM_EMOJIS) else f"#{idx}"


def _format_confirm_prompt(action_summary: str) -> str:
    return (
        f"⚠️ *Confirm Action*\n"
        f"{WA_DIVIDER}\n"
        f"→ {action_summary}\n"
        f"→ Reply *YES* to confirm or *NO* to cancel."
    )


def _clean_wa_summary(text: Optional[str], max_len: int = 120) -> str:
    if not text:
        return ""
    s = re.sub(r"<[^>]+>", " ", str(text))
    s = re.sub(r"[`*_~#\[\]{}]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) <= max_len:
        return s
    return s[: max_len - 1].rsplit(" ", 1)[0].rstrip(" ,;:-") + "…"


def _score_cv_against_job(cv: CVProfile, job: Job) -> float:
    """
    Read-only deterministic CV-to-job scorer for re-matching a selected/newly uploaded CV
    against existing dashboard jobs WITHOUT altering any saved user settings.
    """
    job_blob = f"{job.title or ''} {job.company or ''} {job.category or ''} {job.description or ''}".lower()
    title_low = (job.title or "").lower()

    skills = [
        s.strip().lower()
        for s in re.split(r"[,;\n|]+", cv.extracted_skills or "")
        if len(s.strip()) >= 2
    ]
    role_tokens = [
        t for t in re.findall(r"[a-z0-9+#]+", (cv.target_role or "").lower())
        if len(t) >= 3 and t not in ("and", "the", "for", "with", "general", "engineer", "developer")
    ]
    # Also mine top technical tokens from raw_text if extracted_skills is sparse
    if len(skills) < 4 and (cv.raw_text or "").strip():
        extra = [
            w for w in re.findall(r"[a-zA-Z0-9+#.-]{3,}", cv.raw_text or "")
            if w.lower() not in ("the", "and", "for", "with", "from", "that", "this", "have", "your", "work")
        ]
        seen_e = set(skills)
        for w in extra[:40]:
            wl = w.lower()
            if wl not in seen_e:
                seen_e.add(wl)
                skills.append(wl)

    skill_hits = sum(1 for sk in skills if sk in job_blob)
    skill_denom = max(1, min(len(skills), 10))
    skill_score = min(65.0, (skill_hits / skill_denom) * 65.0)

    role_hits = sum(1 for rt in role_tokens if rt in title_low or rt in job_blob)
    role_score = min(25.0, (role_hits / max(1, len(role_tokens))) * 25.0) if role_tokens else 10.0

    # If this job was already scored for this exact CV name, blend with stored AI score
    stored = float(job.match_score or 0.0)
    computed = min(99.0, round(skill_score + role_score + (10.0 if skill_hits >= 2 else 0.0), 1))
    if (job.best_cv_name or "").strip().lower() == (cv.name or "").strip().lower() and stored > 0:
        return round(max(stored, (stored * 0.7 + computed * 0.3)), 1)
    if stored > 0:
        return round((computed * 0.75 + stored * 0.25), 1)
    return computed


def _format_rematch_cv_jobs(
    db: Session,
    user: User,
    cfg: AppSettings,
    cv: CVProfile,
    min_score: Optional[float] = None,
    limit: int = 8,
) -> str:
    """Score selected CV against all existing dashboard jobs (read-only, never mutates saved min_match_score)."""
    threshold = (
        max(0.0, min(100.0, float(min_score)))
        if min_score is not None
        else float(cfg.min_match_score or 45.0)
    )
    lim = max(1, min(10, int(limit or 8)))
    all_jobs = (
        db.query(Job)
        .filter(Job.user_id == user.id, Job.is_active == True)
        .all()
    )
    if not all_jobs:
        return "📭 You have no jobs on your dashboard to match against yet.\n→ Reply *scan now* to fetch fresh openings."

    scored = []
    for j in all_jobs:
        sc = _score_cv_against_job(cv, j)
        if sc >= threshold:
            scored.append((sc, j))
    scored.sort(key=lambda pair: (pair[0], pair[1].id), reverse=True)

    if not scored:
        return (
            f"🎯 *CV Re-Match — {cv.name}*\n"
            f"{WA_DIVIDER}\n"
            f"• Checked *{len(all_jobs)}* dashboard jobs at *≥{int(round(threshold))}%*.\n"
            f"• No jobs met that threshold.\n"
            f"→ Your saved min-match setting (*{int(cfg.min_match_score or 45)}%*) was not changed."
        )

    top_items = scored[:lim]
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    cv_cnt = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    pw_env = is_playwright_env_enabled()
    lines = [
        f"🎯 *CV Re-Match — {cv.name}*",
        f"• *{len(scored)}* of {len(all_jobs)} dashboard jobs matched *≥{int(round(threshold))}%* (showing top {len(top_items)})",
    ]
    for i, (sc, j) in enumerate(top_items, start=1):
        loc = f" • 📍 {j.location}" if (j.location or "").strip() else ""
        elig = compute_job_apply_eligibility(j.apply_url, j.description, ea_cfg, cv_cnt, pw_env)
        summ = _clean_wa_summary(j.description or j.match_reason, max_len=110)
        lines.append(WA_DIVIDER)
        lines.append(f"{_wa_ordinal(i)} *{j.title}*")
        lines.append(f"• {j.company}{loc} • 🎯 {int(round(sc))}%")
        lines.append(f"• Channel: {elig['badge']}")
        if summ:
            lines.append(f"• {summ}")
        if (j.apply_url or "").strip().startswith(("http://", "https://")):
            lines.append(f"🔗 Apply → {j.apply_url.strip()}")
    lines.append(WA_DIVIDER)
    lines.append(f"→ Read-only filter: your saved min-match (*{int(cfg.min_match_score or 45)}%*) stays unchanged.")
    return "\n".join(lines)


def _format_scoped_status(
    db: Session,
    user: User,
    cfg: AppSettings,
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
    scope: str = "full",
) -> str:
    """Return ONLY the specific status block requested, or full status when scope=='full'."""
    sc = (scope or "full").strip().lower()
    quota = get_whatsapp_quota_fn(user)
    slots = _get_user_email_slots(cfg, user)
    active_em = sum(1 for s in slots if s.get("enabled"))
    cvs_count = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    total_jobs = db.query(Job).filter(Job.user_id == user.id, Job.is_active == True).count()
    matching_jobs = (
        db.query(Job)
        .filter(
            Job.user_id == user.id,
            Job.is_active == True,
            Job.match_score >= float(cfg.min_match_score or 45.0),
        )
        .count()
    )
    footer = "\n→ Need full account status? Reply *full status*."

    if sc == "email":
        icon = "✅" if cfg.email_enabled else "⏸️"
        return (
            f"📧 *Email Alerts Status*\n"
            f"{WA_DIVIDER}\n"
            f"• Master Toggle: {icon} *{'ON' if cfg.email_enabled else 'OFF'}*\n"
            f"• Slots: *{len(slots)}/5* configured (*{active_em}* active)\n"
            + "\n".join(f"• Slot {i}: {s['email']}{' 🔒' if s.get('locked') else ''} — {'✅ ON' if s.get('enabled') else '⏸️ OFF'}" for i, s in enumerate(slots, start=1))
            + footer
        )
    if sc == "whatsapp":
        icon = "✅" if user.whatsapp_alerts_enabled else "⏸️"
        return (
            f"💬 *WhatsApp Alerts Status*\n"
            f"{WA_DIVIDER}\n"
            f"• Alerts: {icon} *{'ON' if user.whatsapp_alerts_enabled else 'Paused'}*\n"
            f"• Daily Digests: *{quota['used']}/{quota['limit']}* used today (resets 12:00 AM)"
            + footer
        )
    if sc == "timer":
        is_on = bool(cfg.auto_search_enabled) and int(cfg.scan_interval_seconds or 0) > 0
        icon = "✅" if is_on else "⏸️"
        return (
            f"⏱️ *Auto-Scan Timer*\n"
            f"{WA_DIVIDER}\n"
            f"• Schedule: {icon} *{_format_timer_label(cfg)}*\n"
            f"• Last Scan: {cfg.last_run_at or 'Never'}"
            + footer
        )
    if sc == "sources":
        return (
            f"🔌 *Job Sources Status*\n"
            f"{WA_DIVIDER}\n"
            f"• Active: {_active_sources_summary(cfg)}"
            + footer
        )
    if sc == "filters":
        is_it = (cfg.active_filter_block or "it") == "it"
        ai_filt_on = True if cfg.ai_search_filter_enabled is None else bool(cfg.ai_search_filter_enabled)
        min_sc = int(round(float(cfg.min_match_score if cfg.min_match_score is not None else 45.0)))
        res_per_src = max(25, int(cfg.results_per_source or 25))

        lines = [
            "🎯 *Job Categories & Filters*",
            WA_DIVIDER,
            f"• Active Track: *{'IT / CS (Block A)' if is_it else 'Non-IT (Block B)'}*",
        ]
        if is_it:
            it_opts = _parse_json_list_safe(cfg.it_selected_options, ["it_all_jobs"])
            active_it_key = it_opts[0] if it_opts else "it_all_jobs"
            is_global_rem = active_it_key == "it_global_remote"
            it_label = IT_OPTION_LABELS.get(active_it_key, active_it_key)
            city_val = "Disabled (Global Remote active)" if is_global_rem else (cfg.it_city or "Overall Pakistan")
            unpaid_val = (
                "⏸️ Disabled (Global Remote active)"
                if is_global_rem
                else ("✅ ON" if bool(cfg.paid_internships_only) else "⏸️ OFF")
            )
            lines.extend([
                f"• IT Sub-Category: *{it_label}*",
                "  ↳ Worldwide by Country: 🔒 Coming Soon / Disabled",
                f"• 📍 City: *{city_val}*",
                f"• Exclude Unpaid Internships: {unpaid_val}",
            ])
        else:
            sel_f = cfg.non_it_selected_field or "Electrical Engineering"
            eff_f = cfg.non_it_effective_field or sel_f
            field_disp = f"{eff_f} (Custom 'Other')" if sel_f == "Other" else eff_f
            lvls = _parse_json_list_safe(cfg.non_it_role_levels, ["regular", "freshers_internships"])
            reg_icon = "✅" if "regular" in lvls else "⏸️"
            fr_icon = "✅" if "freshers_internships" in lvls else "⏸️"
            lines.extend([
                f"• Selected Field: *{field_disp}*",
                f"• 📍 City: *{cfg.non_it_city or 'Overall Pakistan'}*",
                "• Role Levels:",
                f"  ↳ {reg_icon} Regular Jobs",
                f"  ↳ {fr_icon} Freshers & Internships",
            ])

        lines.extend([
            WA_DIVIDER,
            "⚙️ *Shared Matching Controls*",
            f"• AI Search Filter: {'✅ ON' if ai_filt_on else '⏸️ OFF'}",
            f"• 📊 Min Match Score: *{min_sc}%*",
            f"• 📦 Results Per Source: *{res_per_src}*",
            "→ Need full account status? Reply full status.",
        ])
        return "\n".join(lines)
    if sc == "cvs":
        return (
            f"📄 *CVs Status*\n"
            f"{WA_DIVIDER}\n"
            f"• Uploaded CVs: *{cvs_count}*"
            + footer
        )
    if sc == "jobs":
        non_matching = max(0, total_jobs - matching_jobs)
        return (
            f"💼 *Dashboard Jobs*\n"
            f"{WA_DIVIDER}\n"
            f"• Total Jobs: *{total_jobs}*\n"
            f"• Matching (≥{int(cfg.min_match_score or 45)}%): *{matching_jobs}* | Below: *{non_matching}*"
            + footer
        )

    # Full status
    non_matching = max(0, total_jobs - matching_jobs)
    block = "IT / CS" if (cfg.active_filter_block or "it") == "it" else f"Non-IT ({cfg.non_it_effective_field})"
    city = cfg.it_city if (cfg.active_filter_block or "it") == "it" else cfg.non_it_city
    return (
        f"📌 *Full Account Status — {user.full_name}*\n"
        f"{WA_DIVIDER}\n"
        f"• Jobs: *{total_jobs}* total (*{matching_jobs}* ≥{int(cfg.min_match_score or 45)}%, *{non_matching}* below)\n"
        f"• Track: *{block}* | City: *{city}*\n"
        f"• Sources: {_active_sources_summary(cfg)}\n"
        f"• Auto-Scan: {'✅' if cfg.auto_search_enabled else '⏸️'} *{_format_timer_label(cfg)}* | Last: {cfg.last_run_at or 'Never'}\n"
        f"• WhatsApp: {'✅ ON' if user.whatsapp_alerts_enabled else '⏸️ Paused'} ({quota['used']}/{quota['limit']} digests today)\n"
        f"• Email: {'✅ ON' if cfg.email_enabled else '⏸️ OFF'} ({active_em}/{len(slots)} slots active) | CVs: *{cvs_count}*"
    )


WA_EASE_NO_CV_MSG = (
    "🔒 *Ease Apply Locked*\n"
    "━━━━━━━━━━━━━━━━━━━━\n"
    "• Cannot enable Ease Apply — please upload a CV first (send a PDF/DOCX right here or upload in the app)."
)


def _wa_channel_badge(channel: Optional[str]) -> str:
    ch = str(channel or "").strip().lower()
    if ch == "gmail":
        return "✉️ Email"
    if ch == "playwright":
        return "🌐 Playwright"
    if ch == "http_form":
        return "🌐 Form/Playwright"
    if ch == "blocked_portal":
        return "🚫 Blocked"
    return "⚠️ Check"


def _format_ease_apply_status_wa(db: Session, user: User) -> str:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    ov = serialize_ease_apply_overview(db, user, ea_cfg)
    st = ov["settings"]
    gate = ov["cv_gate"]
    usage = ov["usage"]
    cnt = ov["counts"]

    if gate["locked_no_cv"]:
        return WA_EASE_NO_CV_MSG

    sel = gate["selected_cv"]
    cv_line = f"*{sel['name']}* ({sel['filename']})" if sel else "⚠️ *Not selected yet* (reply `/easeapply cv <number>`)"
    mode_lbl = "Approval First" if st["mode"] == "approval" else "Auto-Apply"
    failed_tot = int(cnt.get("failed", 0)) + int(cnt.get("expired", 0))
    blocked_tot = int(cnt.get("removed_blocked", 0))
    return (
        f"⚡ *Ease Apply Status*\n"
        f"{WA_DIVIDER}\n"
        f"• Master Toggle: {'✅ ON' if st['enabled'] else '⏸️ OFF'}\n"
        f"• Email Consent ({user.email}): {'✅ ON' if st['use_user_email_enabled'] else '⏸️ OFF'}\n"
        f"• Mode: *{mode_lbl}* | Daily Cap: *{usage['sent_today']}/{usage['daily_cap']}* sent today\n"
        f"• Selected CV: {cv_line}\n"
        f"• Queue: *{cnt['pending_approval']}* pending | *{cnt['sent']}* sent | *{failed_tot}* failed/expired | *{blocked_tot}* blocked\n"
        f"• Retry Policy: Auto-removes after *{MAX_EASE_APPLY_RETRIES}/{MAX_EASE_APPLY_RETRIES}* failed attempts or blocked portals\n"
        f"• Channels: ✉️ Email • 🌐 Form/Playwright • 🚫 Indeed/LinkedIn Blocked\n"
        f"{WA_DIVIDER}\n"
        f"→ Commands: `/easeapply on|off`, `/easeapply email on|off`, `/easeapply mode approval|auto`, `/easeapply cap 10`, `/easeapply cv`, `/easeapply queue`, `/easeapply logs`, `/easeapply approve <id>`, `/easeapply retry <id>`, `/easeapply remove <id>`, `/easeapply clear failed|blocked|all`"
    )


def _format_ease_apply_logs_wa(db: Session, user: User, only_pending: bool = False) -> str:
    q = db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == user.id)
    if only_pending:
        q = q.filter(EaseApplyApplication.status == "pending_approval")
    rows = q.order_by(EaseApplyApplication.id.desc()).limit(10).all()
    if not rows:
        return (
            "📭 No pending Ease Apply applications right now."
            if only_pending
            else "📭 No Ease Apply application logs yet."
        )
    hdr = "⏳ *Pending Ease Apply Queue*" if only_pending else "📋 *Recent Ease Apply Logs*"
    lines = [hdr, WA_DIVIDER]
    for r in rows:
        st_icon = {
            "pending_approval": "⏳",
            "sent": "✅",
            "failed": "❌",
            "expired": "⛔",
            "removed_blocked": "🚫",
            "duplicate": "♻️",
            "needs_cv": "📄",
        }.get(r.status, "•")
        ch_badge = _wa_channel_badge(r.channel)
        retries = int(getattr(r, "retry_count", 0) or 0)
        retry_tag = f" • Retries: {retries}/{MAX_EASE_APPLY_RETRIES}" if (retries > 0 or r.status in ("failed", "expired", "needs_cv")) else ""
        auto_rem_tag = " • Auto-removed" if bool(getattr(r, "auto_removed", False)) else ""
        lines.append(f"{st_icon} *#{r.id}* {r.title} — {r.company}")
        lines.append(f"  • {ch_badge} • *{r.status}*{retry_tag}{auto_rem_tag}")
        if r.error_reason:
            lines.append(f"  ↳ {r.error_reason[:130]}")
    if only_pending:
        lines.append("→ Reply `/easeapply approve <id>` or `/easeapply remove <id>`.")
    else:
        lines.append("→ Reply `/easeapply approve <id>`, `/easeapply retry <id>`, `/easeapply remove <id>`, or `/easeapply clear failed|blocked|all`.")
    return "\n".join(lines)


def _render_ease_apply_menu(db: Session, user: User) -> str:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    ov = serialize_ease_apply_overview(db, user, ea_cfg)
    if ov["cv_gate"]["locked_no_cv"]:
        return WA_EASE_NO_CV_MSG + "\n\n→ 0. Back to Menu"
    st = ov["settings"]
    sel = ov["cv_gate"]["selected_cv"]
    cv_txt = sel["name"] if sel else "Not selected"
    return (
        f"⚡ *Ease Apply Menu*\n"
        f"{WA_DIVIDER}\n"
        f"• Status: {'✅ ON' if st['enabled'] else '⏸️ OFF'} | Email Consent: {'✅ ON' if st['use_user_email_enabled'] else '⏸️ OFF'}\n"
        f"• Mode: *{st['mode']}* | Cap: *{st['daily_cap']}/day* | CV: *{cv_txt}*\n"
        f"{WA_DIVIDER}\n"
        f"1️⃣ Toggle Master Ease Apply ON/OFF\n"
        f"2️⃣ Toggle Email Consent ON/OFF\n"
        f"3️⃣ Switch Mode (Approval ↔ Auto)\n"
        f"4️⃣ Set Daily Cap (1–100)\n"
        f"5️⃣ Select CV for Auto-Apply\n"
        f"6️⃣ View Pending Queue & Logs\n"
        f"7️⃣ Clear Failed/Expired Items\n"
        f"8️⃣ Clear Blocked Portal Items\n"
        f"9️⃣ Clear Entire Queue (Confirm)\n"
        f"→ 0. Back to Menu"
    )


async def _execute_ease_apply_operation(
    db: Session,
    user: User,
    operation: str,
    ease_apply_ops: Optional[Dict[str, Callable[..., Any]]],
    enabled: Optional[bool] = None,
    mode: Optional[str] = None,
    daily_cap: Optional[int] = None,
    cv_query: str = "",
    app_id: Optional[int] = None,
) -> str:
    op = (operation or "status").strip().lower()
    cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
    if not cvs:
        return WA_EASE_NO_CV_MSG

    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    ops = ease_apply_ops or {}

    if op == "status":
        return _format_ease_apply_status_wa(db, user)
    if op == "queue":
        return _format_ease_apply_logs_wa(db, user, only_pending=True)
    if op == "logs":
        return _format_ease_apply_logs_wa(db, user, only_pending=False)
    if op == "list_cvs":
        lines = ["📄 *Select a CV for Ease Apply:*", WA_DIVIDER]
        for i, c in enumerate(cvs, start=1):
            mark = " ✅ (Selected)" if c.id == ea_cfg.selected_cv_id else ""
            lines.append(f"{_wa_ordinal(i)} *{c.name}* ({c.filename}){mark}")
        lines.append("→ Reply `/easeapply cv <number>` to choose.")
        return "\n".join(lines)

    if op == "select_cv":
        chosen, err_msg = _resolve_cv_selection(cvs, cv_query)
        if not chosen:
            return f"{err_msg}\n→ Reply `/easeapply cv <number>`."
        try:
            ops["select_cv"](db, user, chosen.id)
            return f"✅ Ease Apply CV set to *{chosen.name}* ({chosen.filename})."
        except Exception as exc:
            return f"❌ Could not select CV: {_extract_error_reason(exc)}"

    if op == "toggle":
        next_en = bool(enabled) if enabled is not None else (not bool(ea_cfg.enabled))
        if next_en and len(cvs) > 1 and not any(c.id == ea_cfg.selected_cv_id for c in cvs):
            lines = ["⚠️ You have multiple CVs uploaded. Pick which CV to use for Ease Apply before enabling:", WA_DIVIDER]
            for i, c in enumerate(cvs, start=1):
                lines.append(f"{_wa_ordinal(i)} *{c.name}* ({c.filename})")
            lines.append("→ Reply `/easeapply cv <number>` first, then enable Ease Apply.")
            return "\n".join(lines)
        try:
            ops["update"](db, user, {"enabled": next_en})
            return f"✅ *Ease Apply* is now *{'ON' if next_en else 'OFF'}*."
        except Exception as exc:
            return f"❌ Could not update Ease Apply: {_extract_error_reason(exc)}"

    if op == "email_toggle":
        next_em = bool(enabled) if enabled is not None else (not bool(ea_cfg.use_user_email_enabled))
        try:
            ops["update"](db, user, {"use_user_email_enabled": next_em})
            return f"✅ *Ease Apply Email Consent* ({user.email}) is now *{'ON' if next_em else 'OFF'}*."
        except Exception as exc:
            return f"❌ Could not update email consent: {_extract_error_reason(exc)}"

    if op == "set_mode":
        target_mode = (mode or "").strip().lower()
        if target_mode not in ("approval", "auto"):
            target_mode = "auto" if ea_cfg.mode == "approval" else "approval"
        try:
            ops["update"](db, user, {"mode": target_mode})
            lbl = "Approval First" if target_mode == "approval" else "Auto-Apply"
            return f"✅ *Ease Apply Mode* set to *{lbl}*."
        except Exception as exc:
            return f"❌ Could not update mode: {_extract_error_reason(exc)}"

    if op == "set_cap":
        try:
            cap_val = int(daily_cap or 10)
            ops["update"](db, user, {"daily_cap": cap_val})
            return f"✅ *Ease Apply Daily Cap* set to *{cap_val}/day*."
        except Exception as exc:
            return f"❌ Could not update daily cap: {_extract_error_reason(exc)}"

    if op in ("approve", "retry"):
        if not app_id:
            return f"❌ Specify the application ID (e.g., `/easeapply {op} 12`)."
        try:
            fn = ops["approve"] if op == "approve" else ops["retry"]
            row = await fn(db, user, int(app_id))
            r_id = row["id"] if isinstance(row, dict) else row.id
            r_title = row["title"] if isinstance(row, dict) else row.title
            r_company = row["company"] if isinstance(row, dict) else row.company
            r_status = row["status"] if isinstance(row, dict) else row.status
            r_channel = row["channel"] if isinstance(row, dict) else row.channel
            r_retries = int((row.get("retry_count", 0) if isinstance(row, dict) else getattr(row, "retry_count", 0)) or 0)
            r_err = row.get("error_reason") if isinstance(row, dict) else row.error_reason
            ch_badge = _wa_channel_badge(r_channel)
            if r_status == "sent":
                return f"✅ Application *#{r_id}* ({r_title} at {r_company}) was *sent* via {ch_badge}!"
            return (
                f"⚠️ Application *#{r_id}* status: *{r_status}* ({ch_badge} • Retries: {r_retries}/{MAX_EASE_APPLY_RETRIES}).\n"
                f"↳ {r_err or 'Check Ease Apply logs for details.'}"
            )
        except Exception as exc:
            return f"❌ Could not {op} application #{app_id}: {_extract_error_reason(exc)}"

    if op == "remove":
        if not app_id:
            return "❌ Specify the application ID to remove (e.g., `/easeapply remove 12`)."
        try:
            if "delete" in ops:
                res = ops["delete"](db, user, int(app_id))
                return f"🗑️ Removed Ease Apply item *#{app_id}* ({res.get('title', 'job')} — {res.get('company', '')})."
            row = db.query(EaseApplyApplication).filter(EaseApplyApplication.id == int(app_id), EaseApplyApplication.user_id == user.id).first()
            if not row:
                return f"❌ Ease Apply item #{app_id} not found."
            db.delete(row)
            db.commit()
            return f"🗑️ Removed Ease Apply item *#{app_id}*."
        except Exception as exc:
            return f"❌ Could not remove item #{app_id}: {_extract_error_reason(exc)}"

    if op in ("clear_failed", "clear_blocked"):
        scope = "failed" if op == "clear_failed" else "blocked"
        label = "failed/expired" if scope == "failed" else "blocked portal"
        try:
            if "clear" in ops:
                res = ops["clear"](db, user, scope, confirm=True)
                deleted = int(res.get("deleted", 0))
            else:
                q = db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == user.id)
                if scope == "failed":
                    q = q.filter(EaseApplyApplication.status.in_(("failed", "expired", "needs_cv")))
                else:
                    q = q.filter(
                        (EaseApplyApplication.channel == "blocked_portal")
                        | (EaseApplyApplication.status == "removed_blocked")
                    )
                deleted = q.delete(synchronize_session=False)
                db.commit()
            if deleted == 0:
                return f"📭 No {label} items found in your Ease Apply queue."
            return f"🧹 Cleared *{deleted}* {label} item(s) from your Ease Apply queue."
        except Exception as exc:
            return f"❌ Could not clear {label} items: {_extract_error_reason(exc)}"

    if op == "clear_all":
        total_cnt = db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == user.id).count()
        if total_cnt == 0:
            return "📭 Your Ease Apply queue is already empty (0 items)."
        _set_pending(user.id, {"type": "ease_apply_clear_all_confirm", "count": total_cnt})
        return _format_confirm_prompt(f"Clear ALL *{total_cnt}* item(s) from your Ease Apply queue & log.")

    return _format_ease_apply_status_wa(db, user)


def _format_inbox_summary_wa(db: Session, user: User) -> str:
    """Read-only WhatsApp Inbox summary (syncs latest events idempotently, never mutates settings)."""
    try:
        sync_inbox_events_for_user(db, user)
    except Exception:
        pass
    data = list_inbox_messages(db, user, category="all", limit=5, offset=0)
    counts = data.get("counts") or {}
    items = data.get("items") or []
    unread = int(data.get("unread_count", 0))
    if not items:
        return (
            f"📥 *Inbox Summary*\n"
            f"{WA_DIVIDER}\n"
            f"• Your inbox is empty (0 messages).\n"
            f"→ Run a scan or queue an Ease Apply job to receive updates here."
        )
    lines = [
        f"📥 *Inbox Summary ({unread} Unread)*",
        WA_DIVIDER,
        f"• Total: *{counts.get('all', len(items))}* | Messages: *{counts.get('message', 0)}* | Alerts: *{counts.get('alert', 0)}* | Updates: *{counts.get('update', 0)}*",
        WA_DIVIDER,
    ]
    for i, it in enumerate(items[:5], start=1):
        dot = "🟣" if not it.get("is_read") else "✅"
        lines.append(f"{dot} *{it['sender_name']}* — {it['subject']}")
        lines.append(f"  • Status: *{it['status_badge']}* (`{it['category']}`)")
    lines.append(WA_DIVIDER)
    lines.append("→ Open the *Inbox* tab in JobHunter AI Web to read full messages or mark them read.")
    return "\n".join(lines)


def _format_top_jobs(
    db: Session,
    user: User,
    limit: int = 5,
    min_score: Optional[float] = None,
) -> str:
    lim = max(1, min(8, int(limit or 5)))
    q = db.query(Job).filter(Job.user_id == user.id, Job.is_active == True)
    if min_score is not None:
        q = q.filter(Job.match_score >= float(min_score))
    top_jobs = q.order_by(Job.match_score.desc(), Job.id.desc()).limit(lim).all()
    if not top_jobs:
        if min_score is not None:
            return f"📭 No dashboard jobs found at *≥{int(round(float(min_score)))}%*.\n→ Your saved settings were not changed."
        return "📭 No jobs in your dashboard yet.\n→ Reply *scan now* to fetch fresh openings."
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    cv_cnt = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    pw_env = is_playwright_env_enabled()
    header = (
        f"💼 *Top {len(top_jobs)} Matched Jobs (≥{int(round(float(min_score)))}%)*"
        if min_score is not None
        else f"💼 *Top {len(top_jobs)} Matched Jobs*"
    )
    lines = [header]
    for i, j in enumerate(top_jobs, start=1):
        loc = f" • 📍 {j.location}" if (j.location or "").strip() else ""
        elig = compute_job_apply_eligibility(j.apply_url, j.description, ea_cfg, cv_cnt, pw_env)
        summ = _clean_wa_summary(j.description or j.match_reason, max_len=110)
        lines.append(WA_DIVIDER)
        lines.append(f"{_wa_ordinal(i)} *{j.title}*")
        lines.append(f"• {j.company}{loc} • 🎯 {int(round(j.match_score or 0))}%")
        lines.append(f"• Channel: {elig['badge']}")
        if summ:
            lines.append(f"• {summ}")
        if (j.apply_url or "").strip().startswith(("http://", "https://")):
            lines.append(f"🔗 Apply → {j.apply_url.strip()}")
    return "\n".join(lines)


# =============================================================================
# TIER 3: FULL NESTED DETERMINISTIC FALLBACK BOT (NO SCAN HISTORY, NO WA-ON)
# =============================================================================

def render_root_menu(
    db: Session,
    user: User,
    cfg: AppSettings,
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
) -> str:
    quota = get_whatsapp_quota_fn(user)
    cv_count = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    emails = _parse_emails(cfg.recipient_emails or "")
    block = "IT/CS" if (cfg.active_filter_block or "it") == "it" else f"Non-IT ({cfg.non_it_effective_field})"
    city = cfg.it_city if (cfg.active_filter_block or "it") == "it" else cfg.non_it_city
    return (
        f"🤖 *JobHunter AI Menu* — {user.full_name}\n"
        f"Track: {block} | City: {city} | Timer: {_format_timer_label(cfg)}\n"
        f"CVs: {cv_count} | Emails: {len(emails)}/5 | Digests: {quota['used']}/{quota['limit']}\n\n"
        f"*Reply with a number:*\n"
        f"1️⃣ Job Sources (1–5)\n"
        f"2️⃣ Categories, City & Match Score\n"
        f"3️⃣ Auto-Scan Timer\n"
        f"4️⃣ Email Alerts\n"
        f"5️⃣ CVs & ATS Check\n"
        f"6️⃣ Run Scan Now\n"
        f"7️⃣ Jobs & Status\n"
        f"8️⃣ Pause WhatsApp Alerts (OFF only)\n"
        f"9️⃣ Ease Apply (Auto-Apply & Queue)\n"
        f"🔟 Inbox Summary (Unread Messages & Alerts)"
    )


def _render_sources_menu(cfg: AppSettings) -> str:
    s1 = "ON" if cfg.enable_jsearch else "OFF"
    s2 = "ON" if getattr(cfg, "enable_ai_web_search", False) else "OFF"
    s3 = "ON" if getattr(cfg, "enable_llm_web_search", False) else "OFF"
    s4 = "ON" if cfg.enable_linkedin_public else "OFF"
    s5 = "ON" if getattr(cfg, "enable_jobspy_public", True) else "OFF"
    return (
        f"🔌 *Job Sources (Reply 1–5 to toggle, 0 = Back):*\n"
        f"1. Source 1 — JSearch RapidAPI: *{s1}*\n"
        f"2. Source 2 — Search API + Groq: *{s2}*\n"
        f"3. Source 3 — Web Search + LLM: *{s3}*\n"
        f"4. Source 4 — LinkedIn Public: *{s4}*\n"
        f"5. Source 5 — JobSpy Indeed/Glassdoor: *{s5}*\n"
        f"_(Source 6 is currently unavailable)_\n"
        f"0. Back to Menu"
    )


def _render_categories_menu(cfg: AppSettings) -> str:
    blk = "IT / CS" if (cfg.active_filter_block or "it") == "it" else f"Non-IT ({cfg.non_it_effective_field})"
    return (
        f"🎯 *Categories & City* (Active: *{blk}* | Min Match: *{int(cfg.min_match_score or 45)}%*)\n"
        f"1. IT & CS Block\n"
        f"2. Non-IT Block\n"
        f"3. Set Min Match Score (0–100)\n"
        f"0. Back to Menu"
    )


def _render_it_menu(cfg: AppSettings) -> str:
    opts = _parse_json_list_safe(cfg.it_selected_options, ["it_all_jobs"])
    cur = opts[0] if opts else "it_all_jobs"
    cur_label = IT_OPTION_LABELS.get(cur, cur)
    is_global_rem = cur == "it_global_remote"
    unpaid = "⏸️ Disabled (Global Remote)" if is_global_rem else ("✅ ON" if cfg.paid_internships_only else "⏸️ OFF")
    city_txt = "Disabled (Global Remote)" if is_global_rem else (cfg.it_city or "Overall Pakistan")
    ai_filt = "✅ ON" if (True if cfg.ai_search_filter_enabled is None else bool(cfg.ai_search_filter_enabled)) else "⏸️ OFF"
    res_cnt = max(25, int(cfg.results_per_source or 25))
    return (
        f"💻 *IT / CS Block (Block A)*\n"
        f"{WA_DIVIDER}\n"
        f"• Active: *{cur_label}*\n"
        f"• 📍 City: *{city_txt}* | Unpaid Excluded: {unpaid}\n"
        f"• AI Search Filter: {ai_filt} | Results/Source: *{res_cnt}*\n"
        f"{WA_DIVIDER}\n"
        f"1️⃣ All IT/CS Jobs\n"
        f"2️⃣ IT Internships & Freshers Only\n"
        f"3️⃣ Global (Worldwide Remote)\n"
        f"4️⃣ Toggle Exclude Unpaid Internships\n"
        f"5️⃣ Change IT City\n"
        f"→ 0. Back"
    )


def _render_non_it_menu(cfg: AppSettings) -> str:
    lvls = _parse_json_list_safe(cfg.non_it_role_levels, ["regular", "freshers_internships"])
    reg_icon = "✅" if "regular" in lvls else "⏸️"
    fr_icon = "✅" if "freshers_internships" in lvls else "⏸️"
    ai_filt = "✅ ON" if (True if cfg.ai_search_filter_enabled is None else bool(cfg.ai_search_filter_enabled)) else "⏸️ OFF"
    res_cnt = max(25, int(cfg.results_per_source or 25))
    return (
        f"🏢 *Non-IT Block (Block B)*\n"
        f"{WA_DIVIDER}\n"
        f"• Field: *{cfg.non_it_effective_field}* | 📍 City: *{cfg.non_it_city or 'Overall Pakistan'}*\n"
        f"• Role Levels: {reg_icon} Regular | {fr_icon} Freshers & Internships\n"
        f"• AI Search Filter: {ai_filt} | Results/Source: *{res_cnt}*\n"
        f"{WA_DIVIDER}\n"
        f"1️⃣ Choose Non-IT Field (35 fields + Other)\n"
        f"2️⃣ Toggle Role Levels (Regular / Freshers)\n"
        f"3️⃣ Change Non-IT City\n"
        f"→ 0. Back"
    )


def _render_cities_menu(block_label: str) -> str:
    lines = [f"📍 *Select {block_label} City (1–{len(CITY_OPTIONS)}, 0 = Back):*"]
    for i, c in enumerate(CITY_OPTIONS, start=1):
        lines.append(f"{i}. {c}")
    lines.append("0. Back")
    return "\n".join(lines)


def _render_non_it_fields_menu(page: int = 1) -> str:
    # 36 entries (35 fields + Other) split into 3 clean pages of 12
    page_size = 12
    start = (page - 1) * page_size
    chunk = NON_IT_TOP_FIELDS[start : start + page_size]
    lines = [f"📚 *Non-IT Fields (Page {page}/3 — reply number or type field name):*"]
    for idx, f in enumerate(chunk, start=start + 1):
        lines.append(f"{idx}. {f}")
    if page < 3:
        lines.append("Reply *next* for more fields, or *0* to go back.")
    else:
        lines.append("Reply *prev* for earlier fields, or *0* to go back.")
    return "\n".join(lines)


def _render_role_levels_menu(cfg: AppSettings) -> str:
    lvls = _parse_json_list_safe(cfg.non_it_role_levels, ["regular", "freshers_internships"])
    r_on = "ON" if "regular" in lvls else "OFF"
    f_on = "ON" if "freshers_internships" in lvls else "OFF"
    return (
        f"🎚️ *Non-IT Role Levels (min 1 active):*\n"
        f"1. Toggle Regular Jobs (currently *{r_on}*)\n"
        f"2. Toggle Freshers & Internships (currently *{f_on}*)\n"
        f"0. Back"
    )


def _render_timer_menu(cfg: AppSettings) -> str:
    return (
        f"⏱️ *Auto-Scan Timer* (Current: *{_format_timer_label(cfg)}*)\n"
        f"1. Off\n"
        f"2. 5 hours\n"
        f"3. 8 hours\n"
        f"4. 12 hours\n"
        f"5. 1 day\n"
        f"0. Back to Menu"
    )


def _render_emails_menu(cfg: AppSettings, user: User) -> str:
    slots = _get_user_email_slots(cfg, user)
    active_cnt = sum(1 for s in slots if s.get("enabled"))
    return (
        f"📧 *Email Alerts* (*{'ON' if cfg.email_enabled else 'OFF'}* | {len(slots)}/5 slots • {active_cnt} active)\n"
        f"1. Toggle Master Email Alerts ON/OFF\n"
        f"2. Toggle Individual Email Slot (1–{len(slots)}) ON/OFF\n"
        f"3. Add Recipient Email (max 5)\n"
        f"4. Remove Email (Slots 2–5 only; Slot 1 locked)\n"
        f"5. List All Email Slots\n"
        f"0. Back to Menu"
    )


def _render_cvs_menu(cvs: List[CVProfile]) -> str:
    n = len(cvs)
    if n == 0:
        return (
            "📄 *CVs & ATS Check (0 CVs uploaded)*\n"
            "1. How to Upload CV (PDF/DOCX ≤ 5 MB)\n"
            "0. Back to Menu"
        )
    if n == 1:
        c = cvs[0]
        return (
            f"📄 *CVs & ATS Check (1 CV: {c.name})*\n"
            f"1. View CV Details\n"
            f"2. Run ATS-Proof Check\n"
            f"3. Delete CV\n"
            f"0. Back to Menu"
        )
    return (
        f"📄 *CVs & ATS Check ({n} CVs uploaded)*\n"
        f"1. List All CVs\n"
        f"2. Extract CV Details\n"
        f"3. Run ATS-Proof Check\n"
        f"4. Delete a CV\n"
        f"0. Back to Menu"
    )


def _render_jobs_status_menu() -> str:
    return (
        "📊 *Jobs & Status*\n"
        "1. Account Summary & Quota\n"
        "2. Top 5 Matched Jobs\n"
        "3. Clear Dashboard Jobs\n"
        "0. Back to Menu"
    )


async def _handle_fallback_bot(
    db: Session,
    user: User,
    cfg: AppSettings,
    admin_cfg: Optional[AppSettings],
    raw_text: str,
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
    run_scan_fn: Callable[..., Any],
    delete_cv_fn: Callable[[Session, User, CVProfile], int],
    prefix_note: str = "",
    fallback_reason_key: str = "both_off",
    ease_apply_ops: Optional[Dict[str, Callable[..., Any]]] = None,
) -> str:
    text = (raw_text or "").strip()
    low = text.lower()
    state = _get_menu_state(user.id)
    screen = state["screen"] if state else "root"
    sdata = state["data"] if state else {}

    def _with_prefix(msg: str) -> str:
        return f"{prefix_note}\n\n{msg}" if prefix_note else msg

    def _unrecognized_reply(menu_text: str) -> str:
        if _is_long_question_or_prose(text):
            if prefix_note:
                # First-contact unavailable/limit banner is already shown on this turn; add brief long-question note
                return f"{prefix_note}\n\nℹ️ I can't understand long questions in Menu Mode — please use the numbered options below:\n\n{menu_text}"
            lq_notice = _consume_long_question_notice(user.id, fallback_reason_key)
            return f"{lq_notice}\n\n{menu_text}" if lq_notice else menu_text
        # Short off-menu text (e.g. "abc"): no long-question disclaimer; cleanly re-show current menu
        return _with_prefix(menu_text)

    if low in ("menu", "hi", "hello", "hey", "options", "help", "start"):
        _set_menu_state(user.id, "root")
        return _unrecognized_reply(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))

    # --- ROOT ---
    if screen == "root":
        if text == "1":
            _set_menu_state(user.id, "sources")
            return _with_prefix(_render_sources_menu(cfg))
        if text == "2":
            _set_menu_state(user.id, "categories")
            return _with_prefix(_render_categories_menu(cfg))
        if text == "3":
            _set_menu_state(user.id, "timer")
            return _with_prefix(_render_timer_menu(cfg))
        if text == "4":
            _set_menu_state(user.id, "emails")
            return _with_prefix(_render_emails_menu(cfg, user))
        if text == "5":
            cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
            _set_menu_state(user.id, "cvs")
            return _with_prefix(_render_cvs_menu(cvs))
        if text == "6":
            try:
                scan_res = await run_scan_fn(db, user)
                new_cnt = scan_res.get("new_jobs", scan_res.get("saved_jobs", 0)) if isinstance(scan_res, dict) else 0
                found_cnt = scan_res.get("total_found", scan_res.get("fetched_jobs", new_cnt)) if isinstance(scan_res, dict) else 0
                q = get_whatsapp_quota_fn(user)
                return _with_prefix(
                    f"🚀 Scan complete! Found *{found_cnt}* jobs (*{new_cnt}* new/updated). Digests used: {q['used']}/{q['limit']} today.\nReply *menu* for options."
                )
            except Exception as exc:
                return _with_prefix(f"❌ Scan failed: {_extract_error_reason(exc)}")
        if text == "7":
            _set_menu_state(user.id, "jobs_status")
            return _with_prefix(_render_jobs_status_menu())
        if text == "8":
            _set_menu_state(user.id, "pause_wa_confirm")
            return _with_prefix(
                "⚠️ Are you sure you want to *pause WhatsApp Alerts (OFF)*?\n"
                "Once paused, I will stop replying here until you re-enable WhatsApp Alerts in the Web or Mobile app.\n"
                "Reply *yes* to pause, or *0* to cancel."
            )
        if text == "9":
            _set_menu_state(user.id, "ease_apply")
            return _with_prefix(_render_ease_apply_menu(db, user))
        if text == "10":
            return _with_prefix(_format_inbox_summary_wa(db, user) + "\n\nReply *menu* for options.")
        _set_menu_state(user.id, "root")
        return _unrecognized_reply(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))

    # --- EASE APPLY SUB-MENU ---
    if screen == "ease_apply":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        cvs_ea = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
        if not cvs_ea:
            return _with_prefix(WA_EASE_NO_CV_MSG + "\n\n→ 0. Back to Menu")
        if text == "1":
            msg = await _execute_ease_apply_operation(db, user, "toggle", ease_apply_ops)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "2":
            msg = await _execute_ease_apply_operation(db, user, "email_toggle", ease_apply_ops)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "3":
            msg = await _execute_ease_apply_operation(db, user, "set_mode", ease_apply_ops)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "4":
            _set_menu_state(user.id, "ease_apply_cap")
            return _with_prefix("🔢 Enter new Ease Apply Daily Cap (1–100), or *0* to go back:")
        if text == "5":
            _set_menu_state(user.id, "ease_apply_cv")
            msg = await _execute_ease_apply_operation(db, user, "list_cvs", ease_apply_ops)
            return _with_prefix(msg + "\n→ 0. Back")
        if text == "6":
            msg = _format_ease_apply_logs_wa(db, user, only_pending=False)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "7":
            msg = await _execute_ease_apply_operation(db, user, "clear_failed", ease_apply_ops)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "8":
            msg = await _execute_ease_apply_operation(db, user, "clear_blocked", ease_apply_ops)
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        if text == "9":
            msg = await _execute_ease_apply_operation(db, user, "clear_all", ease_apply_ops)
            return _with_prefix(msg)
        return _unrecognized_reply(_render_ease_apply_menu(db, user))

    if screen == "ease_apply_cap":
        if text == "0":
            _set_menu_state(user.id, "ease_apply")
            return _with_prefix(_render_ease_apply_menu(db, user))
        if text.isdigit():
            msg = await _execute_ease_apply_operation(db, user, "set_cap", ease_apply_ops, daily_cap=int(text))
            _set_menu_state(user.id, "ease_apply")
            return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))
        return _with_prefix("❌ Enter a valid number between 1 and 100, or *0* to go back.")

    if screen == "ease_apply_cv":
        if text == "0":
            _set_menu_state(user.id, "ease_apply")
            return _with_prefix(_render_ease_apply_menu(db, user))
        msg = await _execute_ease_apply_operation(db, user, "select_cv", ease_apply_ops, cv_query=text)
        _set_menu_state(user.id, "ease_apply")
        return _with_prefix(msg + "\n\n" + _render_ease_apply_menu(db, user))

    # --- PAUSE WA CONFIRM ---
    if screen == "pause_wa_confirm":
        if low in ("yes", "confirm", "y", "haan", "han"):
            try:
                apply_settings_fn(db, user, {"whatsapp_alerts_enabled": False})
                _clear_menu_state(user.id)
                _clear_pending(user.id)
                return WA_PAUSED_FINAL_MSG
            except Exception as exc:
                return _with_prefix(f"❌ Could not pause WhatsApp alerts: {_extract_error_reason(exc)}")
        _set_menu_state(user.id, "root")
        return _with_prefix("Cancelled. WhatsApp alerts stay ON.\n\n" + render_root_menu(db, user, cfg, get_whatsapp_quota_fn))

    # --- SOURCES ---
    if screen == "sources":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        inline_key = extract_bracketed_value(text)
        num_lead = re.match(r"^([1-6])", text)
        if num_lead:
            idx = num_lead.group(1)
            if idx == "6":
                return _with_prefix("🔒 Source 6 (Global Remote API) is currently unavailable.\n\n" + _render_sources_menu(cfg))
            src_key = f"source_{idx}"
            cur_val = bool(getattr(cfg, SOURCE_META[src_key]["field"], False))
            msg, entered_pending = await _toggle_source_with_rules(
                db, user, cfg, src_key, not cur_val, inline_key, apply_settings_fn
            )
            if entered_pending:
                return _with_prefix(msg)
            db.refresh(cfg)
            return _with_prefix(f"{msg}\n\n{_render_sources_menu(cfg)}")
        return _unrecognized_reply(_render_sources_menu(cfg))

    # --- CATEGORIES ---
    if screen == "categories":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        if text == "1":
            try:
                cfg = apply_settings_fn(db, user, {"active_filter_block": "it"})
            except Exception as exc:
                return _with_prefix(f"❌ Error switching to IT: {_extract_error_reason(exc)}")
            _set_menu_state(user.id, "it_block")
            return _with_prefix(_render_it_menu(cfg))
        if text == "2":
            try:
                cfg = apply_settings_fn(db, user, {"active_filter_block": "non_it"})
            except Exception as exc:
                return _with_prefix(f"❌ Error switching to Non-IT: {_extract_error_reason(exc)}")
            _set_menu_state(user.id, "non_it_block")
            return _with_prefix(_render_non_it_menu(cfg))
        if text == "3":
            _set_menu_state(user.id, "min_match_input")
            return _with_prefix(f"Enter new Min Match Score (0–100). Current: *{int(cfg.min_match_score or 45)}%* (or *0* to go back).")
        return _unrecognized_reply(_render_categories_menu(cfg))

    if screen == "min_match_input":
        if low in ("back", "cancel"):
            _set_menu_state(user.id, "categories")
            return _with_prefix(_render_categories_menu(cfg))
        try:
            val = float(text.replace("%", "").strip())
            if val < 0 or val > 100:
                raise ValueError("Min match score must be between 0 and 100.")
            cfg = apply_settings_fn(db, user, {"min_match_score": val})
            _set_menu_state(user.id, "categories")
            return _with_prefix(f"✅ Min Match Score set to *{int(cfg.min_match_score)}%*.\n\n{_render_categories_menu(cfg)}")
        except Exception as exc:
            return _with_prefix(f"❌ Invalid score: {_extract_error_reason(exc)}. Enter a number 0–100.")

    # --- IT BLOCK ---
    if screen == "it_block":
        if text == "0":
            _set_menu_state(user.id, "categories")
            return _with_prefix(_render_categories_menu(cfg))
        it_map = {"1": "it_all_jobs", "2": "it_internships_freshers", "3": "it_global_remote"}
        if text in it_map:
            try:
                cfg = apply_settings_fn(db, user, {"active_filter_block": "it", "it_selected_options": [it_map[text]]})
                return _with_prefix(f"✅ IT Option updated to *{it_map[text]}*.\n\n{_render_it_menu(cfg)}")
            except Exception as exc:
                return _with_prefix(f"❌ Failed: {_extract_error_reason(exc)}")
        if text == "4":
            try:
                cfg = apply_settings_fn(db, user, {"paid_internships_only": not bool(cfg.paid_internships_only)})
                return _with_prefix(f"✅ Exclude Unpaid Internships is now *{'ON' if cfg.paid_internships_only else 'OFF'}*.\n\n{_render_it_menu(cfg)}")
            except Exception as exc:
                return _with_prefix(f"❌ Failed: {_extract_error_reason(exc)}")
        if text == "5":
            _set_menu_state(user.id, "city_select", {"block": "it"})
            return _with_prefix(_render_cities_menu("IT"))
        return _unrecognized_reply(_render_it_menu(cfg))

    # --- NON-IT BLOCK ---
    if screen == "non_it_block":
        if text == "0":
            _set_menu_state(user.id, "categories")
            return _with_prefix(_render_categories_menu(cfg))
        if text == "1":
            _set_menu_state(user.id, "non_it_fields", {"page": 1})
            return _with_prefix(_render_non_it_fields_menu(1))
        if text == "2":
            _set_menu_state(user.id, "non_it_roles")
            return _with_prefix(_render_role_levels_menu(cfg))
        if text == "3":
            _set_menu_state(user.id, "city_select", {"block": "non_it"})
            return _with_prefix(_render_cities_menu("Non-IT"))
        return _unrecognized_reply(_render_non_it_menu(cfg))

    if screen == "non_it_fields":
        page = int(sdata.get("page", 1))
        if text == "0":
            _set_menu_state(user.id, "non_it_block")
            return _with_prefix(_render_non_it_menu(cfg))
        if low == "next" and page < 3:
            _set_menu_state(user.id, "non_it_fields", {"page": page + 1})
            return _with_prefix(_render_non_it_fields_menu(page + 1))
        if low == "prev" and page > 1:
            _set_menu_state(user.id, "non_it_fields", {"page": page - 1})
            return _with_prefix(_render_non_it_fields_menu(page - 1))
        if text.isdigit():
            idx = int(text)
            if 1 <= idx <= len(NON_IT_TOP_FIELDS):
                chosen_field = NON_IT_TOP_FIELDS[idx - 1]
                if chosen_field == "Other":
                    _set_menu_state(user.id, "non_it_custom_field")
                    return _with_prefix("✏️ Type your custom Non-IT field name (or *0* to cancel):")
                try:
                    cfg = apply_settings_fn(
                        db,
                        user,
                        {"active_filter_block": "non_it", "non_it_selected_field": chosen_field, "non_it_custom_field": ""},
                    )
                    _set_menu_state(user.id, "non_it_block")
                    return _with_prefix(f"✅ Non-IT Field set to *{chosen_field}*.\n\n{_render_non_it_menu(cfg)}")
                except Exception as exc:
                    return _with_prefix(f"❌ Failed: {_extract_error_reason(exc)}")
        # Allow typing a field name directly
        sel, custom, is_pre = _match_non_it_field(text)
        try:
            cfg = apply_settings_fn(
                db,
                user,
                {"active_filter_block": "non_it", "non_it_selected_field": sel, "non_it_custom_field": custom},
            )
            _set_menu_state(user.id, "non_it_block")
            note = (
                f"✅ Non-IT Field set to *{sel}*."
                if is_pre
                else f"ℹ️ '{custom}' is not in the standard list — set to *Other* (*{custom}*)."
            )
            return _with_prefix(f"{note}\n\n{_render_non_it_menu(cfg)}")
        except Exception as exc:
            return _with_prefix(f"❌ Failed: {_extract_error_reason(exc)}")

    if screen == "non_it_custom_field":
        if text == "0":
            _set_menu_state(user.id, "non_it_block")
            return _with_prefix(_render_non_it_menu(cfg))
        try:
            cfg = apply_settings_fn(
                db,
                user,
                {"active_filter_block": "non_it", "non_it_selected_field": "Other", "non_it_custom_field": text},
            )
            _set_menu_state(user.id, "non_it_block")
            return _with_prefix(f"✅ Custom Non-IT Field saved: *{cfg.non_it_effective_field}*.\n\n{_render_non_it_menu(cfg)}")
        except Exception as exc:
            return _with_prefix(f"❌ Could not save custom field: {_extract_error_reason(exc)}")

    if screen == "non_it_roles":
        if text == "0":
            _set_menu_state(user.id, "non_it_block")
            return _with_prefix(_render_non_it_menu(cfg))
        lvls = _parse_json_list_safe(cfg.non_it_role_levels, ["regular", "freshers_internships"])
        target_key = "regular" if text == "1" else ("freshers_internships" if text == "2" else None)
        if target_key:
            next_lvls = [x for x in lvls if x != target_key] if target_key in lvls else lvls + [target_key]
            try:
                cfg = apply_settings_fn(db, user, {"active_filter_block": "non_it", "non_it_role_levels": next_lvls})
                return _with_prefix(f"✅ Role levels updated.\n\n{_render_role_levels_menu(cfg)}")
            except Exception as exc:
                return _with_prefix(f"❌ {_extract_error_reason(exc)}\n\n{_render_role_levels_menu(cfg)}")
        return _with_prefix(_render_role_levels_menu(cfg))

    if screen == "city_select":
        blk = sdata.get("block", "it")
        if text == "0":
            _set_menu_state(user.id, "it_block" if blk == "it" else "non_it_block")
            return _with_prefix(_render_it_menu(cfg) if blk == "it" else _render_non_it_menu(cfg))
        chosen_city = None
        if text.isdigit():
            idx = int(text)
            if 1 <= idx <= len(CITY_OPTIONS):
                chosen_city = CITY_OPTIONS[idx - 1]
        else:
            chosen_city = _match_city(text)
        if chosen_city:
            field_name = "it_city" if blk == "it" else "non_it_city"
            try:
                cfg = apply_settings_fn(db, user, {field_name: chosen_city})
                _set_menu_state(user.id, "it_block" if blk == "it" else "non_it_block")
                return _with_prefix(
                    f"✅ City updated to *{chosen_city}*.\n\n"
                    + (_render_it_menu(cfg) if blk == "it" else _render_non_it_menu(cfg))
                )
            except Exception as exc:
                return _with_prefix(f"❌ Could not update city: {_extract_error_reason(exc)}")
        return _with_prefix(_render_cities_menu("IT" if blk == "it" else "Non-IT"))

    # --- TIMER ---
    if screen == "timer":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        tmap = {"1": "off", "2": "5h", "3": "8h", "4": "12h", "5": "1d"}
        if text in tmap:
            try:
                cfg = apply_settings_fn(db, user, {"auto_scan_preset": tmap[text]})
                _set_menu_state(user.id, "root")
                return _with_prefix(f"✅ Auto-Scan Timer set to *{_format_timer_label(cfg)}*.\n\n" + render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
            except Exception as exc:
                return _with_prefix(f"❌ Timer update failed: {_extract_error_reason(exc)}")
        return _unrecognized_reply(_render_timer_menu(cfg))

    # --- EMAIL ALERTS (5 SLOTS, SLOT 1 LOCKED + PER-SLOT TOGGLE) ---
    if screen == "emails":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        slots = _get_user_email_slots(cfg, user)
        if text == "1":
            try:
                cfg = apply_settings_fn(db, user, {"email_enabled": not bool(cfg.email_enabled)})
                return _with_prefix(f"✅ Master Email Alerts turned *{'ON' if cfg.email_enabled else 'OFF'}*.\n\n{_render_emails_menu(cfg, user)}")
            except Exception as exc:
                return _with_prefix(f"❌ Failed: {_extract_error_reason(exc)}")
        if text == "2":
            _set_menu_state(user.id, "email_toggle_slot")
            return _with_prefix(
                _format_email_slots_list(slots, bool(cfg.email_enabled))
                + "\n\nReply with the slot number (1–"
                + str(len(slots))
                + ") to toggle ON/OFF, or *0* to go back."
            )
        if text == "3":
            if len(slots) >= 5:
                return _with_prefix("❌ Maximum 5 email slots reached. Remove a slot (2–5) first.\n\n" + _render_emails_menu(cfg, user))
            _set_menu_state(user.id, "email_add")
            return _with_prefix(f"✉️ Enter the email address to add ({len(slots)}/5 slots used), or *0* to cancel:")
        if text == "4":
            if len(slots) <= 1:
                return _with_prefix(
                    f"🔒 Only Slot 1 ({user.email}) exists and it is locked to your login email. You can toggle it OFF under option 2.\n\n{_render_emails_menu(cfg, user)}"
                )
            _set_menu_state(user.id, "email_remove")
            lines = ["🗑️ Reply with slot number (2–" + str(len(slots)) + ") or email to remove (Slot 1 is locked, *0* to cancel):"]
            for i, s in enumerate(slots, start=1):
                lock_tag = " 🔒 (locked)" if s.get("locked") else ""
                lines.append(f"{i}. {s['email']}{lock_tag}")
            return _with_prefix("\n".join(lines))
        if text == "5":
            return _with_prefix(_format_email_slots_list(slots, bool(cfg.email_enabled)) + "\n\n" + _render_emails_menu(cfg, user))
        return _unrecognized_reply(_render_emails_menu(cfg, user))

    if screen == "email_toggle_slot":
        if text == "0":
            _set_menu_state(user.id, "emails")
            return _with_prefix(_render_emails_menu(cfg, user))
        slots = _get_user_email_slots(cfg, user)
        if text.isdigit() and 1 <= int(text) <= len(slots):
            idx = int(text) - 1
            slots[idx]["enabled"] = not bool(slots[idx]["enabled"])
            try:
                cfg = apply_settings_fn(db, user, {"recipient_email_slots": slots})
                new_state = "ON" if slots[idx]["enabled"] else "OFF"
                _set_menu_state(user.id, "emails")
                return _with_prefix(
                    f"✅ Slot {idx + 1} (*{slots[idx]['email']}*) is now *{new_state}*.\n\n{_render_emails_menu(cfg, user)}"
                )
            except Exception as exc:
                return _with_prefix(f"❌ Could not toggle slot: {_extract_error_reason(exc)}")
        return _with_prefix(f"Reply with a valid slot number (1–{len(slots)}) or *0* to cancel.")

    if screen == "email_add":
        if text == "0":
            _set_menu_state(user.id, "emails")
            return _with_prefix(_render_emails_menu(cfg, user))
        slots = _get_user_email_slots(cfg, user)
        if not EMAIL_RE.match(text):
            return _with_prefix(f"❌ Invalid email format: '{text}'. Try again or reply *0* to cancel.")
        if text.lower() in [s["email"].lower() for s in slots]:
            _set_menu_state(user.id, "emails")
            return _with_prefix(f"ℹ️ {text} is already saved.\n\n{_render_emails_menu(cfg, user)}")
        if len(slots) >= 5:
            _set_menu_state(user.id, "emails")
            return _with_prefix("❌ Maximum 5 email slots allowed.\n\n" + _render_emails_menu(cfg, user))
        slots.append({"email": text, "enabled": True, "locked": False})
        try:
            cfg = apply_settings_fn(db, user, {"recipient_email_slots": slots, "email_enabled": True})
            _set_menu_state(user.id, "emails")
            return _with_prefix(f"✅ Added *{text}* to Slot {len(slots)} ({len(slots)}/5).\n\n{_render_emails_menu(cfg, user)}")
        except Exception as exc:
            return _with_prefix(f"❌ Could not save email: {_extract_error_reason(exc)}")

    if screen == "email_remove":
        if text == "0":
            _set_menu_state(user.id, "emails")
            return _with_prefix(_render_emails_menu(cfg, user))
        slots = _get_user_email_slots(cfg, user)
        target_idx = None
        if text.isdigit() and 1 <= int(text) <= len(slots):
            target_idx = int(text) - 1
        else:
            for i, s in enumerate(slots):
                if s["email"].lower() == low:
                    target_idx = i
                    break
        if target_idx is None:
            return _with_prefix("❌ Email not found. Reply with a valid slot number (2–5), address, or *0* to cancel.")
        if target_idx == 0 or slots[target_idx].get("locked"):
            return _with_prefix(
                f"🔒 Slot 1 is locked to your login email (*{user.email}*) and cannot be removed. Use option 2 to toggle it OFF instead."
            )
        removed_addr = slots[target_idx]["email"]
        updated_slots = [s for i, s in enumerate(slots) if i != target_idx]
        try:
            cfg = apply_settings_fn(db, user, {"recipient_email_slots": updated_slots})
            _set_menu_state(user.id, "emails")
            return _with_prefix(f"✅ Removed *{removed_addr}* ({len(updated_slots)}/5 slots left).\n\n{_render_emails_menu(cfg, user)}")
        except Exception as exc:
            return _with_prefix(f"❌ Could not remove email: {_extract_error_reason(exc)}")

    # --- CVs & ATS (DYNAMIC) ---
    if screen == "cvs":
        cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        n = len(cvs)
        if n == 0:
            return _with_prefix(
                "📎 Simply attach and send your *PDF or DOCX* CV (max 5 MB) right here in this WhatsApp chat! "
                "I'll extract your skills and run an instant ATS check.\n\n0. Back to Menu"
            )
        if n == 1:
            cv = cvs[0]
            if text == "1":
                return _with_prefix(_format_cv_extract(cv) + "\n\n" + _render_cvs_menu(cvs))
            if text == "2":
                ats_msg = await _format_ats_reply(cv, cfg, admin_cfg)
                return _with_prefix(ats_msg + "\n\n" + _render_cvs_menu(cvs))
            if text == "3":
                _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": cv.id})
                return _with_prefix(f"⚠️ Confirm delete *{cv.name}* ({cv.filename})? Reply *yes* to delete or *cancel*.")
            return _with_prefix(_render_cvs_menu(cvs))
        # n > 1
        if text == "1":
            lines = [f"📄 *Your Uploaded CVs ({n}):*"]
            for i, c in enumerate(cvs, start=1):
                lines.append(f"{i}. *{c.name}* ({c.filename}) — {c.target_role}")
            return _with_prefix("\n".join(lines) + "\n\n" + _render_cvs_menu(cvs))
        if text == "2":
            _set_menu_state(user.id, "cv_pick", {"action": "extract"})
            _, prompt_txt = _resolve_cv_selection(cvs, "")
            return _with_prefix(prompt_txt + "\n0. Back")
        if text == "3":
            _set_menu_state(user.id, "cv_pick", {"action": "ats"})
            _, prompt_txt = _resolve_cv_selection(cvs, "")
            return _with_prefix(prompt_txt + "\n0. Back")
        if text == "4":
            _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": None})
            _, prompt_txt = _resolve_cv_selection(cvs, "")
            return _with_prefix(prompt_txt + "\n(Reply with number/name, or *cancel*.)")
        return _with_prefix(_render_cvs_menu(cvs))

    if screen == "cv_pick":
        cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
        if text == "0":
            _set_menu_state(user.id, "cvs")
            return _with_prefix(_render_cvs_menu(cvs))
        chosen, err_msg = _resolve_cv_selection(cvs, text)
        if not chosen:
            return _with_prefix(err_msg)
        act_kind = sdata.get("action", "extract")
        _set_menu_state(user.id, "cvs")
        if act_kind == "ats":
            ats_msg = await _format_ats_reply(chosen, cfg, admin_cfg)
            return _with_prefix(ats_msg + "\n\n" + _render_cvs_menu(cvs))
        return _with_prefix(_format_cv_extract(chosen) + "\n\n" + _render_cvs_menu(cvs))

    # --- JOBS & STATUS ---
    if screen == "jobs_status":
        if text == "0":
            _set_menu_state(user.id, "root")
            return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
        if text == "1":
            return _with_prefix(_format_status_summary(db, user, cfg, get_whatsapp_quota_fn) + "\n\n" + _render_jobs_status_menu())
        if text == "2":
            return _with_prefix(_format_top_jobs(db, user, 5) + "\n\n" + _render_jobs_status_menu())
        if text == "3":
            j_cnt = db.query(Job).filter(Job.user_id == user.id).count()
            if j_cnt == 0:
                return _with_prefix("📭 Your dashboard is already empty (0 jobs).\n\n" + _render_jobs_status_menu())
            _set_pending(user.id, {"type": "clear_jobs_confirm", "count": j_cnt})
            return _with_prefix(_format_confirm_prompt(f"Clear *{j_cnt}* job(s) from your dashboard."))
        return _unrecognized_reply(_render_jobs_status_menu())

    _set_menu_state(user.id, "root")
    return _with_prefix(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))


# =============================================================================
# PENDING MULTI-TURN HANDLER & SECURITY GUARDS
# =============================================================================

async def _handle_pending_state(
    db: Session,
    user: User,
    cfg: AppSettings,
    text: str,
    pending: Dict[str, Any],
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
    delete_cv_fn: Callable[[Session, User, CVProfile], int],
    clear_jobs_fn: Optional[Callable[[Session, User], int]] = None,
    ease_apply_ops: Optional[Dict[str, Callable[..., Any]]] = None,
) -> Optional[str]:
    low = text.strip().lower()
    if low in ("cancel", "stop", "nevermind", "abort", "no", "nahi", "nhi"):
        _clear_pending(user.id)
        return "Cancelled. No changes were made."

    ptype = pending.get("type")

    if ptype == "api_key":
        source_key = pending.get("source")
        extracted = extract_bracketed_value(text) or text.strip()
        ok, msg = await _verify_and_enable_source_with_key(
            db, user, cfg, source_key, extracted, apply_settings_fn
        )
        if ok:
            _clear_pending(user.id)
        return msg

    if ptype == "cv_delete":
        cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
        awaiting_id = pending.get("awaiting_confirm_cv_id")
        if awaiting_id:
            if low in ("yes", "confirm", "delete", "haan", "han", "ok", "y"):
                target = db.query(CVProfile).filter(CVProfile.id == awaiting_id, CVProfile.user_id == user.id).first()
                _clear_pending(user.id)
                if not target:
                    return "That CV was already deleted."
                deleted_name = target.name
                remaining = delete_cv_fn(db, user, target)
                return f"🗑️ Deleted CV *{deleted_name}* (DB + file removed). Remaining CVs: *{remaining}*."
            return "Reply *yes* to permanently delete this CV, or *cancel* to keep it."

        chosen, err_msg = _resolve_cv_selection(cvs, text)
        if not chosen:
            return f"{err_msg}\n(Or reply *cancel* to abort.)"
        _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": chosen.id})
        return f"⚠️ Confirm delete *{chosen.name}* ({chosen.filename})? Reply *yes* to delete or *cancel*."

    if ptype == "ease_apply_clear_all_confirm":
        if low in ("yes", "confirm", "y", "haan", "han"):
            _clear_pending(user.id)
            try:
                ops = ease_apply_ops or {}
                if "clear" in ops:
                    res = ops["clear"](db, user, "all", confirm=True)
                    cleared = int(res.get("deleted", 0))
                else:
                    cleared = db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == user.id).delete()
                    db.commit()
                return (
                    f"🧹 *Ease Apply Queue Cleared*\n"
                    f"{WA_DIVIDER}\n"
                    f"• Removed *{cleared}* item(s) from your Ease Apply queue & log."
                )
            except Exception as exc:
                return f"❌ Could not clear Ease Apply queue: {_extract_error_reason(exc)}"
        _clear_pending(user.id)
        return "Cancelled. Your Ease Apply queue was kept."

    if ptype == "clear_jobs_confirm":
        if low in ("yes", "confirm", "y", "haan", "han"):
            _clear_pending(user.id)
            try:
                if clear_jobs_fn:
                    cleared = clear_jobs_fn(db, user)
                else:
                    cleared = db.query(Job).filter(Job.user_id == user.id).delete()
                    db.commit()
                return (
                    f"✅ *Dashboard Cleared*\n"
                    f"{WA_DIVIDER}\n"
                    f"• Removed *{cleared}* job(s) from your dashboard.\n"
                    f"→ Reply *scan now* anytime to fetch fresh openings."
                )
            except Exception as exc:
                return f"❌ Could not clear dashboard jobs: {_extract_error_reason(exc)}"
        _clear_pending(user.id)
        return "Cancelled. Your dashboard jobs were kept."

    if ptype == "confirm_mutation":
        if low in ("yes", "confirm", "y", "haan", "han"):
            updates = pending.get("updates") or {}
            success_msg = pending.get("success_msg") or "✅ Setting updated."
            _clear_pending(user.id)
            try:
                apply_settings_fn(db, user, updates)
                return success_msg
            except Exception as exc:
                return f"❌ Update failed: {_extract_error_reason(exc)}"
        _clear_pending(user.id)
        return "Cancelled. No settings were changed."

    if ptype == "pause_wa_confirm":
        if low in ("yes", "confirm", "y", "haan", "han"):
            try:
                apply_settings_fn(db, user, {"whatsapp_alerts_enabled": False})
                _clear_pending(user.id)
                _clear_menu_state(user.id)
                return WA_PAUSED_FINAL_MSG
            except Exception as exc:
                _clear_pending(user.id)
                return f"❌ Could not pause WhatsApp alerts: {_extract_error_reason(exc)}"
        _clear_pending(user.id)
        return "Cancelled. WhatsApp alerts stay ON."

    return None


def _check_security_blocks(text: str) -> Optional[str]:
    if _WA_NUMBER_CHANGE_RE.search(text):
        return (
            "🔒 Changing your WhatsApp number is blocked on WhatsApp because this number is "
            "linked to your active bot session. Please update it in the Web or Mobile app."
        )
    if _WA_ALERTS_ON_RE.search(text):
        return (
            "🔒 Re-enabling WhatsApp Alerts ON is only allowed inside the JobHunter AI Web or Mobile app."
        )
    if _LLM_SETTINGS_BLOCK_RE.search(text):
        return (
            "🔒 Modifying or disabling LLM settings is blocked on WhatsApp — please manage AI/LLM "
            "settings in the Web or Mobile app."
        )
    if _SECURITY_BLOCK_RE.search(text):
        return (
            "🔒 Password, 2FA, Telegram, SMTP, and account deletion actions are only allowed inside the "
            "JobHunter AI Web or Mobile app."
        )
    return None


def _parse_llm_json(raw: str) -> Optional[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        m = re.search(r"\{.*\}", text, re.DOTALL)
        if m:
            try:
                parsed = json.loads(m.group(0))
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


# =============================================================================
# MAIN ENTRY POINT: MULTI-TIER LLM CHAIN (USER LLM -> ADMIN GROQ -> FALLBACK)
# =============================================================================

async def transcribe_voice_with_groq(
    audio_bytes: bytes,
    filename: str,
    mimetype: str,
    groq_api_key: str,
) -> Tuple[Optional[str], Optional[str]]:
    """Transcribe Urdu/English/Hindi/mixed WhatsApp voice notes using Groq Whisper (whisper-large-v3-turbo)."""
    if not groq_api_key:
        return None, "Groq API key not configured."
    try:
        async with httpx.AsyncClient(timeout=35.0) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {groq_api_key}"},
                data={
                    "model": "whisper-large-v3-turbo",
                    "response_format": "json",
                },
                files={
                    "file": (filename or "voice.ogg", audio_bytes, mimetype or "audio/ogg"),
                },
            )
            if resp.status_code == 200:
                payload = resp.json()
                text = str(payload.get("text") or "").strip()
                return (text, None) if text else (None, "Could not detect speech in the voice note.")
            return None, f"Groq Whisper HTTP {resp.status_code}: {resp.text[:160]}"
    except Exception as exc:
        return None, f"Voice transcription failed: {exc}"


async def handle_whatsapp_voice(
    db: Session,
    phone_number: str,
    audio_bytes: bytes,
    filename: str,
    mimetype: str,
    get_user_settings_fn: Callable[[Session, int], AppSettings],
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
    run_scan_fn: Callable[..., Any],
    delete_cv_fn: Callable[[Session, User, CVProfile], int],
    clear_jobs_fn: Optional[Callable[[Session, User], int]] = None,
    ease_apply_ops: Optional[Dict[str, Callable[..., Any]]] = None,
) -> Dict[str, Any]:
    """
    Handle incoming WhatsApp Voice Note (PTT/audioMessage):
      - Silently ignore unknown/inactive/paused users.
      - Check if AI Agent is active FIRST; if only Fallback Bot is active, return VOICE_UNAVAILABLE_MSG without transcribing.
      - Otherwise transcribe via Groq Whisper (whisper-large-v3-turbo), return ack_text ('Heard: ...'), and execute multi-action planner.
    """
    user = find_active_user_by_whatsapp(db, phone_number)
    if not user or not bool(user.whatsapp_alerts_enabled):
        return {"ok": True, "ignored": True, "ack_text": None, "reply_text": None}

    if not check_rate_limit(user.id):
        return {
            "ok": True,
            "ignored": False,
            "ack_text": None,
            "reply_text": "⏳ Too many messages (max 6/min). Please wait a moment and try again.",
        }

    cfg = get_user_settings_fn(db, user.id)
    admin_cfg, admin_groq_ready = get_primary_admin_groq_config(db, get_user_settings_fn)
    user_llm_on = _is_user_llm_ready(cfg)
    admin_groq_on = bool(admin_groq_ready and admin_cfg)

    # Guard: if AI Agent is NOT active/available, do NOT transcribe
    if not user_llm_on and not admin_groq_on:
        return {"ok": True, "ignored": False, "ack_text": None, "reply_text": VOICE_UNAVAILABLE_MSG}

    # Resolve Groq key for Whisper transcription (User Groq -> Admin Groq -> env GROQ_API_KEY)
    whisper_key = ""
    if _is_user_groq_ready(cfg):
        whisper_key = (cfg.ai_api_key or "").strip()
    elif admin_groq_on and admin_cfg:
        whisper_key = (admin_cfg.ai_api_key or "").strip()
    else:
        whisper_key = (os.getenv("GROQ_API_KEY") or "").strip()

    if not whisper_key:
        return {"ok": True, "ignored": False, "ack_text": None, "reply_text": VOICE_UNAVAILABLE_MSG}

    transcript, err = await transcribe_voice_with_groq(
        audio_bytes=audio_bytes,
        filename=filename,
        mimetype=mimetype,
        groq_api_key=whisper_key,
    )
    if err or not transcript:
        return {
            "ok": True,
            "ignored": False,
            "ack_text": None,
            "reply_text": f"🎤 Could not transcribe your voice note ({err or 'no speech detected'}). Please try again or send a text message.",
        }

    ack_text = "Heard"
    result = await handle_whatsapp_message(
        db=db,
        phone_number=phone_number,
        message_text=transcript,
        get_user_settings_fn=get_user_settings_fn,
        apply_settings_fn=apply_settings_fn,
        get_whatsapp_quota_fn=get_whatsapp_quota_fn,
        run_scan_fn=run_scan_fn,
        delete_cv_fn=delete_cv_fn,
        clear_jobs_fn=clear_jobs_fn,
        ease_apply_ops=ease_apply_ops,
        is_voice_note=True,
        skip_rate_limit=True,
    )
    result["ack_text"] = ack_text
    return result


async def handle_whatsapp_message(
    db: Session,
    phone_number: str,
    message_text: str,
    get_user_settings_fn: Callable[[Session, int], AppSettings],
    apply_settings_fn: Callable[[Session, User, dict], AppSettings],
    get_whatsapp_quota_fn: Callable[[Optional[User]], dict],
    run_scan_fn: Callable[..., Any],
    delete_cv_fn: Callable[[Session, User, CVProfile], int],
    clear_jobs_fn: Optional[Callable[[Session, User], int]] = None,
    ease_apply_ops: Optional[Dict[str, Callable[..., Any]]] = None,
    is_voice_note: bool = False,
    skip_rate_limit: bool = False,
) -> Dict[str, Any]:
    # 1. Total silence for unknown/inactive users OR users whose WhatsApp alerts are paused (OFF)
    user = find_active_user_by_whatsapp(db, phone_number)
    if not user or not bool(user.whatsapp_alerts_enabled):
        return {"ok": True, "ignored": True, "reply_text": None}

    if not skip_rate_limit and not check_rate_limit(user.id):
        return {
            "ok": True,
            "ignored": False,
            "reply_text": "⏳ Too many messages (max 6/min). Please wait a moment and try again.",
        }

    raw_text = (message_text or "").strip()
    if not raw_text:
        return {"ok": True, "ignored": True, "reply_text": None}
    if len(raw_text) > MAX_USER_INPUT_CHARS:
        raw_text = raw_text[:MAX_USER_INPUT_CHARS]

    _USER_MSG_COUNTER[user.id] = _USER_MSG_COUNTER.get(user.id, 0) + 1
    cfg = get_user_settings_fn(db, user.id)
    admin_cfg, admin_groq_ready = get_primary_admin_groq_config(db, get_user_settings_fn)

    # 2. Pending multi-turn flows (API key verification, CV delete confirmation, clear jobs, WA pause, mutation confirm)
    pending = _get_pending(user.id)
    if pending:
        pending_reply = await _handle_pending_state(
            db=db,
            user=user,
            cfg=cfg,
            text=raw_text,
            pending=pending,
            apply_settings_fn=apply_settings_fn,
            delete_cv_fn=delete_cv_fn,
            clear_jobs_fn=clear_jobs_fn,
            ease_apply_ops=ease_apply_ops,
        )
        if pending_reply is not None:
            _append_memory(user.id, "user", raw_text)
            _append_memory(user.id, "assistant", pending_reply)
            return {"ok": True, "ignored": False, "reply_text": pending_reply}

    # 3. Strict security blocks
    blocked_reply = _check_security_blocks(raw_text)
    if blocked_reply:
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", blocked_reply)
        return {"ok": True, "ignored": False, "reply_text": blocked_reply}

    # 3B. Direct deterministic bot commands (/clearjobs, /rematch, full status) — works in both AI & Fallback mode
    low_cmd = raw_text.lower().strip()
    if low_cmd in ("/clearjobs", "clear dashboard", "clear jobs", "clear my jobs", "clear dashboard jobs"):
        j_cnt = db.query(Job).filter(Job.user_id == user.id).count()
        if j_cnt == 0:
            reply = "📭 Your dashboard is already empty (0 jobs)."
        else:
            _set_pending(user.id, {"type": "clear_jobs_confirm", "count": j_cnt})
            reply = _format_confirm_prompt(f"Clear *{j_cnt}* job(s) from your dashboard.")
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", reply)
        return {"ok": True, "ignored": False, "reply_text": reply}

    if low_cmd in ("full status", "/status"):
        reply = _format_scoped_status(db, user, cfg, get_whatsapp_quota_fn, scope="full")
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", reply)
        return {"ok": True, "ignored": False, "reply_text": reply}

    rematch_cmd = re.match(r"^(?:/rematch|rematch(?:\s+cv)?|match\s+(?:my\s+)?cv)(?:\s+(\d{1,3})%?)?$", low_cmd)
    if rematch_cmd:
        cvs_now = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
        if not cvs_now:
            reply = "📄 You don't have any CVs uploaded yet. Send a PDF or DOCX right here to upload one first!"
        else:
            pct_arg = float(rematch_cmd.group(1)) if rematch_cmd.group(1) else None
            reply = _format_rematch_cv_jobs(db, user, cfg, cvs_now[0], min_score=pct_arg)
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", reply)
        return {"ok": True, "ignored": False, "reply_text": reply}

    if low_cmd in ("/inbox", "inbox", "check inbox", "my inbox", "unread inbox", "inbox summary"):
        reply = _format_inbox_summary_wa(db, user)
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", reply)
        return {"ok": True, "ignored": False, "reply_text": reply}

    # 3C. Direct /easeapply commands (works in BOTH AI Agent mode & Fallback Bot mode)
    if low_cmd == "/easeapply" or low_cmd.startswith("/easeapply "):
        ea_arg = raw_text[len("/easeapply"):].strip()
        ea_low = ea_arg.lower()
        if not ea_arg:
            reply = _format_ease_apply_status_wa(db, user)
        elif ea_low in ("on", "enable"):
            reply = await _execute_ease_apply_operation(db, user, "toggle", ease_apply_ops, enabled=True)
        elif ea_low in ("off", "disable"):
            reply = await _execute_ease_apply_operation(db, user, "toggle", ease_apply_ops, enabled=False)
        elif ea_low in ("email on", "email enable"):
            reply = await _execute_ease_apply_operation(db, user, "email_toggle", ease_apply_ops, enabled=True)
        elif ea_low in ("email off", "email disable"):
            reply = await _execute_ease_apply_operation(db, user, "email_toggle", ease_apply_ops, enabled=False)
        elif ea_low in ("mode approval", "mode auto"):
            reply = await _execute_ease_apply_operation(db, user, "set_mode", ease_apply_ops, mode=ea_low.split()[-1])
        elif ea_low.startswith("cap "):
            cap_str = ea_low.split(" ", 1)[1].strip()
            reply = (
                await _execute_ease_apply_operation(db, user, "set_cap", ease_apply_ops, daily_cap=int(cap_str))
                if cap_str.isdigit()
                else "❌ Provide a numeric cap between 1 and 100 (e.g., `/easeapply cap 15`)."
            )
        elif ea_low == "cv":
            reply = await _execute_ease_apply_operation(db, user, "list_cvs", ease_apply_ops)
        elif ea_low.startswith("cv "):
            reply = await _execute_ease_apply_operation(db, user, "select_cv", ease_apply_ops, cv_query=ea_arg[3:].strip())
        elif ea_low == "queue":
            reply = await _execute_ease_apply_operation(db, user, "queue", ease_apply_ops)
        elif ea_low == "logs":
            reply = await _execute_ease_apply_operation(db, user, "logs", ease_apply_ops)
        elif ea_low.startswith("approve "):
            aid = ea_low.split(" ", 1)[1].strip().lstrip("#")
            reply = (
                await _execute_ease_apply_operation(db, user, "approve", ease_apply_ops, app_id=int(aid))
                if aid.isdigit()
                else "❌ Provide a valid application ID (e.g., `/easeapply approve 12`)."
            )
        elif ea_low.startswith("retry "):
            aid = ea_low.split(" ", 1)[1].strip().lstrip("#")
            reply = (
                await _execute_ease_apply_operation(db, user, "retry", ease_apply_ops, app_id=int(aid))
                if aid.isdigit()
                else "❌ Provide a valid application ID (e.g., `/easeapply retry 15`)."
            )
        elif ea_low.startswith("remove ") or ea_low.startswith("delete "):
            aid = ea_low.split(" ", 1)[1].strip().lstrip("#")
            reply = (
                await _execute_ease_apply_operation(db, user, "remove", ease_apply_ops, app_id=int(aid))
                if aid.isdigit()
                else "❌ Provide a valid application ID (e.g., `/easeapply remove 15`)."
            )
        elif ea_low in ("clear failed", "clear expired"):
            reply = await _execute_ease_apply_operation(db, user, "clear_failed", ease_apply_ops)
        elif ea_low in ("clear blocked", "clear block"):
            reply = await _execute_ease_apply_operation(db, user, "clear_blocked", ease_apply_ops)
        elif ea_low in ("clear all", "clear queue", "clear"):
            reply = await _execute_ease_apply_operation(db, user, "clear_all", ease_apply_ops)
        else:
            reply = _format_ease_apply_status_wa(db, user)
        _append_memory(user.id, "user", raw_text)
        _append_memory(user.id, "assistant", reply)
        return {"ok": True, "ignored": False, "reply_text": reply}

    # 4. If user explicitly asks for menu OR is actively navigating the numbered fallback menu
    active_menu = _get_menu_state(user.id)
    is_menu_trigger = raw_text.lower() in ("menu", "hi", "hello", "hey", "options", "help", "start")
    is_numeric_nav = bool(active_menu) and (
        raw_text.isdigit()
        or raw_text.lower() in ("next", "prev", "back", "cancel")
        or active_menu.get("screen") in ("email_add", "email_remove", "email_toggle_slot", "non_it_custom_field", "min_match_input", "pause_wa_confirm", "cv_pick", "ease_apply", "ease_apply_cap", "ease_apply_cv")
    )
    if is_menu_trigger or is_numeric_nav:
        both_off_prefix = ""
        if not _is_user_llm_ready(cfg) and not (admin_groq_ready and admin_cfg):
            both_off_prefix = _consume_once_notice(user.id, "both_off", AI_UNAVAILABLE_BOTH_OFF_NOTICE)
        reply = await _handle_fallback_bot(
            db=db,
            user=user,
            cfg=cfg,
            admin_cfg=admin_cfg if admin_groq_ready else None,
            raw_text=raw_text,
            get_whatsapp_quota_fn=get_whatsapp_quota_fn,
            apply_settings_fn=apply_settings_fn,
            run_scan_fn=run_scan_fn,
            delete_cv_fn=delete_cv_fn,
            prefix_note=both_off_prefix,
            ease_apply_ops=ease_apply_ops,
        )
        return {"ok": True, "ignored": False, "reply_text": reply}

    # 5. Build LLM Context & Prompt for Tier 1 (User LLM) -> Tier 2 (Admin Groq)
    cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).order_by(CVProfile.id.desc()).all()
    latest_cv = cvs[0] if cvs else None
    quota = get_whatsapp_quota_fn(user)
    emails = _parse_emails(cfg.recipient_emails or "")
    total_jobs = db.query(Job).filter(Job.user_id == user.id, Job.is_active == True).count()
    matching_jobs = (
        db.query(Job)
        .filter(
            Job.user_id == user.id,
            Job.is_active == True,
            Job.match_score >= float(cfg.min_match_score or 45.0),
        )
        .count()
    )

    context_obj = {
        "user_name": user.full_name,
        "active_filter_block": cfg.active_filter_block or "it",
        "it_selected_options": _parse_json_list_safe(cfg.it_selected_options, ["it_all_jobs"]),
        "it_city": cfg.it_city or "Overall Pakistan",
        "paid_internships_only": bool(cfg.paid_internships_only),
        "non_it_selected_field": cfg.non_it_selected_field or "Electrical Engineering",
        "non_it_custom_field": cfg.non_it_custom_field or "",
        "non_it_effective_field": cfg.non_it_effective_field or cfg.non_it_selected_field or "Electrical Engineering",
        "non_it_field": cfg.non_it_effective_field or cfg.non_it_selected_field or "Electrical Engineering",
        "non_it_city": cfg.non_it_city or "Overall Pakistan",
        "non_it_role_levels": _parse_json_list_safe(cfg.non_it_role_levels, ["regular", "freshers_internships"]),
        "ai_search_filter_enabled": True if cfg.ai_search_filter_enabled is None else bool(cfg.ai_search_filter_enabled),
        "results_per_source": max(25, int(cfg.results_per_source or 25)),
        "auto_scan_timer": _format_timer_label(cfg),
        "whatsapp_quota": f"{quota['used']}/{quota['limit']}",
        "email_enabled": bool(cfg.email_enabled),
        "recipient_emails": emails,
        "sources": {
            "source_1_jsearch": bool(cfg.enable_jsearch),
            "source_2_search_groq": bool(getattr(cfg, "enable_ai_web_search", False)),
            "source_3_web_llm": bool(getattr(cfg, "enable_llm_web_search", False)),
            "source_4_linkedin": bool(cfg.enable_linkedin_public),
            "source_5_jobspy": bool(getattr(cfg, "enable_jobspy_public", True)),
        },
        "min_match_score": float(cfg.min_match_score or 45.0),
        "cv_count": len(cvs),
        "cv_names": [c.name for c in cvs[:5]],
        "latest_cv_role": latest_cv.target_role if latest_cv else None,
        "latest_cv_skills": (latest_cv.extracted_skills or "")[:180] if latest_cv else None,
        "total_jobs": total_jobs,
        "matching_jobs": matching_jobs,
    }

    memory_msgs = _get_memory(user.id)
    history_text = "\n".join(f"{m['role'].upper()}: {m['content']}" for m in memory_msgs) or "(none)"

    system_instruction = (
        "You are JobHunter AI's concise WhatsApp Assistant & Career Advisor. "
        "Match the user's language naturally (English, Roman Urdu, or Urdu). "
        "Keep reply_advice crisp and direct (2-5 short lines max), with at most 1 practical suggestion tailored to their settings/CV. "
        "LONG-STORY NOISE FILTERING & MULTI-ACTION PLANNER: "
        "Users may send long conversational stories or voice-note transcripts in Urdu, Roman Urdu, Hindi, or English containing filler text plus multiple requests in one message (e.g. 'IT ko freshers kar do, timer 5 ghante set karo, aur abhi scan chala do'). "
        "Ignore filler/storytelling and extract ALL distinct explicit actionable tasks into actions[] in exact sequential order (up to 6 actions). "
        "STRICT INTENT SEPARATION (CRITICAL): "
        "1) READ-ONLY (query/status): Asking a question like 'is my email toggle ON or OFF?' or 'what is my timer?' MUST NEVER mutate/flip any toggle or setting — use status_summary with the exact scope ('email'|'whatsapp'|'sources'|'timer'|'filters'|'cvs'|'jobs'|'full') and answer ONLY what was asked. "
        "2) TEMPORARY FILTER / MATCH (filter/match): Asking 'show jobs 80% or above' or 'match my CV against dashboard jobs at 80%' MUST use list_jobs(min_score=80) or rematch_cv_jobs(min_score=80) — NEVER emit update_filter(min_match_score=80) for a filter/view query! "
        "3) MUTATE / DESTRUCTIVE (mutate/update): Only emit setting changes or clear_dashboard_jobs when the user explicitly commands a change. If the user's intent is ambiguous or unclear, return actions: [] and ask ONE clear clarifying question — NEVER guess or execute a mutation. "
        "Do NOT dump full account status in normal replies unless scope is 'full'. "
        "NEVER claim a setting was changed unless you include the exact action object in actions[]. "
        "When the user asks what options/settings they can change or what you can do, explain the full controllable settings tree clearly in natural conversational language (not raw menu numbers): "
        "1) Job Sources 1-5 (S1 JSearch needs RapidAPI key, S2 Search+Groq needs Groq LLM + Tavily/Serper key, S3 Web+LLM needs Groq LLM, S4 LinkedIn & S5 JobSpy direct toggles); "
        "2) Categories & City (IT block: All IT, Internships/Freshers, Global Remote, Exclude Unpaid toggle; Non-IT block: 35 predefined fields + custom Other, Role levels Regular/Freshers; 12 Pakistani cities + Overall Pakistan; Min Match Score 0-100); "
        "3) Auto-Scan Timer (Off, 5h, 8h, 12h, 1d); "
        "4) Email Alerts (ON/OFF, add/remove/list up to 5 emails); "
        "5) CVs & ATS: Direct PDF/DOCX CV uploads (up to 5 MB) ARE fully supported right inside this WhatsApp chat — users can simply attach and send their PDF or DOCX file directly here without leaving WhatsApp or opening the app! Never claim CV upload is impossible on WhatsApp. Also supports listing CVs, extracting details, ATS-proof checks, and deleting CVs with confirmation; "
        "6) Manual Scan, Top Matched Jobs & Dashboard Status, and Pause WhatsApp Alerts (OFF only). "
        "Exclude locked items (WhatsApp number, turning WhatsApp ON, User LLM edits, Password/2FA/Account delete, Source 6, Telegram, Gmail SMTP) — if asked for any locked item, return actions: [] and state it is only allowed in the Web/Mobile app. "
        "Return ONLY valid JSON."
    )

    prompt = f"""Current User Context:
{json.dumps(context_obj, ensure_ascii=False)}

Recent Conversation:
{history_text}

User Message:
{raw_text}

Allowed action objects for "actions" array (use [] for pure conversation/advice):
1. {{"type": "update_timer", "preset": "off"|"5h"|"8h"|"12h"|"1d"}}
2. {{"type": "update_filter", "active_filter_block": "it"|"non_it" (opt), "city": "<city>" (opt), "it_option": "it_all_jobs"|"it_internships_freshers"|"it_global_remote" (opt), "non_it_field": "<field>" (opt), "non_it_role_levels": ["regular", "freshers_internships"] (opt), "paid_internships_only": true|false (opt), "min_match_score": <0-100> (opt)}}
3. {{"type": "list_fields"}}
4. {{"type": "toggle_source", "source": "source_1"|"source_2"|"source_3"|"source_4"|"source_5", "enabled": true|false}}
5. {{"type": "email_manage", "operation": "add"|"remove"|"list"|"toggle"|"toggle_slot", "email": "<email>" (opt), "slot_index": <1-5> (opt), "enabled": true|false (opt)}}
6. {{"type": "pause_whatsapp_alerts"}}  (ONLY for turning WhatsApp alerts OFF; NEVER turning ON)
7. {{"type": "run_scan"}}
8. {{"type": "cv_list"}}
9. {{"type": "cv_extract", "cv_query": "<name or number or empty>"}}
10. {{"type": "cv_ats_check", "cv_query": "<name or number or empty>"}}
11. {{"type": "cv_delete", "cv_query": "<name or number or empty>"}}
12. {{"type": "status_summary", "scope": "email"|"whatsapp"|"sources"|"timer"|"filters"|"cvs"|"jobs"|"full"}}
13. {{"type": "list_jobs", "limit": 5, "min_score": <optional temporary filter 0-100, does NOT change saved setting>}}
14. {{"type": "rematch_cv_jobs", "cv_query": "<name or number or empty for latest>", "min_score": <optional temporary threshold 0-100, does NOT change saved setting>, "limit": 8}}
15. {{"type": "clear_dashboard_jobs"}}  (destructive — always prompts YES/NO confirmation first)
16. {{"type": "job_recall", "ordinal": <integer 1-30 or null>, "job_query": "<job title or company name if provided, else empty>", "detail_type": "name"|"description"|"full"}}
17. {{"type": "ease_apply_manage", "operation": "status"|"toggle"|"email_toggle"|"set_mode"|"set_cap"|"select_cv"|"list_cvs"|"queue"|"logs"|"approve"|"retry"|"remove"|"clear_failed"|"clear_blocked"|"clear_all", "enabled": true|false (opt), "mode": "approval"|"auto" (opt), "daily_cap": <1-100> (opt), "cv_query": "<number or CV name>" (opt), "app_id": <int> (opt)}}
18. {{"type": "inbox_summary"}}  (read-only — returns unread inbox count & recent messages/alerts without modifying settings)
19. {{"type": "show_menu"}}

Return ONLY valid JSON:
{{
  "actions": [],
  "reply_advice": "<short human reply matching user's language + 1 concise proactive tip>"
}}"""

    # Exact 4-Case LLM Routing Matrix:
    # 1. User LLM ON  + Admin Groq ON  -> User LLM -> Admin Groq -> Fallback bot + ONE AI_LIMITS_PAUSED_NOTICE
    # 2. User LLM ON  + Admin Groq OFF -> User LLM ONLY (no Admin fallback) -> Fallback bot + ONE USER_LLM_LIMIT_NO_FALLBACK_NOTICE
    # 3. User LLM OFF + Admin Groq ON  -> Admin Groq (+ concise personal-LLM-off note) -> on failure, Fallback bot + ONE AI_LIMITS_PAUSED_NOTICE
    # 4. User LLM OFF + Admin Groq OFF -> Fallback bot directly + ONE AI_UNAVAILABLE_BOTH_OFF_NOTICE
    user_llm_on = _is_user_llm_ready(cfg)
    admin_groq_on = bool(admin_groq_ready and admin_cfg)

    if not user_llm_on and not admin_groq_on:
        once_notice = _consume_once_notice(user.id, "both_off", AI_UNAVAILABLE_BOTH_OFF_NOTICE)
        fallback_reply = await _handle_fallback_bot(
            db=db,
            user=user,
            cfg=cfg,
            admin_cfg=None,
            raw_text=raw_text,
            get_whatsapp_quota_fn=get_whatsapp_quota_fn,
            apply_settings_fn=apply_settings_fn,
            run_scan_fn=run_scan_fn,
            delete_cv_fn=delete_cv_fn,
            prefix_note=once_notice,
            fallback_reason_key="both_off",
            ease_apply_ops=ease_apply_ops,
        )
        return {"ok": True, "ignored": False, "reply_text": fallback_reply}

    parsed = None
    used_tier = None

    tiers: List[Tuple[str, str, str, str]] = []
    if user_llm_on:
        tiers.append(("user", (cfg.ai_provider or "groq").strip().lower(), (cfg.ai_api_key or "").strip(), (cfg.ai_model or "auto").strip()))
    if admin_groq_on:
        tiers.append(("admin", "groq", (admin_cfg.ai_api_key or "").strip(), (admin_cfg.ai_model or "auto").strip()))

    for tier_name, prov, key, mod in tiers:
        try:
            raw_llm = await call_llm(
                provider=prov,
                api_key=key,
                model=mod,
                prompt=prompt,
                system_instruction=system_instruction,
                json_mode=True,
            )
            parsed = _parse_llm_json(raw_llm)
            if parsed:
                used_tier = tier_name
                _clear_once_notice(user.id)
                break
        except Exception as exc:
            print(f"[WHATSAPP AGENT WARNING] Tier '{tier_name}' ({prov}) failed: {exc}")

    # Tier 3: Deterministic Nested Fallback Bot when active LLM tier(s) failed or hit limits
    if not parsed:
        if user_llm_on and not admin_groq_on:
            reason_key = "user_limit_no_fallback"
            once_notice = _consume_once_notice(user.id, reason_key, USER_LLM_LIMIT_NO_FALLBACK_NOTICE)
        else:
            reason_key = "ai_limits_paused"
            once_notice = _consume_once_notice(user.id, reason_key, AI_LIMITS_PAUSED_NOTICE)
        fallback_reply = await _handle_fallback_bot(
            db=db,
            user=user,
            cfg=cfg,
            admin_cfg=admin_cfg if admin_groq_on else None,
            raw_text=raw_text,
            get_whatsapp_quota_fn=get_whatsapp_quota_fn,
            apply_settings_fn=apply_settings_fn,
            run_scan_fn=run_scan_fn,
            delete_cv_fn=delete_cv_fn,
            prefix_note=once_notice,
            fallback_reason_key=reason_key,
            ease_apply_ops=ease_apply_ops,
        )
        return {"ok": True, "ignored": False, "reply_text": fallback_reply}

    # Execute validated actions from AI JSON
    actions = parsed.get("actions") if isinstance(parsed.get("actions"), list) else []
    reply_advice = str(parsed.get("reply_advice") or "").strip()
    inline_bracket_key = extract_bracketed_value(raw_text)

    action_results: List[str] = []
    skip_advice = False
    paused_now = False

    is_question_phrasing = bool(_QUESTION_ONLY_RE.search(raw_text))
    MUTATING_ACTION_TYPES = {"update_timer", "update_filter", "toggle_source", "pause_whatsapp_alerts"}

    for act in actions[:6]:
        if not isinstance(act, dict):
            continue
        atype = str(act.get("type") or "").strip().lower()

        # Server-side Confirmation Guard: never silently mutate saved settings on question-phrased messages
        is_mutating_email = atype == "email_manage" and str(act.get("operation") or "list").strip().lower() in ("add", "remove", "toggle", "toggle_slot")
        if is_question_phrasing and (atype in MUTATING_ACTION_TYPES or is_mutating_email):
            desc_map = {
                "update_timer": f"Change auto-scan timer to *{act.get('preset', 'new schedule')}*.",
                "update_filter": "Update your saved job filter settings.",
                "toggle_source": f"Change *{act.get('source', 'job source')}* to *{'ON' if act.get('enabled', True) else 'OFF'}*.",
                "pause_whatsapp_alerts": "Pause WhatsApp Alerts (OFF).",
                "email_manage": f"Update your Email Alerts ({act.get('operation')}).",
            }
            action_results.append(
                f"ℹ️ That looked like a question rather than a change command, so I didn't modify your saved settings.\n"
                f"→ If you want me to proceed ({desc_map.get(atype, 'update setting')}), please reply with a direct command."
            )
            skip_advice = True
            continue

        if atype == "show_menu":
            _set_menu_state(user.id, "root")
            action_results.append(render_root_menu(db, user, cfg, get_whatsapp_quota_fn))
            skip_advice = True

        elif atype == "list_fields":
            sample_fields = ", ".join(NON_IT_TOP_FIELDS[:18])
            action_results.append(
                f"📋 *IT Options:* All IT/CS Jobs, IT Internships & Freshers, Global Remote.\n"
                f"📋 *Non-IT Fields (examples):* {sample_fields}, and more (35 total + custom *Other*).\n"
                f"📍 *Cities:* {', '.join(CITY_OPTIONS)}"
            )

        elif atype == "update_timer":
            preset = str(act.get("preset") or "").strip().lower()
            try:
                cfg = apply_settings_fn(db, user, {"auto_scan_preset": preset})
                action_results.append(f"✅ Auto-scan schedule updated to *{_format_timer_label(cfg)}*.")
            except Exception as exc:
                action_results.append(f"❌ Timer update failed: {_extract_error_reason(exc)}")

        elif atype == "update_filter":
            updates: Dict[str, Any] = {}
            notes: List[str] = []
            block = act.get("active_filter_block")
            if block in ("it", "non_it"):
                updates["active_filter_block"] = block
            elif act.get("non_it_field"):
                updates["active_filter_block"] = "non_it"
            elif act.get("it_option"):
                updates["active_filter_block"] = "it"

            target_block = updates.get("active_filter_block") or (cfg.active_filter_block or "it")
            if act.get("city"):
                matched_city = _match_city(str(act.get("city")))
                updates["it_city" if target_block == "it" else "non_it_city"] = matched_city
            if act.get("it_option") in ("it_all_jobs", "it_internships_freshers", "it_global_remote"):
                updates["active_filter_block"] = "it"
                updates["it_selected_options"] = [act["it_option"]]
            if act.get("non_it_field"):
                sel_field, custom_field, is_predefined = _match_non_it_field(str(act["non_it_field"]))
                updates["active_filter_block"] = "non_it"
                updates["non_it_selected_field"] = sel_field
                updates["non_it_custom_field"] = custom_field
                if not is_predefined:
                    notes.append(
                        f"ℹ️ '{custom_field}' is not in the standard field list, so I set Non-IT Field to *Other* with custom field *{custom_field}*."
                    )
            if isinstance(act.get("non_it_role_levels"), list) and act["non_it_role_levels"]:
                updates["non_it_role_levels"] = [str(x) for x in act["non_it_role_levels"][:2]]
            if act.get("paid_internships_only") is not None:
                updates["paid_internships_only"] = bool(act["paid_internships_only"])
            if act.get("min_match_score") is not None:
                try:
                    updates["min_match_score"] = max(0.0, min(100.0, float(act["min_match_score"])))
                except Exception:
                    pass
            if updates:
                try:
                    cfg = apply_settings_fn(db, user, updates)
                    final_block = "IT / CS" if cfg.active_filter_block == "it" else f"Non-IT ({cfg.non_it_effective_field})"
                    final_city = cfg.it_city if cfg.active_filter_block == "it" else cfg.non_it_city
                    prefix = ("\n".join(notes) + "\n") if notes else ""
                    action_results.append(
                        f"{prefix}✅ Filters saved — Track: *{final_block}*, City: *{final_city}*, Min Match: *{int(cfg.min_match_score)}%*."
                    )
                except Exception as exc:
                    action_results.append(f"❌ Could not update filters: {_extract_error_reason(exc)}")

        elif atype == "toggle_source":
            src = str(act.get("source") or "").strip().lower()
            en = bool(act.get("enabled", True))
            msg, entered_pending = await _toggle_source_with_rules(
                db, user, cfg, src, en, inline_bracket_key, apply_settings_fn
            )
            action_results.append(msg)
            if entered_pending:
                skip_advice = True
            else:
                db.refresh(cfg)

        elif atype == "email_manage":
            op = str(act.get("operation") or "list").strip().lower()
            slots = _get_user_email_slots(cfg, user)
            if op == "list":
                action_results.append(_format_email_slots_list(slots, bool(cfg.email_enabled)))
            elif op == "toggle":
                en = bool(act.get("enabled", True))
                try:
                    cfg = apply_settings_fn(db, user, {"email_enabled": en})
                    action_results.append(f"✅ Master Email Alerts turned *{'ON' if en else 'OFF'}* ({len(slots)}/5 slots).")
                except Exception as exc:
                    action_results.append(f"❌ Email toggle failed: {_extract_error_reason(exc)}")
            elif op == "toggle_slot":
                target_idx = None
                if act.get("slot_index") is not None:
                    try:
                        si = int(act.get("slot_index"))
                        if 1 <= si <= len(slots):
                            target_idx = si - 1
                    except Exception:
                        pass
                if target_idx is None and act.get("email"):
                    q_em = str(act.get("email")).strip().lower()
                    for i, s in enumerate(slots):
                        if s["email"].lower() == q_em:
                            target_idx = i
                            break
                if target_idx is None:
                    action_results.append("❌ Could not find that email slot. Specify slot 1–5 or the exact email address.")
                else:
                    next_en = (
                        bool(act["enabled"])
                        if act.get("enabled") is not None
                        else (not bool(slots[target_idx]["enabled"]))
                    )
                    slots[target_idx]["enabled"] = next_en
                    try:
                        cfg = apply_settings_fn(db, user, {"recipient_email_slots": slots})
                        action_results.append(
                            f"✅ Email Slot {target_idx + 1} (*{slots[target_idx]['email']}*) turned *{'ON' if next_en else 'OFF'}*."
                        )
                    except Exception as exc:
                        action_results.append(f"❌ Could not toggle email slot: {_extract_error_reason(exc)}")
            elif op == "add":
                new_email = str(act.get("email") or "").strip()
                if not EMAIL_RE.match(new_email):
                    action_results.append(f"❌ Invalid email address: '{new_email}'.")
                elif new_email.lower() in [s["email"].lower() for s in slots]:
                    action_results.append(f"ℹ️ {new_email} is already in your email slots ({len(slots)}/5).")
                elif len(slots) >= 5:
                    action_results.append("❌ Maximum 5 email slots allowed. Remove a slot (2–5) first before adding another.")
                else:
                    slots.append({"email": new_email, "enabled": True, "locked": False})
                    try:
                        cfg = apply_settings_fn(
                            db, user, {"recipient_email_slots": slots, "email_enabled": True}
                        )
                        action_results.append(f"✅ Added *{new_email}* to Slot {len(slots)} ({len(slots)}/5 slots, Email Alerts ON).")
                    except Exception as exc:
                        action_results.append(f"❌ Could not add email: {_extract_error_reason(exc)}")
            elif op == "remove":
                target_idx = None
                if act.get("slot_index") is not None:
                    try:
                        si = int(act.get("slot_index"))
                        if 1 <= si <= len(slots):
                            target_idx = si - 1
                    except Exception:
                        pass
                if target_idx is None and act.get("email"):
                    rem_email = str(act.get("email") or "").strip().lower()
                    for i, s in enumerate(slots):
                        if s["email"].lower() == rem_email:
                            target_idx = i
                            break
                if target_idx is None:
                    action_results.append("❌ Email not found in your configured slots.")
                elif target_idx == 0 or slots[target_idx].get("locked"):
                    action_results.append(
                        f"🔒 Slot 1 is locked to your login email (*{user.email}*) and cannot be removed or overwritten. You can toggle Slot 1 OFF instead."
                    )
                else:
                    removed_addr = slots[target_idx]["email"]
                    updated_slots = [s for i, s in enumerate(slots) if i != target_idx]
                    try:
                        cfg = apply_settings_fn(db, user, {"recipient_email_slots": updated_slots})
                        action_results.append(f"✅ Removed *{removed_addr}*. Remaining slots: {len(updated_slots)}/5.")
                    except Exception as exc:
                        action_results.append(f"❌ Could not remove email: {_extract_error_reason(exc)}")

        elif atype == "pause_whatsapp_alerts":
            try:
                apply_settings_fn(db, user, {"whatsapp_alerts_enabled": False})
                _clear_menu_state(user.id)
                _clear_pending(user.id)
                paused_now = True
                action_results = [WA_PAUSED_FINAL_MSG]
                skip_advice = True
                break
            except Exception as exc:
                action_results.append(f"❌ Could not pause WhatsApp alerts: {_extract_error_reason(exc)}")

        elif atype == "run_scan":
            try:
                scan_res = await run_scan_fn(db, user)
                new_cnt = scan_res.get("new_jobs", scan_res.get("saved_jobs", 0)) if isinstance(scan_res, dict) else 0
                found_cnt = scan_res.get("total_found", scan_res.get("fetched_jobs", new_cnt)) if isinstance(scan_res, dict) else 0
                q_after = get_whatsapp_quota_fn(user)
                action_results.append(
                    f"🚀 Scan complete! Found *{found_cnt}* jobs (*{new_cnt}* new/updated). Digests used: {q_after['used']}/{q_after['limit']} today."
                )
            except Exception as exc:
                action_results.append(f"❌ Scan could not run: {_extract_error_reason(exc)}")

        elif atype == "cv_list":
            if not cvs:
                action_results.append("📄 You haven't uploaded any CVs yet. Send a PDF or DOCX (≤5 MB) right here to upload one!")
            else:
                lines = [f"📄 *Your Uploaded CVs ({len(cvs)}):*"]
                for i, c in enumerate(cvs, start=1):
                    lines.append(f"{i}. *{c.name}* ({c.filename}) — {c.target_role}")
                action_results.append("\n".join(lines))

        elif atype == "cv_extract":
            chosen, err_msg = _resolve_cv_selection(cvs, str(act.get("cv_query") or ""))
            if not chosen:
                action_results.append(err_msg)
                skip_advice = True
            else:
                action_results.append(_format_cv_extract(chosen))

        elif atype == "cv_ats_check":
            chosen, err_msg = _resolve_cv_selection(cvs, str(act.get("cv_query") or ""))
            if not chosen:
                action_results.append(err_msg)
                skip_advice = True
            else:
                action_results.append(await _format_ats_reply(chosen, cfg, admin_cfg if admin_groq_ready else None))
                skip_advice = True

        elif atype == "cv_delete":
            if not cvs:
                action_results.append("📄 You have no uploaded CVs to delete.")
                skip_advice = True
            else:
                q_del = str(act.get("cv_query") or "").strip()
                if len(cvs) == 1 and not q_del:
                    target = cvs[0]
                    _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": target.id})
                    action_results.append(f"⚠️ Confirm delete *{target.name}* ({target.filename})? Reply *yes* to delete or *cancel*.")
                    skip_advice = True
                else:
                    chosen, err_msg = _resolve_cv_selection(cvs, q_del)
                    if not chosen:
                        _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": None})
                        action_results.append(f"{err_msg}\n(Reply with the CV number/name, or *cancel*.)")
                        skip_advice = True
                    else:
                        _set_pending(user.id, {"type": "cv_delete", "awaiting_confirm_cv_id": chosen.id})
                        action_results.append(f"⚠️ Confirm delete *{chosen.name}* ({chosen.filename})? Reply *yes* to delete or *cancel*.")
                        skip_advice = True

        elif atype == "status_summary":
            sc_val = str(act.get("scope") or "full").strip().lower()
            action_results.append(_format_scoped_status(db, user, cfg, get_whatsapp_quota_fn, scope=sc_val))
            skip_advice = True

        elif atype == "list_jobs":
            ms_val = None
            if act.get("min_score") is not None:
                try:
                    ms_val = float(act.get("min_score"))
                except Exception:
                    ms_val = None
            action_results.append(_format_top_jobs(db, user, act.get("limit", 5), min_score=ms_val))
            skip_advice = True

        elif atype == "rematch_cv_jobs":
            chosen, err_msg = _resolve_cv_selection(cvs, str(act.get("cv_query") or ""))
            if not chosen:
                action_results.append(err_msg)
            else:
                ms_val = None
                if act.get("min_score") is not None:
                    try:
                        ms_val = float(act.get("min_score"))
                    except Exception:
                        ms_val = None
                action_results.append(
                    _format_rematch_cv_jobs(db, user, cfg, chosen, min_score=ms_val, limit=act.get("limit", 8))
                )
            skip_advice = True

        elif atype == "clear_dashboard_jobs":
            j_cnt = db.query(Job).filter(Job.user_id == user.id).count()
            if j_cnt == 0:
                action_results.append("📭 Your dashboard is already empty (0 jobs).")
            else:
                _set_pending(user.id, {"type": "clear_jobs_confirm", "count": j_cnt})
                action_results.append(_format_confirm_prompt(f"Clear *{j_cnt}* job(s) from your dashboard."))
            skip_advice = True

        elif atype == "ease_apply_manage":
            ea_op = str(act.get("operation") or "status").strip().lower()
            is_ea_mutating = ea_op in (
                "toggle", "email_toggle", "set_mode", "set_cap", "select_cv",
                "approve", "retry", "remove", "clear_failed", "clear_blocked", "clear_all",
            )
            if is_question_phrasing and is_ea_mutating:
                action_results.append(
                    "ℹ️ That looked like a question rather than an Ease Apply change command, so I kept your saved Ease Apply settings unchanged.\n"
                    "→ Reply with a direct command (e.g., `/easeapply on` or `enable ease apply`)."
                )
            else:
                cap_arg = None
                if act.get("daily_cap") is not None:
                    try:
                        cap_arg = int(act.get("daily_cap"))
                    except Exception:
                        cap_arg = None
                aid_arg = None
                if act.get("app_id") is not None:
                    try:
                        aid_arg = int(str(act.get("app_id")).lstrip("#"))
                    except Exception:
                        aid_arg = None
                ea_res = await _execute_ease_apply_operation(
                    db=db,
                    user=user,
                    operation=ea_op,
                    ease_apply_ops=ease_apply_ops,
                    enabled=act.get("enabled"),
                    mode=act.get("mode"),
                    daily_cap=cap_arg,
                    cv_query=str(act.get("cv_query") or ""),
                    app_id=aid_arg,
                )
                action_results.append(ea_res)
            skip_advice = True

        elif atype == "inbox_summary":
            action_results.append(_format_inbox_summary_wa(db, user))
            skip_advice = True

        elif atype == "job_recall":
            ord_val = None
            if act.get("ordinal") is not None:
                try:
                    ord_val = int(act.get("ordinal"))
                except Exception:
                    ord_val = None
            q_str = str(act.get("job_query") or "").strip()
            d_type = str(act.get("detail_type") or "full").strip().lower()
            if d_type not in ("name", "description", "full"):
                d_type = "full"
            action_results.append(_handle_job_recall(db, user, ord_val, q_str, d_type))
            skip_advice = True

    parts = []
    if action_results:
        if len(action_results) >= 2 or is_voice_note:
            hdr = "🎤 *Voice Note Processed*" if is_voice_note else "🤖 *Multi-Action Summary*"
            step_lines = [hdr, WA_DIVIDER]
            for idx_r, res_txt in enumerate(action_results, start=1):
                first_line = res_txt.splitlines()[0] if res_txt else ""
                rest_lines = "\n".join(res_txt.splitlines()[1:])
                status_tag = (
                    "⚠️ Reply *YES* to confirm"
                    if "⚠️" in first_line
                    else ("❌ Failed" if "❌" in first_line else "✅ Done")
                )
                step_lines.append(f"{_wa_ordinal(idx_r)} *Action:* {first_line} → {status_tag}")
                if rest_lines.strip():
                    step_lines.append(rest_lines)
            parts.append("\n".join(step_lines))
        else:
            parts.append(action_results[0])
    if reply_advice and not skip_advice:
        parts.append(reply_advice)

    final_reply = "\n\n".join(p for p in parts if p).strip()
    if not final_reply:
        _set_menu_state(user.id, "root")
        final_reply = render_root_menu(db, user, cfg, get_whatsapp_quota_fn)

    if not paused_now:
        llm_off_notice = ""
        if not user_llm_on and used_tier == "admin":
            llm_off_notice = _consume_personal_llm_off_notice(user.id)
        if llm_off_notice:
            final_reply = f"{final_reply}\n\n{llm_off_notice}"
            _consume_soft_settings_reminder(user.id, just_sent_llm_notice=True)
        else:
            soft_rem = _consume_soft_settings_reminder(user.id, just_sent_llm_notice=False)
            if soft_rem:
                final_reply = f"{final_reply}\n\n{soft_rem}"

    _append_memory(user.id, "user", raw_text)
    _append_memory(user.id, "assistant", final_reply)
    return {"ok": True, "ignored": False, "reply_text": final_reply}
