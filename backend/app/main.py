from typing import List, Optional
from pydantic import BaseModel
import os
import time
import json
import math
import hmac
import secrets
import shutil
import smtplib
from contextvars import ContextVar
from datetime import datetime, timedelta, timezone
from dotenv import load_dotenv

load_dotenv()
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from email.utils import formataddr

from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form, Request, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from sqlalchemy.orm import Session
from sqlalchemy import text
from apscheduler.schedulers.background import BackgroundScheduler

from .database import Base, engine, SessionLocal, get_db
from .models import User, Job, CVProfile, AppSettings, AgentLog, EaseApplySettings, EaseApplyApplication, InboxMessage, SupportChatMessage, AppNotification
from .schemas import (
    UserRegister, AccessRequestIn, UserLogin, UserOut, TokenOut, AdminUserOut,
    AdminOTPVerify, RegisterVerifyOTP, UserOTPVerify,
    ForgotPasswordRequest, ResetPasswordConfirm,
    ChangePasswordIn, Toggle2FAIn, ProfileUpdateIn, DeleteAccountIn,
    JobOut, CVOut, TelegramTest, AITestIn, SettingsOut, SettingsUpdate,
    AdminActivityEvent,
    EaseApplySettingsUpdate, EaseApplySelectCVIn, EaseApplyQueueIn, EaseApplyClearIn, EaseApplyApplicationOut,
    InboxMessageOut, InboxListOut, InboxUnreadCountOut,
    SupportContactIn, BugReportIn, SupportChatSendIn, SupportChatMessageOut, AdminChatThreadOut, AppNotificationOut,
)
from .auth import (
    hash_password, verify_password, create_access_token,
    decode_access_token, get_current_user, require_admin
)
from .cv_parser import extract_text_from_file, analyze_cv_with_ai, get_or_build_structured_profile
from . import agent as _agent_module
from .agent import run_agent_for_user
from .ai_web_search import test_search_api_key
from .notifier import (
    send_telegram_message,
    send_email_alert,
    send_email_alert_async,
    send_whatsapp_text_sync,
    is_brevo_configured,
    normalize_whatsapp_number,
)
from .llm_service import test_llm_connection
from .cover_letter_service import generate_tailored_application
from .ats_checker import run_ats_check
from .ease_apply import (
    BLOCKED_PORTAL_MSG,
    EMAIL_CONSENT_REQUIRED_MSG,
    MAX_EASE_APPLY_RETRIES,
    MULTI_CV_REQUIRED_MSG,
    NO_CV_ERROR_MSG,
    can_retry_application,
    classify_apply_channel,
    compute_job_apply_eligibility,
    execute_ease_apply_application,
    find_duplicate_application,
    get_or_create_ease_apply_settings,
    is_playwright_env_enabled,
    normalize_apply_url,
    serialize_ease_apply_application,
    serialize_ease_apply_overview,
    validate_cv_gate,
)
from .inbox import (
    _serialize_inbox_item,
    get_inbox_counts,
    list_inbox_messages,
    sync_inbox_events_for_user,
)
from .whatsapp_agent import (
    DISABLED_FEATURE_MSG as WA_DISABLED_FEATURE_MSG,
    find_active_user_by_whatsapp,
    get_primary_admin_groq_config,
    handle_whatsapp_message,
    handle_whatsapp_voice,
    record_scan_job_snapshot,
)

TELEGRAM_DISABLED_MESSAGE = "Currently unavailable in Pakistan — Coming Soon (Work in Progress)"
WHATSAPP_DAILY_LIMIT = 4
CURRENT_ONBOARDING_VERSION = 3
ALLOWED_AUTO_SCAN_PRESETS = {
    "off": 0,
    "5h": 18000,   # 300 minutes
    "8h": 28800,   # 480 minutes
    "12h": 43200,  # 720 minutes
    "1d": 86400,   # 1440 minutes
}
SECONDS_TO_AUTO_SCAN_PRESET = {v: k for k, v in ALLOWED_AUTO_SCAN_PRESETS.items()}
_CURRENT_SCAN_USER_ID: ContextVar[Optional[int]] = ContextVar("current_scan_user_id", default=None)
_WHATSAPP_QUOTA_SKIPPED: ContextVar[bool] = ContextVar("whatsapp_quota_skipped", default=False)


def get_whatsapp_quota(user: Optional[User]) -> dict:
    now_utc = datetime.now(timezone.utc)
    today_str = now_utc.strftime("%Y-%m-%d")
    resets_at = (now_utc + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    if not user:
        return {
            "used": 0,
            "limit": WHATSAPP_DAILY_LIMIT,
            "remaining": WHATSAPP_DAILY_LIMIT,
            "resets_at": resets_at,
            "exhausted": False,
        }
    stored_date = (getattr(user, "whatsapp_daily_date", None) or "").strip()
    used = int(getattr(user, "whatsapp_daily_count", 0) or 0) if stored_date == today_str else 0
    used = max(0, min(used, WHATSAPP_DAILY_LIMIT))
    remaining = max(0, WHATSAPP_DAILY_LIMIT - used)
    return {
        "used": used,
        "limit": WHATSAPP_DAILY_LIMIT,
        "remaining": remaining,
        "resets_at": resets_at,
        "exhausted": remaining <= 0,
    }


def _resolve_preset_from_settings(auto_enabled: bool, interval_seconds: Optional[int]) -> tuple[str, bool, int]:
    if not auto_enabled:
        return "off", False, 0
    secs = int(interval_seconds or 0)
    if secs in SECONDS_TO_AUTO_SCAN_PRESET and secs > 0:
        return SECONDS_TO_AUTO_SCAN_PRESET[secs], True, secs
    return "off", False, 0


def _compute_next_scan_at_iso(interval_seconds: int, base_dt: Optional[datetime] = None) -> Optional[str]:
    secs = int(interval_seconds or 0)
    if secs <= 0:
        return None
    start_dt = base_dt or datetime.now(timezone.utc)
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)
    return (start_dt + timedelta(seconds=secs)).isoformat().replace("+00:00", "Z")


def _parse_iso_utc(raw_value: Optional[str]) -> Optional[datetime]:
    raw = (raw_value or "").strip()
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except Exception:
        return None


async def _disabled_telegram_dispatcher(*args, **kwargs):
    return False


_orig_agent_send_whatsapp_digest = _agent_module.send_whatsapp_digest

_WHATSAPP_AVAIL_CACHE = {"ts": 0.0, "data": None}
_WHATSAPP_AVAIL_TTL_SECONDS = 20.0

# Strictly per-user sync revision counter (never broadcast across users)
_USER_SYNC_REVISIONS: dict[int, int] = {}


def bump_user_sync_revision(user_id: int) -> int:
    next_rev = int(_USER_SYNC_REVISIONS.get(user_id, 0)) + 1
    _USER_SYNC_REVISIONS[user_id] = next_rev
    return next_rev


def get_user_sync_revision(user_id: int) -> int:
    return int(_USER_SYNC_REVISIONS.get(user_id, 0))


async def check_whatsapp_availability(force_refresh: bool = False) -> dict:
    """Check WHATSAPP_SERVICE_URL/health with ~3s timeout and ~20s in-memory cache."""
    import httpx

    now_mono = time.monotonic()
    cached = _WHATSAPP_AVAIL_CACHE.get("data")
    if (
        not force_refresh
        and cached is not None
        and (now_mono - float(_WHATSAPP_AVAIL_CACHE.get("ts") or 0.0)) < _WHATSAPP_AVAIL_TTL_SECONDS
    ):
        return dict(cached)

    base_url = (os.getenv("WHATSAPP_SERVICE_URL") or "").strip().rstrip("/")
    if not base_url:
        result = {"available": False, "reason": "service_down"}
    else:
        try:
            async with httpx.AsyncClient(timeout=3.0) as client:
                resp = await client.get(f"{base_url}/health")
            if resp.status_code == 200:
                try:
                    payload = resp.json()
                except Exception:
                    payload = {}
                if isinstance(payload, dict) and payload.get("connected") is True:
                    result = {"available": True}
                else:
                    result = {"available": False, "reason": "disconnected"}
            else:
                result = {"available": False, "reason": "service_down"}
        except Exception:
            result = {"available": False, "reason": "service_down"}

    _WHATSAPP_AVAIL_CACHE["ts"] = now_mono
    _WHATSAPP_AVAIL_CACHE["data"] = dict(result)
    return dict(result)


async def _quota_enforced_whatsapp_digest(phone_number, matched_jobs, recipient_name="User", *args, **kwargs):
    uid = _CURRENT_SCAN_USER_ID.get()
    db_q = SessionLocal()
    try:
        # Gracefully skip WhatsApp delivery when gateway is down or disconnected
        # without throwing errors, consuming quota, or altering saved user preferences.
        avail = await check_whatsapp_availability()
        if not avail.get("available"):
            print(
                f"[WHATSAPP ALERT] Skipping digest delivery: service unavailable (reason={avail.get('reason')})."
            )
            return False

        user_obj = None
        if uid is not None:
            user_obj = db_q.query(User).filter(User.id == uid).first()
        if user_obj is None and phone_number:
            user_obj = db_q.query(User).filter(User.whatsapp_number == str(phone_number)).first()

        if user_obj is not None:
            quota = get_whatsapp_quota(user_obj)
            if quota["exhausted"]:
                _WHATSAPP_QUOTA_SKIPPED.set(True)
                try:
                    db_q.add(
                        AgentLog(
                            user_id=user_obj.id,
                            source_tag="whatsapp",
                            level="WARNING",
                            message="WhatsApp daily limit reached (4/4). Digest skipped; quota resets at 00:00 UTC.",
                        )
                    )
                    db_q.commit()
                except Exception:
                    db_q.rollback()
                return False

            sent = await _orig_agent_send_whatsapp_digest(
                phone_number, matched_jobs, recipient_name=recipient_name, *args, **kwargs
            )
            if sent is not False:
                today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                if (user_obj.whatsapp_daily_date or "") != today_str:
                    user_obj.whatsapp_daily_date = today_str
                    user_obj.whatsapp_daily_count = 1
                else:
                    user_obj.whatsapp_daily_count = min(
                        WHATSAPP_DAILY_LIMIT, int(user_obj.whatsapp_daily_count or 0) + 1
                    )
                db_q.commit()
            return sent
    except Exception as e:
        print(f"[WHATSAPP QUOTA WRAPPER ERROR] {e}")
    finally:
        db_q.close()

    return await _orig_agent_send_whatsapp_digest(
        phone_number, matched_jobs, recipient_name=recipient_name, *args, **kwargs
    )


# Enforce Telegram disable & WhatsApp daily quota across backend dispatchers without altering agent.py/notifier.py
_agent_module.send_telegram_message = _disabled_telegram_dispatcher
_agent_module.send_whatsapp_digest = _quota_enforced_whatsapp_digest


class GenerateApplicationIn(BaseModel):
    cv_id: Optional[int] = None
    custom_note: Optional[str] = ""


class JSearchTestIn(BaseModel):
    jsearch_api_key: str = ""


class GeminiGroundingTestIn(BaseModel):
    api_key: str = ""


class HeartbeatIn(BaseModel):
    active_tab: Optional[str] = None
    status: str = "online"  # "online" or "away"
    auto_scan_status: Optional[str] = None
    elapsed_seconds: Optional[int] = 0


class FeedbackMilestoneIn(BaseModel):
    rating: Optional[str] = None
    comment: Optional[str] = ""
    dismissed: bool = False


FEEDBACK_MILESTONE_SECONDS = 30 * 3600  # 108,000 seconds (30 hours)
ALLOWED_FEEDBACK_RATINGS = ("Very Bad", "Bad", "Good", "Very Good", "Excellent")


def get_feedback_milestone_status(user: Optional[User]) -> dict:
    if not user or (getattr(user, "role", "") or "").lower() == "admin":
        return {
            "eligible": False,
            "cumulative_usage_seconds": 0,
            "milestone_seconds": FEEDBACK_MILESTONE_SECONDS,
            "prompted": False,
            "submitted": False,
        }
    used_secs = int(getattr(user, "cumulative_usage_seconds", 0) or 0)
    prompted = bool(getattr(user, "feedback_30h_prompted", False))
    submitted = bool(getattr(user, "feedback_30h_submitted", False))
    return {
        "eligible": (used_secs >= FEEDBACK_MILESTONE_SECONDS) and (not prompted) and (not submitted),
        "cumulative_usage_seconds": used_secs,
        "milestone_seconds": FEEDBACK_MILESTONE_SECONDS,
        "prompted": prompted,
        "submitted": submitted,
    }


# Create tables & auto-migrate new columns safely
Base.metadata.create_all(bind=engine)
with engine.connect() as conn:
    migrations = [
        "ALTER TABLE users ADD COLUMN two_fa_enabled BOOLEAN DEFAULT 0",
        "ALTER TABLE users ADD COLUMN last_active_at DATETIME",
        "ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN lockout_cycles INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN locked_until DATETIME",
        "ALTER TABLE users ADD COLUMN is_admin_locked BOOLEAN DEFAULT 0",
        "ALTER TABLE users ADD COLUMN whatsapp_number VARCHAR(40)",
        "ALTER TABLE users ADD COLUMN whatsapp_alerts_enabled BOOLEAN DEFAULT 0",
        "ALTER TABLE users ADD COLUMN whatsapp_daily_count INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN whatsapp_daily_date VARCHAR(20)",
        "ALTER TABLE users ADD COLUMN last_scan_at DATETIME",
        "ALTER TABLE users ADD COLUMN profile_updated_at DATETIME",
        "ALTER TABLE users ADD COLUMN cumulative_usage_seconds INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN feedback_30h_prompted BOOLEAN DEFAULT 0",
        "ALTER TABLE users ADD COLUMN feedback_30h_submitted BOOLEAN DEFAULT 0",
        "ALTER TABLE users ADD COLUMN feedback_30h_rating VARCHAR(40)",
        "ALTER TABLE users ADD COLUMN feedback_30h_comment TEXT",
        "ALTER TABLE users ADD COLUMN feedback_30h_submitted_at DATETIME",
        "ALTER TABLE app_settings ADD COLUMN recipient_email_slots TEXT DEFAULT '[]'",
        "ALTER TABLE users ADD COLUMN onboarding_completed BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN onboarding_version INTEGER DEFAULT 0",
        "ALTER TABLE users ADD COLUMN onboarding_completed_at TIMESTAMP",
        "ALTER TABLE users ADD COLUMN wa_last_seen_available BOOLEAN DEFAULT TRUE",
        "ALTER TABLE users ADD COLUMN wa_back_online_notice_pending BOOLEAN DEFAULT FALSE",
        "ALTER TABLE users ADD COLUMN whatsapp_welcome_sent_number VARCHAR(40)",
        "ALTER TABLE app_settings ADD COLUMN scan_interval_seconds INTEGER DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN ai_enabled BOOLEAN DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN ai_provider VARCHAR(50) DEFAULT 'groq'",
        "ALTER TABLE app_settings ADD COLUMN ai_api_key VARCHAR(255) DEFAULT ''",
        "ALTER TABLE app_settings ADD COLUMN ai_model VARCHAR(100) DEFAULT 'auto'",
        "ALTER TABLE app_settings ADD COLUMN enable_ai_web_search BOOLEAN DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN ai_web_search_api_key VARCHAR(255) DEFAULT ''",
        "ALTER TABLE app_settings ADD COLUMN enable_llm_web_search BOOLEAN DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN enable_jobspy_public BOOLEAN DEFAULT TRUE",
        "ALTER TABLE app_settings ADD COLUMN web_search_api_key VARCHAR(255) DEFAULT ''",
        "ALTER TABLE app_settings ADD COLUMN karachi_freshers_interns_only BOOLEAN DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN karachi_it_jobs_only BOOLEAN DEFAULT 0",
        "ALTER TABLE app_settings ADD COLUMN active_filter_block VARCHAR(20) DEFAULT 'it'",
        "ALTER TABLE app_settings ADD COLUMN it_selected_options TEXT DEFAULT '[\"it_all_jobs\"]'",
        "ALTER TABLE app_settings ADD COLUMN it_city VARCHAR(100) DEFAULT 'Overall Pakistan'",
        "ALTER TABLE app_settings ADD COLUMN non_it_selected_field VARCHAR(150) DEFAULT 'Electrical Engineering'",
        "ALTER TABLE app_settings ADD COLUMN non_it_custom_field VARCHAR(150) DEFAULT ''",
        "ALTER TABLE app_settings ADD COLUMN non_it_effective_field VARCHAR(150) DEFAULT 'Electrical Engineering'",
        "ALTER TABLE app_settings ADD COLUMN non_it_city VARCHAR(100) DEFAULT 'Overall Pakistan'",
        "ALTER TABLE app_settings ADD COLUMN non_it_role_levels TEXT DEFAULT '[\"regular\", \"freshers_internships\"]'",
        "ALTER TABLE app_settings ADD COLUMN ai_search_filter_enabled BOOLEAN DEFAULT 1",
        "ALTER TABLE app_settings ADD COLUMN results_per_source INTEGER DEFAULT 25",
        "ALTER TABLE cvs ADD COLUMN experience_level VARCHAR(100) DEFAULT 'Fresher / Entry-Level'",
        "ALTER TABLE cvs ADD COLUMN ai_summary TEXT DEFAULT ''",
        "ALTER TABLE cvs ADD COLUMN ai_search_queries TEXT DEFAULT ''",
        "ALTER TABLE cvs ADD COLUMN structured_analysis TEXT DEFAULT ''",
        "ALTER TABLE jobs ADD COLUMN missing_skills TEXT",
        "ALTER TABLE agent_logs ADD COLUMN run_id VARCHAR(64)",
        "ALTER TABLE agent_logs ADD COLUMN source_tag VARCHAR(120)",
        "ALTER TABLE ease_apply_applications ADD COLUMN retry_count INTEGER DEFAULT 0",
        "ALTER TABLE ease_apply_applications ADD COLUMN auto_removed BOOLEAN DEFAULT FALSE",
    ]
    for stmt in migrations:
        try:
            conn.execute(text(stmt))
            conn.commit()
        except Exception:
            try:
                conn.rollback()
            except Exception:
                pass

# One-time idempotent data migration in its own clean transaction (PostgreSQL + SQLite safe):
# reset auto-scan timer to OFF for all existing users once on deploy.
try:
    with engine.begin() as mig_conn:
        mig_conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS schema_migrations ("
                "id VARCHAR(120) PRIMARY KEY, "
                "applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                ")"
            )
        )
        already_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_auto_scan_default_off"},
        ).fetchone()
        if not already_applied:
            mig_conn.execute(
                text(
                    "UPDATE app_settings "
                    "SET auto_search_enabled = FALSE, "
                    "    scan_interval_seconds = 0, "
                    "    search_interval_hours = 0, "
                    "    next_run_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_auto_scan_default_off"},
            )
            print("[MIGRATION] Reset auto-scan timer to OFF for all existing users.")

        # Backfill any active auto-scan row that still has NULL/empty next_run_at
        orphan_rows = mig_conn.execute(
            text(
                "SELECT id, scan_interval_seconds FROM app_settings "
                "WHERE auto_search_enabled = TRUE AND (next_run_at IS NULL OR TRIM(next_run_at) = '')"
            )
        ).fetchall()
        for row in orphan_rows:
            row_id, row_secs = row[0], int(row[1] or 0)
            if row_secs in (18000, 28800, 43200, 86400):
                backfilled_next = _compute_next_scan_at_iso(row_secs)
                mig_conn.execute(
                    text("UPDATE app_settings SET next_run_at = :nxt WHERE id = :rid"),
                    {"nxt": backfilled_next, "rid": row_id},
                )
            else:
                mig_conn.execute(
                    text(
                        "UPDATE app_settings "
                        "SET auto_search_enabled = FALSE, scan_interval_seconds = 0, "
                        "    search_interval_hours = 0, next_run_at = NULL "
                        "WHERE id = :rid"
                    ),
                    {"rid": row_id},
                )
        if orphan_rows:
            print(f"[MIGRATION] Backfilled next_run_at for {len(orphan_rows)} active auto-scan row(s).")

        # One-time idempotent migration: enable Source 4 (LinkedIn Public) & Source 5 (JobSpy Public) for all existing users
        s45_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_enable_source4_source5_default_on"},
        ).fetchone()
        if not s45_applied:
            mig_conn.execute(
                text(
                    "UPDATE app_settings "
                    "SET enable_linkedin_public = TRUE, "
                    "    enable_jobspy_public = TRUE"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_enable_source4_source5_default_on"},
            )
            print("[MIGRATION] Enabled Source 4 (LinkedIn) & Source 5 (JobSpy) for all existing users.")

        # One-time idempotent migration: re-trigger onboarding wizard once for all existing regular users
        onb_v3_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_v3"},
        ).fetchone()
        if not onb_v3_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL "
                    "WHERE LOWER(COALESCE(role, 'user')) != 'admin'"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_v3"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for all existing regular users (v3).")

        # One-time idempotent migration (v4): reset onboarding flag once for re-testing
        onb_v4_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_v4"},
        ).fetchone()
        if not onb_v4_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL "
                    "WHERE LOWER(COALESCE(role, 'user')) != 'admin'"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_v4"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for all existing regular users (v4).")

        # One-time idempotent migration (v5): reset onboarding flag once for ALL users (including admins)
        onb_v5_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_all_v5"},
        ).fetchone()
        if not onb_v5_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_all_v5"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users including admins (v5).")

        # One-time idempotent migration (v6): reset onboarding flag once for ALL users (including admins)
        onb_v6_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_all_v6"},
        ).fetchone()
        if not onb_v6_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_all_v6"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users including admins (v6).")

        # One-time idempotent cross-platform migration (v7): reset onboarding once for ALL users & admins (web + mobile)
        onb_v7_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_cross_platform_v7"},
        ).fetchone()
        if not onb_v7_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_cross_platform_v7"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users & admins (cross-platform v7).")

        # One-time idempotent migration (v8): reset shared onboarding tour once for ALL users & admins
        onb_v8_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_tour_v8"},
        ).fetchone()
        if not onb_v8_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_tour_v8"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users & admins (tour v8).")

        # One-time idempotent migration (v9): reset shared onboarding setup screen once for ALL users & admins
        onb_v9_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_all_v9"},
        ).fetchone()
        if not onb_v9_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_all_v9"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users & admins (v9).")

        # One-time idempotent migration (v10): re-trigger onboarding with new WhatsApp AI Agent intro & Step 3 setup
        onb_v10_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_reset_onboarding_whatsapp_v10"},
        ).fetchone()
        if not onb_v10_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_reset_onboarding_whatsapp_v10"},
            )
            print("[MIGRATION] Reset onboarding_completed to FALSE for ALL users & admins (WhatsApp onboarding v10).")
        # One-time idempotent migration (v11): enforce onboarding_version = 2 for ALL existing users
        onb_v11_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_onboarding_version_v2"},
        ).fetchone()
        if not onb_v11_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_version = 0, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_onboarding_version_v2"},
            )
            print("[MIGRATION] Reset onboarding_completed=FALSE & onboarding_version=0 for ALL users (v2).")

        # One-time idempotent migration (v12): enforce onboarding_version = 3 for ALL existing + new users (post-onboarding WA popup)
        onb_v12_applied = mig_conn.execute(
            text("SELECT 1 FROM schema_migrations WHERE id = :mid"),
            {"mid": "2026_12_onboarding_version_v3"},
        ).fetchone()
        if not onb_v12_applied:
            mig_conn.execute(
                text(
                    "UPDATE users "
                    "SET onboarding_completed = FALSE, "
                    "    onboarding_version = 0, "
                    "    onboarding_completed_at = NULL"
                )
            )
            mig_conn.execute(
                text("INSERT INTO schema_migrations (id) VALUES (:mid)"),
                {"mid": "2026_12_onboarding_version_v3"},
            )
            print("[MIGRATION] Reset onboarding_completed=FALSE & onboarding_version=0 for ALL users (v3).")
except Exception as _mig_err:
    print(f"[MIGRATION WARNING] auto-scan reset skipped: {_mig_err}")

app = FastAPI(title="JobHunter AI — Multi-User SaaS Backend")

_raw_allowed_origins = (os.getenv("ALLOWED_ORIGINS") or "").strip()
_parsed_allowed_origins = [
    o.strip().rstrip("/") for o in _raw_allowed_origins.split(",") if o.strip()
]
if (os.getenv("ENV") or "development").strip().lower() != "production":
    for _dev_origin in (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8081",
        "http://127.0.0.1:8081",
    ):
        if _dev_origin not in _parsed_allowed_origins:
            _parsed_allowed_origins.append(_dev_origin)
_cors_origins = _parsed_allowed_origins if _parsed_allowed_origins else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Refreshed-Token"],
)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

ADMIN_OTP_STORE = {}
REGISTER_OTP_STORE = {}
USER_2FA_OTP_STORE = {}
FORGOT_PASSWORD_OTP_STORE = {}

ACTIVE_USER_LAST_SEEN = {}
IDLE_TIMEOUT_SECONDS = 10 * 60  # 10 minutes for Web sessions (mobile sessions remain persistent)


def _is_mobile_request(request: Optional[Request]) -> bool:
    if request is None:
        return False
    return (request.headers.get("X-Client-Platform") or "").strip().lower() == "mobile"


@app.middleware("http")
async def sliding_session_middleware(request: Request, call_next):
    auth_header = request.headers.get("Authorization", "")
    client_platform = (request.headers.get("X-Client-Platform") or "").strip().lower()
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = decode_access_token(token)
            user_id = str(payload.get("sub", ""))
            now = datetime.utcnow()
            is_mobile_client = (
                client_platform == "mobile" or payload.get("client") == "mobile"
            )
            if not is_mobile_client:
                last_seen = ACTIVE_USER_LAST_SEEN.get(user_id)
                if last_seen and (now - last_seen).total_seconds() > IDLE_TIMEOUT_SECONDS:
                    ACTIVE_USER_LAST_SEEN.pop(user_id, None)
                    return JSONResponse(
                        status_code=401,
                        content={"detail": "Session expired due to 10 minutes of inactivity. Please sign in again."}
                    )
            ACTIVE_USER_LAST_SEEN[user_id] = now
        except Exception:
            pass
    response = await call_next(request)
    return response


def _parse_json_list(raw_val, default_list):
    if isinstance(raw_val, list):
        return raw_val
    if isinstance(raw_val, str) and raw_val.strip():
        try:
            parsed = json.loads(raw_val)
            if isinstance(parsed, list):
                return parsed
        except Exception:
            pass
    return list(default_list)


def normalize_email_slots(
    raw_slots,
    legacy_csv: Optional[str],
    login_email: Optional[str],
) -> list[dict]:
    """
    Build a normalized list of up to 5 email slots:
      - Slot 1 is ALWAYS locked to the authenticated user's login_email (cannot be overwritten or deleted).
      - Each slot stores {"email": str, "enabled": bool, "locked": bool}.
      - Backward-compatible with legacy comma-separated `recipient_emails`.
    """
    primary = (login_email or "").strip()
    primary_low = primary.lower()

    parsed_in = []
    if isinstance(raw_slots, list) and len(raw_slots) > 0:
        for item in raw_slots:
            if isinstance(item, dict):
                e = str(item.get("email") or "").strip()
                en = True if item.get("enabled") is None else bool(item.get("enabled"))
                parsed_in.append({"email": e, "enabled": en})
            elif hasattr(item, "email"):
                e = str(getattr(item, "email", "") or "").strip()
                en = bool(getattr(item, "enabled", True))
                parsed_in.append({"email": e, "enabled": en})
    elif isinstance(raw_slots, str) and raw_slots.strip() and raw_slots.strip() != "[]":
        try:
            loaded = json.loads(raw_slots)
            if isinstance(loaded, list):
                for item in loaded:
                    if isinstance(item, dict):
                        e = str(item.get("email") or "").strip()
                        en = True if item.get("enabled") is None else bool(item.get("enabled"))
                        parsed_in.append({"email": e, "enabled": en})
        except Exception:
            pass

    if not parsed_in and legacy_csv:
        for part in str(legacy_csv).replace(";", ",").replace("\n", ",").split(","):
            p = part.strip()
            if p:
                parsed_in.append({"email": p, "enabled": True})

    # Determine Slot 1 enabled state (preserve if login email was explicitly toggled in parsed_in)
    slot1_enabled = True
    if primary_low:
        for idx, item in enumerate(parsed_in):
            if item["email"].lower() == primary_low:
                slot1_enabled = bool(item["enabled"])
                break
            if idx == 0 and item.get("email", "") == "":
                slot1_enabled = bool(item["enabled"])

    result = []
    seen = set()
    if primary:
        result.append({"email": primary, "enabled": slot1_enabled, "locked": True})
        seen.add(primary_low)

    for item in parsed_in:
        e = (item.get("email") or "").strip()
        if not e:
            continue
        low = e.lower()
        if low in seen:
            continue
        seen.add(low)
        result.append({"email": e, "enabled": bool(item.get("enabled", True)), "locked": False})
        if len(result) >= 5:
            break

    return result


def active_emails_from_slots(slots: list[dict]) -> str:
    return ", ".join(s["email"] for s in slots if s.get("enabled") and (s.get("email") or "").strip())


def serialize_settings(cfg: AppSettings, user: Optional[User] = None) -> dict:
    active_block = cfg.active_filter_block if cfg.active_filter_block in ("it", "non_it") else "it"
    it_opts = _parse_json_list(cfg.it_selected_options, ["it_all_jobs"])
    if not it_opts:
        it_opts = ["it_all_jobs"]
    non_it_levels = _parse_json_list(cfg.non_it_role_levels, ["regular", "freshers_internships"])
    if not non_it_levels:
        non_it_levels = ["regular", "freshers_internships"]

    wa_quota = get_whatsapp_quota(user)
    preset_key, auto_enabled_clean, interval_secs_clean = _resolve_preset_from_settings(
        bool(cfg.auto_search_enabled), cfg.scan_interval_seconds
    )
    email_slots = normalize_email_slots(
        getattr(cfg, "recipient_email_slots", None),
        cfg.recipient_emails or "",
        getattr(user, "email", None) if user is not None else "",
    )
    active_recipient_csv = active_emails_from_slots(email_slots)

    return {
        "telegram_bot_token": cfg.telegram_bot_token or "",
        "telegram_chat_id": cfg.telegram_chat_id or "",
        "telegram_disabled": True,
        "telegram_status_message": TELEGRAM_DISABLED_MESSAGE,
        "whatsapp_number": (getattr(user, "whatsapp_number", None) or "") if user is not None else "",
        "whatsapp_alerts_enabled": bool(getattr(user, "whatsapp_alerts_enabled", False)) if user is not None else False,
        "whatsapp_daily_used": wa_quota["used"],
        "whatsapp_daily_limit": wa_quota["limit"],
        "whatsapp_daily_remaining": wa_quota["remaining"],
        "whatsapp_quota_resets_at": wa_quota["resets_at"],
        "email_enabled": bool(cfg.email_enabled),
        "smtp_email": cfg.smtp_email or "",
        "smtp_app_password": cfg.smtp_app_password or "",
        "recipient_emails": active_recipient_csv,
        "recipient_email_slots": email_slots,
        "ai_enabled": bool(cfg.ai_enabled),
        "ai_provider": cfg.ai_provider or "groq",
        "ai_api_key": cfg.ai_api_key or "",
        "ai_model": cfg.ai_model or "auto",
        "enable_global_apis": bool(cfg.enable_global_apis),
        "enable_jsearch": bool(cfg.enable_jsearch),
        "enable_ai_web_search": bool(getattr(cfg, "enable_ai_web_search", False)),
        "ai_web_search_api_key": getattr(cfg, "ai_web_search_api_key", None) or "",
        "enable_llm_web_search": bool(getattr(cfg, "enable_llm_web_search", False)),
        "enable_jobspy_public": bool(getattr(cfg, "enable_jobspy_public", False)),
        "web_search_api_key": getattr(cfg, "web_search_api_key", None) or "",
        "jsearch_api_key": cfg.jsearch_api_key or "",
        "jsearch_queries": cfg.jsearch_queries or "",
        "enable_linkedin_public": bool(cfg.enable_linkedin_public),
        "active_filter_block": active_block,
        "it_selected_options": it_opts[:2],
        "it_city": cfg.it_city or "Overall Pakistan",
        "non_it_selected_field": cfg.non_it_selected_field or "Electrical Engineering",
        "non_it_custom_field": cfg.non_it_custom_field or "",
        "non_it_effective_field": cfg.non_it_effective_field or cfg.non_it_selected_field or "Electrical Engineering",
        "non_it_city": cfg.non_it_city or "Overall Pakistan",
        "non_it_role_levels": non_it_levels[:2],
        "ai_search_filter_enabled": True if cfg.ai_search_filter_enabled is None else bool(cfg.ai_search_filter_enabled),
        "results_per_source": max(25, int(cfg.results_per_source or 25)),
        "include_regular_jobs": bool(cfg.include_regular_jobs),
        "include_internships_trainee": bool(cfg.include_internships_trainee),
        "paid_internships_only": bool(cfg.paid_internships_only),
        "karachi_freshers_interns_only": bool(cfg.karachi_freshers_interns_only),
        "karachi_it_jobs_only": bool(cfg.karachi_it_jobs_only),
        "min_match_score": float(cfg.min_match_score if cfg.min_match_score is not None else 45.0),
        "auto_search_enabled": auto_enabled_clean,
        "auto_scan_enabled": auto_enabled_clean,
        "auto_scan_preset": preset_key,
        "search_interval_hours": int(interval_secs_clean // 3600) if interval_secs_clean > 0 else 0,
        "auto_scan_interval_hours": int(interval_secs_clean // 3600) if interval_secs_clean > 0 else 0,
        "scan_interval_seconds": interval_secs_clean,
        "last_run_at": cfg.last_run_at,
        "next_run_at": cfg.next_run_at if auto_enabled_clean else None,
        "next_scan_at": cfg.next_run_at if auto_enabled_clean else None,
    }


def get_user_settings(db: Session, user_id: int) -> AppSettings:
    cfg = db.query(AppSettings).filter(AppSettings.user_id == user_id).first()
    if not cfg:
        cfg = AppSettings(
            user_id=user_id,
            ai_enabled=False,
            ai_provider="groq",
            ai_api_key="",
            ai_model="auto",
            enable_global_apis=False,
            enable_linkedin_public=True,
            enable_jsearch=False,
            enable_ai_web_search=False,
            ai_web_search_api_key="",
            enable_llm_web_search=False,
            enable_jobspy_public=True,
            web_search_api_key="",
            active_filter_block="it",
            it_selected_options=json.dumps(["it_all_jobs"]),
            it_city="Overall Pakistan",
            non_it_selected_field="Electrical Engineering",
            non_it_custom_field="",
            non_it_effective_field="Electrical Engineering",
            non_it_city="Overall Pakistan",
            non_it_role_levels=json.dumps(["regular", "freshers_internships"]),
            ai_search_filter_enabled=True,
            results_per_source=25,
            include_regular_jobs=True,
            include_internships_trainee=True,
            karachi_freshers_interns_only=False,
            karachi_it_jobs_only=False,
            auto_search_enabled=False,
            min_match_score=45.0,
            search_interval_hours=0,
            scan_interval_seconds=0,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


OTP_MAX_ATTEMPTS = 5


def _generate_otp_code() -> str:
    return f"{secrets.randbelow(900000) + 100000:06d}"


def _should_log_otps() -> bool:
    debug_flag = os.getenv("DEBUG_LOG_OTPS", "").strip().lower()
    if debug_flag in ("1", "true", "yes", "on"):
        return True
    if debug_flag in ("0", "false", "no", "off"):
        return False
    env_val = os.getenv("ENV", "development").strip().lower()
    if env_val == "production":
        return False
    return True


def _verify_otp_record(
    store: dict,
    email_clean: str,
    submitted_code: str,
    *,
    missing_detail: str,
    expired_detail: str,
) -> dict:
    record = store.get(email_clean)
    if not record:
        raise HTTPException(status_code=400, detail=missing_detail)
    if datetime.utcnow() > record["expires_at"]:
        store.pop(email_clean, None)
        raise HTTPException(status_code=401, detail=expired_detail)
    if not hmac.compare_digest(submitted_code.strip(), str(record["otp"])):
        attempts = record.get("attempts", 0) + 1
        record["attempts"] = attempts
        if attempts >= OTP_MAX_ATTEMPTS:
            store.pop(email_clean, None)
            raise HTTPException(
                status_code=429,
                detail="Too many failed verification attempts. Please request a new code.",
            )
        remaining = OTP_MAX_ATTEMPTS - attempts
        raise HTTPException(
            status_code=401,
            detail=f"Invalid 6-digit verification code. {remaining} attempt(s) remaining.",
        )
    return record


def ensure_default_admin():
    db = SessionLocal()
    try:
        existing_admin = db.query(User).filter(User.role == "admin").first()
        if existing_admin:
            get_user_settings(db, existing_admin.id)
            return

        admin_email = os.getenv("DEFAULT_ADMIN_EMAIL", "").strip().lower()
        admin_password = os.getenv("DEFAULT_ADMIN_PASSWORD", "").strip()
        if not admin_email or not admin_password:
            print("[AUTH] No admin account exists and DEFAULT_ADMIN_EMAIL / DEFAULT_ADMIN_PASSWORD are not set; skipping seed.")
            return

        existing_user = db.query(User).filter(User.email == admin_email).first()
        if existing_user:
            get_user_settings(db, existing_user.id)
            return

        admin = User(
            full_name="System Administrator",
            email=admin_email,
            hashed_password=hash_password(admin_password),
            role="admin",
            is_active=True,
            two_fa_enabled=False,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        get_user_settings(db, admin.id)
    finally:
        db.close()


ensure_default_admin()


def _build_otp_html(
    otp_code: str,
    purpose_title: str,
    purpose_desc: str,
    expiry_minutes: int = 5,
    accent_color: str = "#4f46e5",
    badge_bg: str = "#eef2ff",
    badge_fg: str = "#3730a3",
) -> str:
    return f"""
    <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
        <h2 style="color: {accent_color};">{purpose_title}</h2>
        <p>{purpose_desc}</p>
        <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 12px 20px; background: {badge_bg}; color: {badge_fg}; display: inline-block; border-radius: 8px; margin: 10px 0;">
            {otp_code}
        </div>
        <p style="color: #64748b; font-size: 12px;">This verification code expires in {expiry_minutes} minutes.</p>
    </div>
    """


def _resolve_system_email_fallback_creds(db: Session) -> tuple[str, str]:
    """Resolve fallback DB Admin SMTP credentials only when Brevo is not configured."""
    if is_brevo_configured():
        return "", ""
    admin_user = db.query(User).filter(User.role == "admin").first()
    cfg = db.query(AppSettings).filter(AppSettings.user_id == admin_user.id).first() if admin_user else None
    if cfg and cfg.smtp_email and cfg.smtp_app_password:
        return cfg.smtp_email.strip(), cfg.smtp_app_password.replace(" ", "").strip()
    return "", ""


def _finalize_otp_delivery(
    sent_via_email: bool,
    recipient_email: str,
    otp_code: str,
    purpose_title: str,
    expiry_minutes: int,
) -> str:
    if _should_log_otps():
        print(
            f"\n[OTP VERIFICATION - {purpose_title}] Email: {recipient_email} | Code: {otp_code} (Expires in {expiry_minutes} mins)\n",
            flush=True,
        )
        return "Email" if sent_via_email else "Server Console (Email delivery unavailable)"
    if not sent_via_email:
        print(
            f"[OTP DELIVERY WARNING] Email delivery failed or unconfigured for {recipient_email} ({purpose_title}). "
            f"Set BREVO_API_KEY & BREVO_SENDER_EMAIL (or DEBUG_LOG_OTPS=true for console fallback).",
            flush=True,
        )
    return "Email" if sent_via_email else "Email (Email provider not configured)"


def send_system_email(
    db: Session,
    recipient_email: str,
    subject: str,
    html_body: str,
    sender_name: str = "JobHunter AI",
) -> tuple[bool, str]:
    """
    Shared transactional system email sender.
    Uses Brevo HTTPS API when configured, otherwise falls back to Admin DB SMTP credentials
    (matching send_system_otp_email behavior). Returns (sent_ok, provider_label).
    """
    brevo_ready = is_brevo_configured()
    smtp_email, smtp_pass = _resolve_system_email_fallback_creds(db)
    provider = "Brevo" if brevo_ready else ("Admin SMTP" if (smtp_email and smtp_pass) else "Unconfigured")

    if not brevo_ready and not (smtp_email and smtp_pass):
        print(
            f"[SYSTEM EMAIL WARNING] Email provider not configured for '{subject}' -> {recipient_email}. "
            f"Set BREVO_API_KEY & BREVO_SENDER_EMAIL or configure Admin SMTP in Settings.",
            flush=True,
        )
        return False, provider

    try:
        sent_ok = send_email_alert(
            smtp_email=smtp_email,
            app_password=smtp_pass,
            recipients_str=recipient_email,
            subject=subject,
            sender_name=sender_name,
            html_body=html_body,
        )
        if not sent_ok:
            print(
                f"[SYSTEM EMAIL ERROR] Delivery returned False via {provider} for '{subject}' -> {recipient_email}.",
                flush=True,
            )
        return bool(sent_ok), provider
    except Exception as mail_err:
        print(
            f"[SYSTEM EMAIL ERROR] Exception via {provider} for '{subject}' -> {recipient_email}: {type(mail_err).__name__}: {mail_err}",
            flush=True,
        )
        return False, provider


def send_system_otp_email(
    db: Session,
    recipient_email: str,
    otp_code: str,
    purpose_title: str,
    purpose_desc: str,
    expiry_minutes: int = 5,
    accent_color: str = "#4f46e5",
    badge_bg: str = "#eef2ff",
    badge_fg: str = "#3730a3",
) -> str:
    brevo_ready = is_brevo_configured()
    smtp_email, smtp_pass = _resolve_system_email_fallback_creds(db)
    sent_via_email = False

    if brevo_ready or (smtp_email and smtp_pass):
        try:
            sent_via_email = send_email_alert(
                smtp_email=smtp_email,
                app_password=smtp_pass,
                recipients_str=recipient_email,
                subject=f"JobHunter OTP — {purpose_title}",
                sender_name="JobHunter OTP",
                html_body=_build_otp_html(
                    otp_code=otp_code,
                    purpose_title=purpose_title,
                    purpose_desc=purpose_desc,
                    expiry_minutes=expiry_minutes,
                    accent_color=accent_color,
                    badge_bg=badge_bg,
                    badge_fg=badge_fg,
                ),
            )
        except Exception as e:
            print(f"[SYSTEM OTP EMAIL ERROR] {e}", flush=True)

    return _finalize_otp_delivery(
        sent_via_email=sent_via_email,
        recipient_email=recipient_email,
        otp_code=otp_code,
        purpose_title=purpose_title,
        expiry_minutes=expiry_minutes,
    )


async def send_system_otp_email_async(
    db: Session,
    recipient_email: str,
    otp_code: str,
    purpose_title: str,
    purpose_desc: str,
    expiry_minutes: int = 5,
    accent_color: str = "#4f46e5",
    badge_bg: str = "#eef2ff",
    badge_fg: str = "#3730a3",
) -> tuple[bool, str]:
    brevo_ready = is_brevo_configured()
    smtp_email, smtp_pass = _resolve_system_email_fallback_creds(db)
    sent_via_email = False

    if brevo_ready or (smtp_email and smtp_pass):
        try:
            sent_via_email = await send_email_alert_async(
                smtp_email=smtp_email,
                app_password=smtp_pass,
                recipients_str=recipient_email,
                subject=f"JobHunter OTP — {purpose_title}",
                sender_name="JobHunter OTP",
                html_body=_build_otp_html(
                    otp_code=otp_code,
                    purpose_title=purpose_title,
                    purpose_desc=purpose_desc,
                    expiry_minutes=expiry_minutes,
                    accent_color=accent_color,
                    badge_bg=badge_bg,
                    badge_fg=badge_fg,
                ),
            )
        except Exception as e:
            print(f"[SYSTEM OTP EMAIL ERROR] {e}", flush=True)

    channel = _finalize_otp_delivery(
        sent_via_email=sent_via_email,
        recipient_email=recipient_email,
        otp_code=otp_code,
        purpose_title=purpose_title,
        expiry_minutes=expiry_minutes,
    )
    return sent_via_email, channel


scheduler = BackgroundScheduler()


def scheduled_background_job():
    import asyncio
    db = SessionLocal()
    try:
        now_utc = datetime.now(timezone.utc)
        active_users = db.query(User).filter(User.is_active == True).all()
        for u in active_users:
            cfg = get_user_settings(db, u.id)
            if not cfg.auto_search_enabled:
                continue
            interval_secs = int(cfg.scan_interval_seconds or 0)
            if interval_secs not in (18000, 28800, 43200, 86400):
                continue
            next_due = _parse_iso_utc(cfg.next_run_at)
            if next_due is not None:
                if now_utc < next_due:
                    continue
            else:
                last_scan = u.last_scan_at
                if last_scan is not None:
                    if last_scan.tzinfo is None:
                        last_scan = last_scan.replace(tzinfo=timezone.utc)
                    if (now_utc - last_scan).total_seconds() < interval_secs:
                        continue
            tok_uid = _CURRENT_SCAN_USER_ID.set(u.id)
            tok_skip = _WHATSAPP_QUOTA_SKIPPED.set(False)
            try:
                asyncio.run(run_agent_for_user(db, u.id))
                done_dt = datetime.now(timezone.utc)
                u.last_scan_at = done_dt
                cfg.last_run_at = done_dt.strftime("%Y-%m-%d %H:%M:%S UTC")
                cfg.next_run_at = _compute_next_scan_at_iso(interval_secs, done_dt)
                if (getattr(u, "role", "") or "").lower() != "admin":
                    u.cumulative_usage_seconds = int(getattr(u, "cumulative_usage_seconds", 0) or 0) + interval_secs
                db.commit()
            finally:
                _CURRENT_SCAN_USER_ID.reset(tok_uid)
                _WHATSAPP_QUOTA_SKIPPED.reset(tok_skip)
    except Exception as e:
        print(f"[SCHEDULER ERROR] {e}")
    finally:
        db.close()


scheduler.add_job(scheduled_background_job, "interval", minutes=30, id="auto_job_discovery", replace_existing=True)
scheduler.start()


@app.get("/health")
def health_check():
    return {"status": "ok", "timestamp": datetime.utcnow().isoformat()}


# ========================
# AUTH & 2FA ENDPOINTS
# ========================

MAX_USERS = 30


@app.get("/auth/registration-status")
def get_registration_status(db: Session = Depends(get_db)):
    registered_count = db.query(User).filter(User.role != "admin").count()
    return {
        "registered_count": registered_count,
        "max_users": MAX_USERS,
        "is_full": registered_count >= MAX_USERS,
        "registration_open": registered_count < MAX_USERS,
    }


@app.post("/auth/access-request")
def submit_access_request(payload: AccessRequestIn, db: Session = Depends(get_db)):
    note_clean = (payload.note or "").strip()
    if not note_clean:
        raise HTTPException(
            status_code=400,
            detail="Please enter a short note explaining why you would like an account.",
        )
    name_clean = (payload.name or "").strip()
    email_clean = (payload.email or "").strip()

    print(
        f"\n[USER CAP REQUEST] Limit {MAX_USERS} reached | name={name_clean or 'N/A'} "
        f"| email={email_clean or 'N/A'} | note={note_clean}\n",
        flush=True,
    )

    email_sent = False
    try:
        admin_user = db.query(User).filter(User.role == "admin").first()
        cfg = (
            db.query(AppSettings).filter(AppSettings.user_id == admin_user.id).first()
            if admin_user
            else None
        )
        smtp_email = ((cfg.smtp_email if cfg else "") or os.getenv("SMTP_EMAIL", "")).strip()
        smtp_pass = (
            ((cfg.smtp_app_password if cfg else "") or os.getenv("SMTP_APP_PASSWORD", ""))
            .replace(" ", "")
            .strip()
        )
        recipient = (
            os.getenv("ADMIN_ALERT_EMAIL", "").strip()
            or os.getenv("BREVO_SENDER_EMAIL", "").strip()
            or (admin_user.email if admin_user else "")
        )

        if recipient and (is_brevo_configured() or (smtp_email and smtp_pass)):
            html_body = f"""
            <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #cbd5e1; border-radius: 10px;">
                <h2 style="color: #4f46e5; margin-top: 0;">JobHunter AI — Access Request (30-User Limit Reached)</h2>
                <p>A visitor submitted an access request because the {MAX_USERS}-user registration limit has been reached.</p>
                <p style="margin: 12px 0;">
                    <strong>Name:</strong> {name_clean or "Not provided"}<br/>
                    <strong>Email:</strong> {email_clean or "Not provided"}<br/>
                    <strong>Note:</strong> {note_clean}
                </p>
            </div>
            """
            email_sent = bool(
                send_email_alert(
                    smtp_email=smtp_email,
                    app_password=smtp_pass,
                    recipients_str=recipient,
                    subject=f"JobHunter AI: Access Request ({MAX_USERS}-User Limit Reached)",
                    sender_name="JobHunter Access Request",
                    html_body=html_body,
                )
            )
            if not email_sent:
                print(
                    f"[USER CAP REQUEST] Email delivery failed for {recipient} (logged to terminal).",
                    flush=True,
                )
        else:
            print(
                "[USER CAP REQUEST] SMTP not configured; email alert skipped (logged to terminal).",
                flush=True,
            )
    except Exception as mail_err:
        print(
            f"[USER CAP REQUEST] Email alert error: {mail_err} (logged to terminal).",
            flush=True,
        )

    return {
        "received": True,
        "email_sent": email_sent,
        "message": "Your access request has been sent to the administrator.",
    }


REGISTER_VERIFY_TOKEN_STORE: dict[str, dict] = {}


@app.post("/auth/register", response_model=TokenOut)
def register_user(payload: UserRegister, request: Request, db: Session = Depends(get_db)):
    if db.query(User).filter(User.role != "admin").count() >= MAX_USERS:
        raise HTTPException(
            status_code=403,
            detail="Unable to create account — the registration limit of 30 users has already been reached.",
        )
    email_clean = payload.email.strip().lower()
    if not payload.full_name.strip():
        raise HTTPException(status_code=400, detail="Full name is required.")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    existing = db.query(User).filter(User.email == email_clean).first()
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists.")

    jti = secrets.token_urlsafe(24)
    verify_token = create_access_token(
        data={"purpose": "verify_register", "email": email_clean, "jti": jti},
        expires_delta=timedelta(minutes=30),
    )
    REGISTER_VERIFY_TOKEN_STORE[jti] = {
        "full_name": payload.full_name.strip(),
        "email": email_clean,
        "hashed_password": hash_password(payload.password),
        "expires_at": datetime.utcnow() + timedelta(minutes=30),
    }

    env_public_base = (os.getenv("PUBLIC_BACKEND_URL") or "").strip().rstrip("/")
    if env_public_base:
        public_base = env_public_base
    else:
        inferred = str(request.base_url).strip().rstrip("/") if request and getattr(request, "base_url", None) else ""
        public_base = inferred or "http://localhost:8000"
        print(
            f"[VERIFY EMAIL WARNING] PUBLIC_BACKEND_URL is not set; using '{public_base}' for verification link. "
            f"Set PUBLIC_BACKEND_URL in .env for live/mobile deployments.",
            flush=True,
        )
    verify_url = f"{public_base}/auth/verify-email?token={verify_token}"

    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
      <h2 style="color: #0f172a; margin-top: 0;">Verify Your JobHunter AI Account</h2>
      <p style="color: #334155; font-size: 15px; line-height: 1.6;">
        Hello <strong>{payload.full_name.strip()}</strong>,<br/>
        Click the button below to verify your email address and activate your JobHunter AI account. This link expires in 30 minutes.
      </p>
      <div style="margin: 26px 0; text-align: center;">
        <a href="{verify_url}" style="display: inline-block; padding: 13px 28px; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 700; border-radius: 10px; font-size: 15px;">
          Verify My Account
        </a>
      </div>
      <p style="color: #64748b; font-size: 12px; word-break: break-all;">
        If the button doesn't work, copy and open this link:<br/>
        <a href="{verify_url}" style="color: #4f46e5;">{verify_url}</a>
      </p>
    </div>
    """

    sent_ok, provider = send_system_email(
        db=db,
        recipient_email=email_clean,
        subject="JobHunter AI — Verify Your Account",
        sender_name="JobHunter AI",
        html_body=html_body,
    )

    if not sent_ok:
        if _should_log_otps():
            print(f"\n[VERIFY EMAIL LINK] {email_clean} -> {verify_url}\n", flush=True)
            return TokenOut(
                requires_2fa=False,
                delivery_channels=f"Server Log Fallback ({provider} failed)",
                message=f"Email delivery via {provider} failed — verification link was logged to the server console (dev fallback).",
            )
        REGISTER_VERIFY_TOKEN_STORE.pop(jti, None)
        raise HTTPException(
            status_code=502,
            detail=f"Could not deliver verification email via {provider}. Please try again shortly or contact support.",
        )

    return TokenOut(
        requires_2fa=False,
        delivery_channels=f"Email ({provider})",
        message=f"Verification link sent to {email_clean}. Click the 'Verify My Account' button in your email to activate your account, then sign in.",
    )


@app.get("/auth/verify-email", response_class=HTMLResponse)
def verify_email_link(token: str, db: Session = Depends(get_db)):
    def _render_html(title: str, body: str, success: bool = True) -> HTMLResponse:
        accent = "#10b981" if success else "#ef4444"
        frontend_url = next((o for o in _parsed_allowed_origins if "localhost" not in o and "127.0.0.1" not in o), "")
        cta_html = (
            f'<div style="margin-top:22px;"><a href="{frontend_url}" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;">Open JobHunter AI</a></div>'
            if (success and frontend_url)
            else ""
        )
        return HTMLResponse(
            content=f"""<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} — JobHunter AI</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#e0f2fe,#ecfdf5);font-family:system-ui,-apple-system,sans-serif;padding:20px;">
  <div style="max-width:460px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:20px;padding:32px;text-align:center;box-shadow:0 12px 32px rgba(15,23,42,0.08);">
    <div style="width:52px;height:52px;margin:0 auto 14px;border-radius:50%;background:{accent}20;color:{accent};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:900;">{'✓' if success else '!'}</div>
    <h2 style="margin:0 0 10px;color:#0f172a;font-size:22px;">{title}</h2>
    <p style="margin:0;color:#475569;font-size:15px;line-height:1.6;">{body}</p>
    {cta_html}
  </div>
</body></html>""",
            status_code=200 if success else 400,
        )

    decoded = decode_access_token(token)
    if not decoded or decoded.get("purpose") != "verify_register":
        return _render_html("Invalid or Expired Link", "This verification link is invalid or has expired. Please register again.", success=False)

    jti = decoded.get("jti") or ""
    record = REGISTER_VERIFY_TOKEN_STORE.pop(jti, None)
    if not record:
        return _render_html("Link Already Used or Expired", "This verification link has already been used or expired. Try signing in or registering again.", success=False)

    if datetime.utcnow() > record["expires_at"]:
        return _render_html("Verification Link Expired", "This verification link expired after 30 minutes. Please register again.", success=False)

    email_clean = record["email"]
    if db.query(User).filter(User.email == email_clean).first():
        return _render_html("Already Verified", "Your account is already verified. You can sign in to JobHunter AI on Web or Mobile.", success=True)

    if db.query(User).filter(User.role != "admin").count() >= MAX_USERS:
        return _render_html("Registration Limit Reached", "Unable to create account — the registration limit of 30 users has already been reached.", success=False)

    new_user = User(
        full_name=record["full_name"],
        email=email_clean,
        hashed_password=record["hashed_password"],
        role="user",
        is_active=True,
        two_fa_enabled=False,
        onboarding_completed=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    get_user_settings(db, new_user.id)

    # Send post-verify welcome / confirmation email using shared Brevo + Admin DB SMTP fallback
    welcome_ok, welcome_prov = send_system_email(
        db=db,
        recipient_email=email_clean,
        subject="JobHunter AI — Account Created",
        sender_name="JobHunter AI",
        html_body=(
            f"<div style='font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;'>"
            f"<h2 style='color:#0f172a;margin-top:0;'>Welcome to JobHunter AI, {new_user.full_name}!</h2>"
            f"<p style='color:#334155;font-size:15px;'>Your account is successfully created.</p>"
            f"<p style='color:#64748b;font-size:13px;'>You can now sign in on the Web or Mobile app to upload your CV, set up WhatsApp AI alerts, and start finding matched jobs.</p>"
            f"</div>"
        ),
    )
    if not welcome_ok:
        print(f"[WELCOME EMAIL WARNING] Confirmation email failed via {welcome_prov} for {email_clean}.", flush=True)

    return _render_html(
        "Account Verified!",
        "Your account is successfully created. You can now close this page and sign in to JobHunter AI on Web or Mobile.",
        success=True,
    )


@app.post("/auth/verify-register-otp", response_model=TokenOut)
def verify_register_otp(
    payload: RegisterVerifyOTP,
    request: Request = None,
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    record = _verify_otp_record(
        REGISTER_OTP_STORE,
        email_clean,
        payload.otp_code,
        missing_detail="No pending registration found. Please fill out the registration form again.",
        expired_detail="Verification code expired. Please register again.",
    )

    REGISTER_OTP_STORE.pop(email_clean, None)

    if db.query(User).filter(User.email == email_clean).first():
        raise HTTPException(status_code=400, detail="This email is already registered.")
    if db.query(User).filter(User.role != "admin").count() >= MAX_USERS:
        raise HTTPException(
            status_code=403,
            detail="Unable to create account — the registration limit of 30 users has already been reached.",
        )

    new_user = User(
        full_name=record["full_name"],
        email=record["email"],
        hashed_password=record["hashed_password"],
        role="user",
        is_active=True,
        two_fa_enabled=False,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    get_user_settings(db, new_user.id)
    ACTIVE_USER_LAST_SEEN[str(new_user.id)] = datetime.utcnow()

    token = create_access_token(
        data={"sub": str(new_user.id), "role": new_user.role},
        persistent_mobile=_is_mobile_request(request),
    )
    return TokenOut(access_token=token, user=new_user, requires_2fa=False)


USER_LOCKOUT_MAX_ATTEMPTS = 5
USER_LOCKOUT_DURATION_MINUTES = 30
USER_LOCKOUT_MAX_CYCLES = 4
ADMIN_LOCKED_MESSAGE = (
    "Your account has been locked due to repeated failed login attempts. "
    "Please contact the administrator to unlock your account."
)


def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _extract_client_ip(request: Optional[Request]) -> str:
    if request is None:
        return "Unknown"
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return str(request.client.host)
    return "Unknown"


def _send_admin_lockout_alert(
    db: Session,
    admin_user: User,
    timestamp_utc: datetime,
    client_ip: str,
) -> bool:
    recipient = os.getenv("ADMIN_ALERT_EMAIL", "").strip() or admin_user.email
    ts_str = timestamp_utc.strftime("%Y-%m-%d %H:%M:%S UTC")

    # Always log the security alert to the server terminal regardless of SMTP config
    print(
        f"\n[ADMIN SECURITY ALERT] 5 consecutive failed login attempts on admin account {admin_user.email} "
        f"at {ts_str} from IP {client_ip}\n",
        flush=True,
    )

    subject = "Security Alert: Failed Admin Login Attempts"
    html_body = f"""
    <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #fecaca; border-radius: 10px;">
        <h2 style="color: #b91c1c; margin-top: 0;">Security Alert: Failed Admin Login Attempts</h2>
        <p>Someone made <strong>5 consecutive failed password attempts</strong> on your JobHunter AI Admin account (<strong>{admin_user.email}</strong>).</p>
        <p style="margin: 12px 0;">
            <strong>Time:</strong> {ts_str}<br/>
            <strong>Client IP:</strong> {client_ip}
        </p>
        <p style="color: #991b1b; font-weight: bold;">Please check this immediately if this was not you.</p>
    </div>
    """

    sent = False
    try:
        cfg = db.query(AppSettings).filter(AppSettings.user_id == admin_user.id).first()
        smtp_email = ((cfg.smtp_email if cfg else "") or os.getenv("SMTP_EMAIL", "")).strip()
        smtp_pass = ((cfg.smtp_app_password if cfg else "") or os.getenv("SMTP_APP_PASSWORD", "")).replace(" ", "").strip()

        if smtp_email and smtp_pass:
            sent = bool(
                send_email_alert(
                    smtp_email=smtp_email,
                    app_password=smtp_pass,
                    recipients_str=recipient,
                    subject=subject,
                    sender_name="JobHunter Security Alert",
                    html_body=html_body,
                )
            )
            if not sent:
                print(
                    f"[ADMIN SECURITY ALERT] Email delivery failed for {recipient}.",
                    flush=True,
                )
        else:
            print(
                f"[ADMIN SECURITY ALERT] SMTP not configured; email alert to {recipient} skipped.",
                flush=True,
            )
    except Exception as mail_err:
        print(
            f"[ADMIN SECURITY ALERT] Email alert error for {recipient}: {mail_err}.",
            flush=True,
        )

    return sent


@app.post("/auth/login", response_model=TokenOut)
async def login_user(payload: UserLogin, request: Request = None, db: Session = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_clean).first()

    # Tiered brute-force lockout applies to regular User accounts only; Admin gets alerts without lockout
    is_regular_user = bool(user and user.role != "admin")
    is_admin_user = bool(user and user.role == "admin")
    now_utc = datetime.now(timezone.utc)

    if is_regular_user:
        if bool(user.is_admin_locked):
            raise HTTPException(status_code=423, detail=ADMIN_LOCKED_MESSAGE)
        locked_until_utc = _as_utc(user.locked_until)
        if locked_until_utc and locked_until_utc > now_utc:
            remaining_secs = (locked_until_utc - now_utc).total_seconds()
            remaining_mins = max(1, math.ceil(remaining_secs / 60.0))
            unit = "minute" if remaining_mins == 1 else "minutes"
            raise HTTPException(
                status_code=429,
                detail=f"Too many failed attempts. Your account is temporarily locked. Try again in {remaining_mins} {unit}.",
            )

    if not user or not verify_password(payload.password, user.hashed_password):
        if is_regular_user:
            attempts = int(user.failed_login_attempts or 0) + 1
            if attempts >= USER_LOCKOUT_MAX_ATTEMPTS:
                cycles = int(user.lockout_cycles or 0) + 1
                user.failed_login_attempts = 0
                user.lockout_cycles = cycles
                if cycles >= USER_LOCKOUT_MAX_CYCLES:
                    user.is_admin_locked = True
                    user.locked_until = None
                    db.commit()
                    raise HTTPException(status_code=423, detail=ADMIN_LOCKED_MESSAGE)
                user.locked_until = now_utc + timedelta(minutes=USER_LOCKOUT_DURATION_MINUTES)
                db.commit()
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many failed attempts. Your account is temporarily locked. Try again in {USER_LOCKOUT_DURATION_MINUTES} minutes.",
                )
            user.failed_login_attempts = attempts
            db.commit()
        elif is_admin_user:
            admin_attempts = int(user.failed_login_attempts or 0) + 1
            if admin_attempts >= USER_LOCKOUT_MAX_ATTEMPTS:
                user.failed_login_attempts = 0
                db.commit()
                client_ip = _extract_client_ip(request)
                _send_admin_lockout_alert(db, user, now_utc, client_ip)
            else:
                user.failed_login_attempts = admin_attempts
                db.commit()
        if not user:
            raise HTTPException(status_code=401, detail="Invalid username/email and password.")
        raise HTTPException(status_code=401, detail="Invalid password.")

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account has been suspended by the administrator.")

    if payload.portal == "user" and user.role == "admin":
        raise HTTPException(
            status_code=403,
            detail="Administrator accounts cannot sign in here. Please use the 'Admin Login' button at the top-right corner."
        )
    if payload.portal == "admin" and user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Access Denied: Administrator privileges are required for this portal."
        )

    if is_regular_user and (
        (user.failed_login_attempts or 0) > 0
        or (user.lockout_cycles or 0) > 0
        or user.locked_until is not None
    ):
        user.failed_login_attempts = 0
        user.lockout_cycles = 0
        user.locked_until = None
        db.commit()
    elif is_admin_user and (
        (user.failed_login_attempts or 0) > 0
        or user.locked_until is not None
    ):
        user.failed_login_attempts = 0
        user.locked_until = None
        db.commit()

    if payload.portal == "admin" and user.role == "admin":
        otp_code = _generate_otp_code()
        ADMIN_OTP_STORE[email_clean] = {
            "otp": otp_code,
            "attempts": 0,
            "expires_at": datetime.utcnow() + timedelta(minutes=2),
            "user_id": user.id,
        }

        channels = []
        cfg = get_user_settings(db, user.id)

        if cfg and cfg.telegram_bot_token and cfg.telegram_chat_id:
            try:
                tg_sent = await send_telegram_message(
                    cfg.telegram_bot_token,
                    cfg.telegram_chat_id,
                    f"🔐 JobHunter AI Admin 2FA Code: {otp_code}\nValid for 2 minutes. Do not share this code."
                )
                if tg_sent:
                    channels.append("Telegram")
            except Exception as tg_err:
                print(f"[ADMIN 2FA TELEGRAM ERROR] {tg_err}", flush=True)

        admin_recipient = (
            (cfg.recipient_emails or "").strip() if cfg else ""
        ) or (
            (cfg.smtp_email or "").strip() if cfg else ""
        ) or (os.getenv("BREVO_SENDER_EMAIL") or "").strip() or user.email

        email_sent, email_channel = await send_system_otp_email_async(
            db=db,
            recipient_email=admin_recipient,
            otp_code=otp_code,
            purpose_title="Admin Portal 2FA Verification Code",
            purpose_desc="Your one-time verification code for the <strong>JobHunter AI Admin Portal</strong> is:",
            expiry_minutes=2,
            accent_color="#b45309",
            badge_bg="#fef3c7",
            badge_fg="#92400e",
        )
        if email_sent:
            channels.append("Email")
        elif not channels:
            channels.append(email_channel)

        delivery_text = " & ".join(channels)
        return TokenOut(
            requires_2fa=True,
            delivery_channels=delivery_text,
            message=f"6-digit verification code sent via {delivery_text}."
        )

    if user.two_fa_enabled:
        otp_code = _generate_otp_code()
        USER_2FA_OTP_STORE[email_clean] = {
            "otp": otp_code,
            "attempts": 0,
            "expires_at": datetime.utcnow() + timedelta(minutes=5),
            "user_id": user.id,
        }
        _, channel = await send_system_otp_email_async(
            db=db,
            recipient_email=email_clean,
            otp_code=otp_code,
            purpose_title="Login Verification Code (2FA)",
            purpose_desc=f"Hello <strong>{user.full_name}</strong>, use this 6-digit security code to sign in to your JobHunter AI workspace:",
        )
        return TokenOut(
            requires_2fa=True,
            delivery_channels=channel,
            message=f"2FA enabled: 6-digit login code sent to {email_clean} via {channel}."
        )

    ACTIVE_USER_LAST_SEEN[str(user.id)] = datetime.utcnow()
    _mark_user_presence(db, user, status="online")
    token = create_access_token(
        data={"sub": str(user.id), "role": user.role},
        persistent_mobile=_is_mobile_request(request),
    )
    return TokenOut(access_token=token, user=user, requires_2fa=False)


@app.post("/auth/verify-admin-otp", response_model=TokenOut)
def verify_admin_otp(
    payload: AdminOTPVerify,
    request: Request = None,
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    record = _verify_otp_record(
        ADMIN_OTP_STORE,
        email_clean,
        payload.otp_code,
        missing_detail="No pending 2FA session found. Please enter email and password again.",
        expired_detail="OTP expired (2-minute limit exceeded). Please sign in again.",
    )

    ADMIN_OTP_STORE.pop(email_clean, None)

    user = db.query(User).filter(User.id == record["user_id"]).first()
    if not user or not user.is_active or user.role != "admin":
        raise HTTPException(status_code=403, detail="Administrator access denied.")

    ACTIVE_USER_LAST_SEEN[str(user.id)] = datetime.utcnow()
    _mark_user_presence(db, user, status="online")
    token = create_access_token(
        data={"sub": str(user.id), "role": user.role},
        persistent_mobile=_is_mobile_request(request),
    )
    return TokenOut(access_token=token, user=user, requires_2fa=False)


@app.post("/auth/verify-user-otp", response_model=TokenOut)
def verify_user_otp(
    payload: UserOTPVerify,
    request: Request = None,
    db: Session = Depends(get_db),
):
    email_clean = payload.email.strip().lower()
    record = _verify_otp_record(
        USER_2FA_OTP_STORE,
        email_clean,
        payload.otp_code,
        missing_detail="No pending 2FA login session found. Please sign in again.",
        expired_detail="Verification code expired. Please sign in again.",
    )

    USER_2FA_OTP_STORE.pop(email_clean, None)

    user = db.query(User).filter(User.id == record["user_id"]).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=403, detail="Account is inactive or suspended.")

    ACTIVE_USER_LAST_SEEN[str(user.id)] = datetime.utcnow()
    _mark_user_presence(db, user, status="online")
    token = create_access_token(
        data={"sub": str(user.id), "role": user.role},
        persistent_mobile=_is_mobile_request(request),
    )
    return TokenOut(access_token=token, user=user, requires_2fa=False)


@app.post("/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_clean).first()
    if not user:
        raise HTTPException(status_code=404, detail="No account found with this email address.")
    if user.role == "admin":
        raise HTTPException(status_code=403, detail="Admin password cannot be reset via public portal.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account is suspended. Contact administrator.")

    otp_code = _generate_otp_code()
    FORGOT_PASSWORD_OTP_STORE[email_clean] = {
        "otp": otp_code,
        "attempts": 0,
        "expires_at": datetime.utcnow() + timedelta(minutes=5),
        "user_id": user.id,
    }

    channel = send_system_otp_email(
        db=db,
        recipient_email=email_clean,
        otp_code=otp_code,
        purpose_title="Password Reset Verification Code",
        purpose_desc=f"Hello <strong>{user.full_name}</strong>, use this 6-digit OTP to reset your JobHunter AI account password:"
    )

    return {
        "sent": True,
        "message": f"6-digit password reset code sent to {email_clean} via {channel}."
    }


@app.post("/auth/reset-password")
def reset_password(payload: ResetPasswordConfirm, db: Session = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    record = _verify_otp_record(
        FORGOT_PASSWORD_OTP_STORE,
        email_clean,
        payload.otp_code,
        missing_detail="No pending password reset found. Request a new code.",
        expired_detail="Verification code expired. Please request a new code.",
    )
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    user = db.query(User).filter(User.id == record["user_id"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    FORGOT_PASSWORD_OTP_STORE.pop(email_clean, None)
    user.hashed_password = hash_password(payload.new_password)
    db.commit()

    return {"message": "Password reset successful! You can now sign in with your new password."}


@app.get("/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if bool(current_user.onboarding_completed) and int(getattr(current_user, "onboarding_version", 0) or 0) < CURRENT_ONBOARDING_VERSION:
        current_user.onboarding_completed = False
        db.commit()
        db.refresh(current_user)
    return current_user


@app.post("/auth/complete-onboarding")
def complete_onboarding(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.onboarding_completed = True
    current_user.onboarding_version = CURRENT_ONBOARDING_VERSION
    current_user.onboarding_completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(current_user)
    return {
        "status": "ok",
        "onboarding_completed": True,
        "onboarding_version": CURRENT_ONBOARDING_VERSION,
    }


@app.post("/auth/change-password")
def change_user_password(
    payload: ChangePasswordIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")
    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}


@app.post("/auth/toggle-2fa", response_model=UserOut)
def toggle_user_2fa(
    payload: Toggle2FAIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    current_user.two_fa_enabled = payload.enabled
    db.commit()
    db.refresh(current_user)
    return current_user


@app.patch("/auth/profile", response_model=UserOut)
def update_user_profile(
    payload: ProfileUpdateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cleaned_name = (payload.full_name or "").strip()
    if len(cleaned_name) < 2 or len(cleaned_name) > 120:
        raise HTTPException(
            status_code=400,
            detail="Display name must be between 2 and 120 characters.",
        )
    current_user.full_name = cleaned_name
    current_user.profile_updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(current_user)
    try:
        bump_user_sync_revision(current_user.id)
    except Exception:
        pass
    return current_user


@app.get("/auth/export-data")
def export_user_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cfg = db.query(AppSettings).filter(AppSettings.user_id == current_user.id).first()
    cvs = (
        db.query(CVProfile)
        .filter(CVProfile.user_id == current_user.id)
        .order_by(CVProfile.created_at.desc())
        .all()
    )
    jobs = (
        db.query(Job)
        .filter(Job.user_id == current_user.id)
        .order_by(Job.discovered_at.desc())
        .limit(500)
        .all()
    )
    ea_cfg = (
        db.query(EaseApplySettings)
        .filter(EaseApplySettings.user_id == current_user.id)
        .first()
    )
    ea_apps = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.user_id == current_user.id)
        .order_by(EaseApplyApplication.created_at.desc())
        .limit(200)
        .all()
    )
    inbox_rows = (
        db.query(InboxMessage)
        .filter(InboxMessage.user_id == current_user.id, InboxMessage.is_deleted == False)
        .order_by(InboxMessage.created_at.desc())
        .limit(200)
        .all()
    )

    def _iso(dt):
        return dt.isoformat() if dt else None

    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "account": {
            "id": current_user.id,
            "full_name": current_user.full_name,
            "email": current_user.email,
            "role": current_user.role,
            "two_fa_enabled": bool(current_user.two_fa_enabled),
            "created_at": _iso(current_user.created_at),
            "last_active_at": _iso(current_user.last_active_at),
            "last_scan_at": _iso(current_user.last_scan_at),
        },
        "preferences": {
            "active_filter_block": getattr(cfg, "active_filter_block", "it") if cfg else "it",
            "it_city": getattr(cfg, "it_city", "Karachi") if cfg else "Karachi",
            "non_it_city": getattr(cfg, "non_it_city", "Karachi") if cfg else "Karachi",
            "min_match_score": getattr(cfg, "min_match_score", 0) if cfg else 0,
            "auto_search_enabled": bool(getattr(cfg, "auto_search_enabled", False)) if cfg else False,
            "scan_interval_seconds": getattr(cfg, "scan_interval_seconds", 0) if cfg else 0,
            "email_enabled": bool(getattr(cfg, "email_enabled", False)) if cfg else False,
            "telegram_enabled": bool(getattr(cfg, "telegram_enabled", False)) if cfg else False,
            "whatsapp_alerts_enabled": bool(current_user.whatsapp_alerts_enabled),
        },
        "cvs": [
            {
                "id": cv.id,
                "name": cv.name,
                "filename": cv.filename,
                "target_role": cv.target_role,
                "is_active": bool(cv.is_active),
                "skills": cv.skills or "",
                "created_at": _iso(cv.created_at),
            }
            for cv in cvs
        ],
        "jobs": [
            {
                "id": j.id,
                "title": j.title,
                "company": j.company,
                "location": j.location,
                "work_mode": j.work_mode,
                "job_type": j.job_type,
                "match_score": j.match_score,
                "status": j.status,
                "source": j.source,
                "url": j.url,
                "posted_at": j.posted_at,
                "discovered_at": _iso(j.discovered_at),
            }
            for j in jobs
        ],
        "ease_apply": {
            "settings": {
                "enabled": bool(ea_cfg.enabled) if ea_cfg else False,
                "use_user_email_enabled": bool(ea_cfg.use_user_email_enabled) if ea_cfg else False,
                "selected_cv_id": ea_cfg.selected_cv_id if ea_cfg else None,
                "mode": ea_cfg.mode if ea_cfg else "approval",
                "daily_cap": ea_cfg.daily_cap if ea_cfg else 10,
            },
            "applications": [
                {
                    "id": a.id,
                    "company": a.company,
                    "title": a.title,
                    "channel": a.channel,
                    "status": a.status,
                    "retry_count": a.retry_count,
                    "created_at": _iso(a.created_at),
                    "sent_at": _iso(a.sent_at),
                }
                for a in ea_apps
            ],
        },
        "inbox": [
            {
                "id": m.id,
                "category": m.category,
                "sender_name": m.sender_name,
                "company": m.company,
                "role_title": m.role_title,
                "subject": m.subject,
                "status_badge": m.status_badge,
                "is_read": bool(m.is_read),
                "created_at": _iso(m.created_at),
            }
            for m in inbox_rows
        ],
    }


@app.delete("/auth/account")
def delete_own_account(
    payload: DeleteAccountIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == "admin":
        raise HTTPException(
            status_code=400,
            detail="System Administrator accounts cannot be self-deleted.",
        )
    if (payload.confirmation or "").strip().upper() != "DELETE":
        raise HTTPException(
            status_code=400,
            detail="Please type DELETE to confirm permanent account deletion.",
        )
    if not verify_password(payload.password or "", current_user.hashed_password):
        raise HTTPException(
            status_code=400,
            detail="Incorrect password. Account deletion canceled.",
        )

    uid = current_user.id
    db.query(InboxMessage).filter(InboxMessage.user_id == uid).delete()
    db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == uid).delete()
    db.query(EaseApplySettings).filter(EaseApplySettings.user_id == uid).delete()
    db.query(Job).filter(Job.user_id == uid).delete()
    db.query(CVProfile).filter(CVProfile.user_id == uid).delete()
    db.query(AppSettings).filter(AppSettings.user_id == uid).delete()
    db.query(AgentLog).filter(AgentLog.user_id == uid).delete()
    db.delete(current_user)
    db.commit()
    return {"deleted": True, "message": "Your account and all associated data have been permanently deleted."}


# ========================
# ADMIN PORTAL ENDPOINTS
# ========================

@app.get("/admin/stats")
def admin_stats(admin_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    total_users = db.query(User).filter(User.role != "admin").count()
    active_users = db.query(User).filter(User.role != "admin", User.is_active == True).count()
    suspended_users = db.query(User).filter(User.role != "admin", User.is_active == False).count()
    total_cvs = db.query(CVProfile).count()
    total_jobs = db.query(Job).count()
    return {
        "total_users": total_users,
        "active_users": active_users,
        "suspended_users": suspended_users,
        "total_cvs": total_cvs,
        "total_jobs_tracked": total_jobs,
    }


# Real in-flight scan tracker & near-live presence state (zero fake presence)
ACTIVE_SCAN_USER_IDS: set[int] = set()
USER_PRESENCE_STATE: dict[int, dict] = {}
ONLINE_WINDOW_SECONDS = 75


def _mark_user_presence(
    db: Session,
    user_obj: Optional[User],
    status: str = "online",
    active_tab: Optional[str] = None,
    auto_scan_status: Optional[str] = None,
) -> datetime:
    now_utc = datetime.now(timezone.utc)
    if not user_obj:
        return now_utc
    st_clean = "away" if str(status or "").strip().lower() in ("away", "offline") else "online"
    prev = USER_PRESENCE_STATE.get(user_obj.id) or {}
    USER_PRESENCE_STATE[user_obj.id] = {
        "last_seen_at": now_utc,
        "status": st_clean,
        "active_tab": active_tab if active_tab is not None else prev.get("active_tab"),
        "auto_scan_status": auto_scan_status if auto_scan_status is not None else prev.get("auto_scan_status"),
    }
    ACTIVE_USER_LAST_SEEN[str(user_obj.id)] = datetime.utcnow()
    if st_clean == "online":
        try:
            user_obj.last_active_at = now_utc
            db.commit()
        except Exception:
            db.rollback()
    return now_utc


@app.post("/auth/heartbeat")
@app.post("/api/auth/heartbeat")
@app.post("/users/heartbeat")
def user_presence_heartbeat(
    payload: Optional[HeartbeatIn] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    body = payload or HeartbeatIn()
    now_utc = _mark_user_presence(
        db=db,
        user_obj=current_user,
        status=body.status,
        active_tab=body.active_tab,
        auto_scan_status=body.auto_scan_status,
    )
    elapsed = max(0, min(int(body.elapsed_seconds or 0), 3600))
    if elapsed > 0 and (getattr(current_user, "role", "") or "").lower() != "admin":
        current_user.cumulative_usage_seconds = int(getattr(current_user, "cumulative_usage_seconds", 0) or 0) + elapsed
        try:
            db.commit()
            db.refresh(current_user)
        except Exception:
            db.rollback()
    return {
        "ok": True,
        "user_id": current_user.id,
        "status": USER_PRESENCE_STATE.get(current_user.id, {}).get("status", "online"),
        "last_seen_at": now_utc.isoformat(),
        "feedback_milestone": get_feedback_milestone_status(current_user),
    }


@app.get("/api/feedback/milestone")
@app.get("/feedback/milestone")
def read_feedback_milestone(current_user: User = Depends(get_current_user)):
    return get_feedback_milestone_status(current_user)


@app.post("/api/feedback/milestone")
@app.post("/feedback/milestone")
def submit_feedback_milestone(
    payload: FeedbackMilestoneIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if (getattr(current_user, "role", "") or "").lower() == "admin":
        return {"ok": True, "excluded": True, "message": "Admin accounts are excluded from user feedback milestones."}

    if payload.dismissed:
        current_user.feedback_30h_prompted = True
        db.commit()
        return {"ok": True, "dismissed": True}

    rating_clean = (payload.rating or "").strip()
    if rating_clean not in ALLOWED_FEEDBACK_RATINGS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid rating. Choose one of: {', '.join(ALLOWED_FEEDBACK_RATINGS)}.",
        )

    comment_clean = (payload.comment or "").strip()[:2000]
    now_utc = datetime.now(timezone.utc)
    current_user.feedback_30h_prompted = True
    current_user.feedback_30h_submitted = True
    current_user.feedback_30h_rating = rating_clean
    current_user.feedback_30h_comment = comment_clean
    current_user.feedback_30h_submitted_at = now_utc
    db.commit()

    # Deliver feedback email via Brevo (preferred) or legacy SMTP fallback
    recipient = (
        (os.getenv("FEEDBACK_RECIPIENT_EMAIL") or "").strip()
        or (os.getenv("BREVO_SENDER_EMAIL") or "").strip()
    )
    smtp_email = (os.getenv("SMTP_EMAIL") or "").strip()
    smtp_pass = (os.getenv("SMTP_APP_PASSWORD") or "").strip()

    if not recipient or (not is_brevo_configured() and (not smtp_email or not smtp_pass)):
        admin_user = db.query(User).filter(User.role == "admin").first()
        if admin_user:
            admin_cfg = db.query(AppSettings).filter(AppSettings.user_id == admin_user.id).first()
            if admin_cfg:
                if not smtp_email:
                    smtp_email = (admin_cfg.smtp_email or "").strip()
                if not smtp_pass:
                    smtp_pass = (admin_cfg.smtp_app_password or "").strip()
                if not recipient:
                    recipient = (admin_cfg.smtp_email or admin_user.email or "").strip()

    email_sent = False
    if recipient and (is_brevo_configured() or (smtp_email and smtp_pass)):
        hours_used = round(int(current_user.cumulative_usage_seconds or 0) / 3600.0, 1)
        html_body = f"""
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #4f46e5; margin-top: 0;">JobHunter AI — 30-Hour User Feedback</h2>
          <p><strong>User:</strong> {current_user.full_name} ({current_user.email})</p>
          <p><strong>Cumulative Usage:</strong> {hours_used} hours</p>
          <p><strong>Rating:</strong> <span style="font-weight: 700; color: #0f172a;">{rating_clean}</span></p>
          <p><strong>Feedback:</strong></p>
          <div style="background: #f8fafc; padding: 12px; border-radius: 8px; border: 1px solid #cbd5e1; white-space: pre-wrap;">
            {comment_clean or "(No written feedback provided)"}
          </div>
        </div>
        """
        try:
            email_sent = bool(
                send_email_alert(
                    smtp_email=smtp_email,
                    app_password=smtp_pass,
                    recipients_str=recipient,
                    subject=f"JobHunter AI 30-Hour Feedback ({rating_clean}) — {current_user.full_name}",
                    html_body=html_body,
                )
            )
        except Exception as e:
            print(f"[FEEDBACK EMAIL ERROR] {e}")

    return {
        "ok": True,
        "submitted": True,
        "rating": rating_clean,
        "email_sent": email_sent,
    }


def _touch_user_activity(db: Session, user_obj: Optional[User]) -> None:
    _mark_user_presence(db, user_obj, status="online")


def _format_dt_iso(dt: Optional[datetime]) -> Optional[str]:
    if not dt:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


@app.get("/admin/users", response_model=List[AdminUserOut])
def admin_list_users(admin_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    users = db.query(User).order_by(User.id.asc()).all()
    now_utc = datetime.now(timezone.utc)
    cutoff_24h = now_utc - timedelta(hours=24)
    result = []

    for u in users:
        user_cvs = db.query(CVProfile).filter(CVProfile.user_id == u.id).order_by(CVProfile.id.desc()).all()
        cv_cnt = len(user_cvs)
        job_cnt = db.query(Job).filter(Job.user_id == u.id).count()
        cfg = db.query(AppSettings).filter(AppSettings.user_id == u.id).first()

        # Real scan counts derived from AgentLog scan start/completion rows
        scan_logs = (
            db.query(AgentLog)
            .filter(AgentLog.user_id == u.id, AgentLog.source_tag == "scan")
            .order_by(AgentLog.id.desc())
            .limit(120)
            .all()
        )
        seen_runs = set()
        recent_runs = set()
        scan_events: List[tuple[datetime, AdminActivityEvent]] = []
        for lg in scan_logs:
            run_key = lg.run_id or f"log_{lg.id}"
            msg_low = (lg.message or "").lower()
            if "scan completed" in msg_low or "scan started" in msg_low:
                is_new_run = run_key not in seen_runs
                seen_runs.add(run_key)
                dt_val = lg.created_at
                if dt_val and dt_val.tzinfo is None:
                    dt_val = dt_val.replace(tzinfo=timezone.utc)
                if dt_val and dt_val >= cutoff_24h:
                    recent_runs.add(run_key)
                if is_new_run and len(scan_events) < 6:
                    sort_dt = dt_val or datetime(1970, 1, 1, tzinfo=timezone.utc)
                    short_msg = (lg.message or "Job scan executed")[:120]
                    scan_events.append((
                        sort_dt,
                        AdminActivityEvent(
                            type="scan",
                            label=short_msg,
                            timestamp=_format_dt_iso(dt_val),
                        ),
                    ))

        # Compute real near-live status (Working / Off / Active within 75s / Inactive)
        presence = USER_PRESENCE_STATE.get(u.id) or {}
        pres_dt = presence.get("last_seen_at")
        db_seen_dt = u.last_active_at
        if db_seen_dt and db_seen_dt.tzinfo is None:
            db_seen_dt = db_seen_dt.replace(tzinfo=timezone.utc)

        candidates_seen = [d for d in (pres_dt, db_seen_dt) if d is not None]
        last_seen_dt = max(candidates_seen) if candidates_seen else None
        if not last_seen_dt and scan_events:
            last_seen_dt = scan_events[0][0] if scan_events[0][0].year > 1970 else None

        is_marked_away = presence.get("status") == "away" and (
            db_seen_dt is None or (pres_dt is not None and pres_dt >= db_seen_dt)
        )
        is_recently_online = (
            not is_marked_away
            and last_seen_dt is not None
            and (now_utc - last_seen_dt) <= timedelta(seconds=ONLINE_WINDOW_SECONDS)
        )

        if u.id in ACTIVE_SCAN_USER_IDS:
            live_status = "Working"
        elif not u.is_active:
            live_status = "Off"
        elif is_recently_online:
            live_status = "Active"
        else:
            live_status = "Inactive"

        # Assemble chronological activity history from real persisted records
        timed_events: List[tuple[datetime, AdminActivityEvent]] = list(scan_events)
        if u.last_active_at:
            dt_la = u.last_active_at.replace(tzinfo=timezone.utc) if u.last_active_at.tzinfo is None else u.last_active_at
            timed_events.append((
                dt_la,
                AdminActivityEvent(
                    type="session",
                    label="Last active session / workspace action",
                    timestamp=_format_dt_iso(dt_la),
                ),
            ))
        for cv in user_cvs[:3]:
            if cv.created_at:
                dt_cv = cv.created_at.replace(tzinfo=timezone.utc) if cv.created_at.tzinfo is None else cv.created_at
                timed_events.append((
                    dt_cv,
                    AdminActivityEvent(
                        type="cv",
                        label=f"Uploaded CV: {cv.name} ({cv.target_role or 'General'})",
                        timestamp=_format_dt_iso(dt_cv),
                    ),
                ))
        if u.created_at:
            dt_cr = u.created_at.replace(tzinfo=timezone.utc) if u.created_at.tzinfo is None else u.created_at
            timed_events.append((
                dt_cr,
                AdminActivityEvent(
                    type="registration",
                    label="Account registered",
                    timestamp=_format_dt_iso(dt_cr),
                ),
            ))
        timed_events.sort(key=lambda pair: pair[0], reverse=True)
        history_list = [ev for _, ev in timed_events[:10]]

        locked_until_utc = _as_utc(u.locked_until)
        is_admin_locked_flag = bool(getattr(u, "is_admin_locked", False))
        is_temp_locked_flag = bool(
            locked_until_utc and locked_until_utc > now_utc and not is_admin_locked_flag
        )

        result.append(
            AdminUserOut(
                id=u.id,
                full_name=u.full_name,
                email=u.email,
                role=u.role,
                is_active=u.is_active,
                cv_count=cv_cnt,
                job_count=job_cnt,
                created_at=u.created_at,
                last_active_at=last_seen_dt,
                total_scans=len(seen_runs),
                recent_scans_24h=len(recent_runs),
                live_status=live_status,
                active_tab=presence.get("active_tab") if live_status in ("Active", "Working") else None,
                auto_scan_enabled=bool(cfg.auto_search_enabled) if cfg else False,
                scan_interval_seconds=int(cfg.scan_interval_seconds or 0) if cfg else 0,
                last_run_at=cfg.last_run_at if cfg else None,
                failed_login_attempts=int(getattr(u, "failed_login_attempts", 0) or 0),
                lockout_cycles=int(getattr(u, "lockout_cycles", 0) or 0),
                locked_until=locked_until_utc if is_temp_locked_flag else None,
                is_admin_locked=is_admin_locked_flag,
                is_temp_locked=is_temp_locked_flag,
                activity_history=history_list,
            )
        )
    return result


@app.post("/admin/users/{user_id}/unlock")
@app.post("/api/admin/users/{user_id}/unlock")
def admin_unlock_user(user_id: int, admin_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    target.is_admin_locked = False
    target.locked_until = None
    target.lockout_cycles = 0
    target.failed_login_attempts = 0
    db.commit()
    return {
        "unlocked": True,
        "id": target.id,
        "email": target.email,
        "is_admin_locked": False,
        "locked_until": None,
        "lockout_cycles": 0,
        "failed_login_attempts": 0,
    }


@app.patch("/admin/users/{user_id}/toggle")
@app.patch("/admin/users/{user_id}/toggle-active")
def admin_toggle_user(user_id: int, admin_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.role == "admin":
        raise HTTPException(status_code=400, detail="System Administrator account cannot be suspended.")
    target.is_active = not target.is_active
    db.commit()
    return {"id": target.id, "is_active": target.is_active}


@app.delete("/admin/users/{user_id}")
def admin_delete_user(user_id: int, admin_user: User = Depends(require_admin), db: Session = Depends(get_db)):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.role == "admin":
        raise HTTPException(status_code=400, detail="System Administrator account cannot be deleted.")

    db.query(Job).filter(Job.user_id == target.id).delete()
    db.query(CVProfile).filter(CVProfile.user_id == target.id).delete()
    db.query(AppSettings).filter(AppSettings.user_id == target.id).delete()
    db.query(AgentLog).filter(AgentLog.user_id == target.id).delete()
    db.delete(target)
    db.commit()
    return {"deleted": True, "id": user_id}


# =========================================
# WORKSPACE ENDPOINTS (USERS + ADMIN BOTH)
# =========================================

@app.get("/stats")
def user_stats(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    base_q = db.query(Job).filter(Job.user_id == current_user.id)
    return {
        "total_jobs": base_q.count(),
        "matched_jobs": base_q.filter(Job.match_score >= 50).count(),
        "fresher_friendly": base_q.filter(Job.is_fresher_friendly == True).count(),
        "saved_jobs": base_q.filter(Job.status == "saved").count(),
        "applied_jobs": base_q.filter(Job.status == "applied").count(),
        "uploaded_cvs": db.query(CVProfile).filter(CVProfile.user_id == current_user.id).count(),
    }


def _job_hybrid_rank_key(job: Job, now_utc: datetime) -> tuple:
    """Rank jobs by hybrid match_score + recency bonus so best & latest jobs appear first."""
    ref_dt = None
    raw_posted = (job.posted_at or "").strip()
    if raw_posted:
        try:
            iso = raw_posted[:-1] + "+00:00" if raw_posted.endswith("Z") else raw_posted
            dt = datetime.fromisoformat(iso)
            ref_dt = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
        except Exception:
            ref_dt = None
    if ref_dt is None and job.created_at is not None:
        dt = job.created_at
        ref_dt = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)

    recency_bonus = 0.0
    posted_ts = 0.0
    if ref_dt is not None:
        posted_ts = ref_dt.timestamp()
        age_days = max(0.0, (now_utc - ref_dt).total_seconds() / 86400.0)
        if age_days <= 1:
            recency_bonus = 15.0
        elif age_days <= 3:
            recency_bonus = 12.0
        elif age_days <= 7:
            recency_bonus = 9.0
        elif age_days <= 14:
            recency_bonus = 5.0
        elif age_days <= 30:
            recency_bonus = 2.0

    base_score = float(job.match_score or 0.0)
    hybrid_score = base_score + recency_bonus
    return (hybrid_score, posted_ts, base_score, int(job.id or 0))


def _serialize_job_with_eligibility(
    job: Job,
    ea_cfg: Optional[EaseApplySettings],
    cv_count: int,
    pw_env: bool,
) -> dict:
    data = JobOut.model_validate(job).model_dump()
    data["apply_eligibility"] = compute_job_apply_eligibility(
        apply_url=job.apply_url,
        description=job.description,
        ea_cfg=ea_cfg,
        cv_count=cv_count,
        playwright_env_enabled=pw_env,
    )
    return data


@app.get("/jobs", response_model=List[JobOut])
def list_jobs(
    min_score: int = 0,
    work_mode: Optional[str] = None,
    job_type: Optional[str] = None,
    status: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Job).filter(Job.user_id == current_user.id, Job.match_score >= min_score)
    if work_mode:
        q = q.filter(Job.work_mode == work_mode)
    if job_type:
        q = q.filter(Job.job_type == job_type)
    if status:
        q = q.filter(Job.status == status)
    jobs = q.all()
    now_utc = datetime.now(timezone.utc)
    jobs.sort(key=lambda j: _job_hybrid_rank_key(j, now_utc), reverse=True)
    ea_cfg = get_or_create_ease_apply_settings(db, current_user.id)
    cv_count = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).count()
    pw_env = is_playwright_env_enabled()
    return [_serialize_job_with_eligibility(j, ea_cfg, cv_count, pw_env) for j in jobs]


@app.get("/jobs/grouped")
def list_jobs_grouped(
    min_score: int = 0,
    work_mode: Optional[str] = None,
    job_type: Optional[str] = None,
    status: Optional[str] = None,
    best_threshold: float = 60.0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Job).filter(Job.user_id == current_user.id, Job.match_score >= min_score)
    if work_mode:
        q = q.filter(Job.work_mode == work_mode)
    if job_type:
        q = q.filter(Job.job_type == job_type)
    if status:
        q = q.filter(Job.status == status)
    jobs = q.all()
    now_utc = datetime.now(timezone.utc)

    source_defs = [
        ("jsearch", "Source 1: JSearch Live Aggregator (RapidAPI)"),
        ("ai_web_search", "Source 2: Search API + Groq (Tavily / Serper)"),
        ("llm_web_search", "Source 3: Web Search + LLM (Groq)"),
        ("linkedin_public", "Source 4: LinkedIn Public Jobs (Pakistan & Local)"),
        ("jobspy_public", "Source 5: JobSpy Public (Indeed & Glassdoor)"),
        ("global_remote", "Source 6: Global Remote API"),
    ]
    buckets = {
        key: {
            "key": key,
            "label": label,
            "best": [],
            "lowest": [],
            "best_count": 0,
            "lowest_count": 0,
            "total_count": 0,
        }
        for key, label in source_defs
    }

    for j in jobs:
        src = (j.source or "").strip().lower()
        if src == "jsearch":
            bucket_key = "jsearch"
        elif src in ("linkedin", "linkedin_public"):
            bucket_key = "linkedin_public"
        elif src == "ai_web_search":
            bucket_key = "ai_web_search"
        elif src == "llm_web_search":
            bucket_key = "llm_web_search"
        elif src == "jobspy_public":
            bucket_key = "jobspy_public"
        elif src in ("remotive", "arbeitnow", "global_remote"):
            bucket_key = "global_remote"
        else:
            continue

        if float(j.match_score or 0.0) >= best_threshold:
            buckets[bucket_key]["best"].append(j)
        else:
            buckets[bucket_key]["lowest"].append(j)

    ea_cfg = get_or_create_ease_apply_settings(db, current_user.id)
    cv_count = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).count()
    pw_env = is_playwright_env_enabled()

    for key, _ in source_defs:
        b = buckets[key]
        b["best"].sort(key=lambda j: _job_hybrid_rank_key(j, now_utc), reverse=True)
        b["lowest"].sort(key=lambda j: (float(j.match_score or 0.0), int(j.id or 0)))
        b["best"] = [_serialize_job_with_eligibility(j, ea_cfg, cv_count, pw_env) for j in b["best"]]
        b["lowest"] = [_serialize_job_with_eligibility(j, ea_cfg, cv_count, pw_env) for j in b["lowest"]]
        b["best_count"] = len(b["best"])
        b["lowest_count"] = len(b["lowest"])
        b["total_count"] = b["best_count"] + b["lowest_count"]

    return {
        "threshold": best_threshold,
        "total_jobs": sum(buckets[k]["total_count"] for k, _ in source_defs),
        "sources": buckets,
    }


@app.patch("/jobs/{job_id}/status", response_model=JobOut)
def update_job_status(
    job_id: int,
    status: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.query(Job).filter(Job.id == job_id, Job.user_id == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    job.status = status
    db.commit()
    db.refresh(job)
    return job


@app.post("/jobs/{job_id}/generate-application")
async def generate_job_application(
    job_id: int,
    payload: GenerateApplicationIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(Job).filter(Job.id == job_id, Job.user_id == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")

    cvs = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).all()
    selected_cv = None
    if payload.cv_id:
        selected_cv = next((c for c in cvs if c.id == payload.cv_id), None)
    elif job.best_cv_name:
        selected_cv = next((c for c in cvs if c.name == job.best_cv_name), None)
    if not selected_cv and cvs:
        selected_cv = cvs[0]

    cfg = get_user_settings(db, current_user.id)
    result = await generate_tailored_application(
        cfg=cfg,
        job=job,
        cv=selected_cv,
        candidate_name=current_user.full_name,
        custom_note=payload.custom_note or "",
    )
    return {
        "job_id": job.id,
        "cv_used": selected_cv.name if selected_cv else "General Profile",
        "cover_letter": result["cover_letter"],
        "application_pitch": result["application_pitch"],
        "used_ai": result["used_ai"],
    }


def clear_user_jobs_and_sync(db: Session, user: User) -> int:
    """Strictly delete all dashboard jobs for `user.id` and bump per-user sync_revision."""
    deleted = db.query(Job).filter(Job.user_id == user.id).delete()
    db.commit()
    bump_user_sync_revision(user.id)
    return int(deleted or 0)


@app.delete("/jobs")
@app.delete("/jobs/clear")
def clear_jobs(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deleted = clear_user_jobs_and_sync(db, current_user)
    return {"deleted": deleted}


def _serialize_cv(cv: CVProfile) -> dict:
    data = CVOut.model_validate(cv).model_dump()
    data["structured_profile"] = get_or_build_structured_profile(cv)
    return data


@app.get("/cvs", response_model=List[CVOut])
def list_cvs(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).order_by(CVProfile.id.desc()).all()
    return [_serialize_cv(r) for r in rows]


MAX_CVS_PER_USER = 4


@app.post("/cvs", response_model=CVOut)
@app.post("/cvs/upload", response_model=CVOut)
async def upload_cv(
    name: str = Form(...),
    target_role: str = Form("Software Engineering / SQA"),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    existing_cv_count = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).count()
    if existing_cv_count >= MAX_CVS_PER_USER:
        raise HTTPException(
            status_code=400,
            detail=f"Maximum {MAX_CVS_PER_USER} CVs allowed per account. Please delete an existing CV before uploading a new one.",
        )

    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in [".pdf", ".docx", ".txt"]:
        raise HTTPException(status_code=400, detail="Only PDF, DOCX, and TXT files are supported.")

    safe_filename = f"user_{current_user.id}_{int(datetime.utcnow().timestamp())}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    raw_text = extract_text_from_file(file_path)
    cfg = get_user_settings(db, current_user.id)

    analysis = await analyze_cv_with_ai(
        raw_text=raw_text,
        target_role=target_role.strip(),
        ai_enabled=bool(cfg.ai_enabled),
        ai_provider=cfg.ai_provider or "groq",
        ai_api_key=cfg.ai_api_key or "",
        ai_model=cfg.ai_model or "auto",
    )

    cv_obj = CVProfile(
        user_id=current_user.id,
        name=name.strip(),
        target_role=target_role.strip(),
        filename=file.filename,
        raw_text=raw_text,
        extracted_skills=", ".join(analysis["skills"]),
        experience_level=analysis["experience_level"],
        ai_summary=analysis["summary"],
        ai_search_queries=", ".join(analysis["search_queries"]),
        structured_analysis=json.dumps(analysis.get("structured_profile") or {}, ensure_ascii=False),
    )
    db.add(cv_obj)
    now_cv_utc = datetime.now(timezone.utc)
    current_user.last_active_at = now_cv_utc
    current_user.profile_updated_at = now_cv_utc
    db.commit()
    db.refresh(cv_obj)
    bump_user_sync_revision(current_user.id)
    return _serialize_cv(cv_obj)


@app.post("/cvs/{cv_id}/reanalyze", response_model=CVOut)
async def reanalyze_cv(
    cv_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cv = db.query(CVProfile).filter(CVProfile.id == cv_id, CVProfile.user_id == current_user.id).first()
    if not cv:
        raise HTTPException(status_code=404, detail="CV not found.")

    cfg = get_user_settings(db, current_user.id)
    analysis = await analyze_cv_with_ai(
        raw_text=cv.raw_text,
        target_role=cv.target_role,
        ai_enabled=bool(cfg.ai_enabled),
        ai_provider=cfg.ai_provider or "groq",
        ai_api_key=cfg.ai_api_key or "",
        ai_model=cfg.ai_model or "auto",
    )

    cv.extracted_skills = ", ".join(analysis["skills"])
    cv.experience_level = analysis["experience_level"]
    cv.ai_summary = analysis["summary"]
    cv.ai_search_queries = ", ".join(analysis["search_queries"])
    cv.structured_analysis = json.dumps(analysis.get("structured_profile") or {}, ensure_ascii=False)
    current_user.profile_updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(cv)
    bump_user_sync_revision(current_user.id)
    return _serialize_cv(cv)


@app.patch("/cvs/{cv_id}/activate", response_model=CVOut)
def activate_cv(
    cv_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user_cvs = db.query(CVProfile).filter(CVProfile.user_id == current_user.id).all()
    target = next((c for c in user_cvs if c.id == cv_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="CV not found.")
    for c in user_cvs:
        c.is_active = (c.id == cv_id)
    current_user.profile_updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(target)
    bump_user_sync_revision(current_user.id)
    return _serialize_cv(target)


@app.post("/cvs/{cv_id}/ats-check")
async def ats_check_cv(
    cv_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cv = db.query(CVProfile).filter(CVProfile.id == cv_id, CVProfile.user_id == current_user.id).first()
    if not cv:
        raise HTTPException(status_code=404, detail="CV not found.")
    user_cfg = get_user_settings(db, current_user.id)
    admin_cfg, _ = get_primary_admin_groq_config(db, get_user_settings)
    return await run_ats_check(cv=cv, user_cfg=user_cfg, admin_cfg=admin_cfg)


def delete_cv_and_file(db: Session, user: User, cv: CVProfile) -> int:
    """Delete CVProfile DB row and remove matching physical file(s) under UPLOAD_DIR if present."""
    cv_filename = os.path.basename(cv.filename or "")
    prefix = f"user_{user.id}_"
    if cv_filename and os.path.isdir(UPLOAD_DIR):
        try:
            for fname in os.listdir(UPLOAD_DIR):
                if fname.startswith(prefix) and fname.endswith(f"_{cv_filename}"):
                    fpath = os.path.join(UPLOAD_DIR, fname)
                    if os.path.isfile(fpath):
                        os.remove(fpath)
        except Exception as cleanup_err:
            print(f"[CV CLEANUP WARNING] Could not delete physical file for cv_id={cv.id}: {cleanup_err}")

    db.delete(cv)
    user.profile_updated_at = datetime.now(timezone.utc)
    db.commit()
    bump_user_sync_revision(user.id)
    return db.query(CVProfile).filter(CVProfile.user_id == user.id).count()


@app.delete("/cvs/{cv_id}")
def delete_cv(cv_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cv = db.query(CVProfile).filter(CVProfile.id == cv_id, CVProfile.user_id == current_user.id).first()
    if not cv:
        raise HTTPException(status_code=404, detail="CV not found.")
    delete_cv_and_file(db, current_user, cv)
    return {"deleted": True}


@app.get("/settings", response_model=SettingsOut)
def read_settings(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cfg = get_user_settings(db, current_user.id)
    return serialize_settings(cfg, current_user)


def apply_user_settings_update(
    db: Session,
    current_user: User,
    updates: dict,
    is_partial: bool = True,
) -> AppSettings:
    """
    Shared internal settings updater used by both PUT /settings and the WhatsApp AI Agent.
    Merges partial updates onto the user's current AppSettings, enforces all validation rules,
    keeps IT/Non-IT & legacy flags synchronized, and updates User.profile_updated_at on changes.
    """
    cfg = get_user_settings(db, current_user.id)
    data = dict(updates or {})

    # Resolve effective source toggles (merging partial updates with current DB state)
    eff_jsearch = bool(data["enable_jsearch"]) if "enable_jsearch" in data and data["enable_jsearch"] is not None else bool(cfg.enable_jsearch)
    eff_linkedin = bool(data["enable_linkedin_public"]) if "enable_linkedin_public" in data and data["enable_linkedin_public"] is not None else bool(cfg.enable_linkedin_public)
    eff_ai_web = bool(data["enable_ai_web_search"]) if "enable_ai_web_search" in data and data["enable_ai_web_search"] is not None else bool(getattr(cfg, "enable_ai_web_search", False))
    eff_llm_web = bool(data["enable_llm_web_search"]) if "enable_llm_web_search" in data and data["enable_llm_web_search"] is not None else bool(getattr(cfg, "enable_llm_web_search", False))
    eff_jobspy = bool(data["enable_jobspy_public"]) if "enable_jobspy_public" in data and data["enable_jobspy_public"] is not None else bool(getattr(cfg, "enable_jobspy_public", True))
    eff_global = bool(data["enable_global_apis"]) if "enable_global_apis" in data and data["enable_global_apis"] is not None else bool(getattr(cfg, "enable_global_apis", False))

    if not (eff_jsearch or eff_linkedin or eff_ai_web or eff_llm_web or eff_jobspy or eff_global):
        raise HTTPException(status_code=400, detail="Validation Error: At least one active job source must be enabled.")

    raw_block = data.get("active_filter_block")
    if raw_block in ("it", "non_it"):
        active_block = raw_block
    elif is_partial:
        active_block = cfg.active_filter_block if cfg.active_filter_block in ("it", "non_it") else "it"
    else:
        active_block = "it"

    if active_block == "it":
        valid_it_keys = ("it_all_jobs", "it_internships_freshers", "it_global_remote")
        raw_it_opts = (
            data.get("it_selected_options")
            if "it_selected_options" in data and data.get("it_selected_options") is not None
            else _parse_json_list(cfg.it_selected_options, ["it_all_jobs"])
        )
        it_opts = [x for x in (raw_it_opts or []) if x in valid_it_keys][:1]
        if not it_opts:
            raise HTTPException(status_code=400, detail="Validation Error: Select 1 active IT option.")
    else:
        raw_non_it_lvls = (
            data.get("non_it_role_levels")
            if "non_it_role_levels" in data and data.get("non_it_role_levels") is not None
            else _parse_json_list(cfg.non_it_role_levels, ["regular", "freshers_internships"])
        )
        non_it_lvls = [x for x in (raw_non_it_lvls or []) if x][:2]
        if not non_it_lvls:
            raise HTTPException(status_code=400, detail="Validation Error: Select 1 to 2 Non-IT role levels.")
        eff_sel_field = (
            data.get("non_it_selected_field")
            if "non_it_selected_field" in data and data.get("non_it_selected_field") is not None
            else (cfg.non_it_selected_field or "")
        )
        eff_custom_field = (
            data.get("non_it_custom_field")
            if "non_it_custom_field" in data and data.get("non_it_custom_field") is not None
            else (cfg.non_it_custom_field or "")
        )
        if eff_sel_field == "Other" and not str(eff_custom_field).strip():
            raise HTTPException(status_code=400, detail="Validation Error: Enter your custom field name when 'Other' is selected.")

    prev_search_snapshot = (
        cfg.active_filter_block,
        cfg.it_selected_options,
        cfg.it_city,
        cfg.non_it_selected_field,
        cfg.non_it_custom_field,
        cfg.non_it_city,
        cfg.non_it_role_levels,
        bool(cfg.enable_jsearch),
        bool(cfg.enable_linkedin_public),
        bool(getattr(cfg, "enable_ai_web_search", False)),
        bool(getattr(cfg, "enable_llm_web_search", False)),
        bool(getattr(cfg, "enable_jobspy_public", False)),
        bool(getattr(cfg, "enable_global_apis", False)),
    )
    prev_auto_enabled = bool(cfg.auto_search_enabled)
    prev_scan_interval = int(cfg.scan_interval_seconds or 0)
    prev_next_dt = _parse_iso_utc(cfg.next_run_at)

    # Strict Auto-Scan Schedule preset validation: only off, 5h (18000s), 8h (28800s), 12h (43200s), 1d (86400s)
    preset_raw = data.pop("auto_scan_preset", None)
    if preset_raw is not None:
        preset_clean = str(preset_raw).strip().lower()
        if preset_clean not in ALLOWED_AUTO_SCAN_PRESETS:
            raise HTTPException(
                status_code=400,
                detail="Validation Error: Invalid auto-scan schedule. Allowed presets: Off, 5 hours, 8 hours, 12 hours, or 1 day.",
            )
        secs_val = ALLOWED_AUTO_SCAN_PRESETS[preset_clean]
        data["auto_search_enabled"] = preset_clean != "off"
        data["scan_interval_seconds"] = secs_val
        data["search_interval_hours"] = int(secs_val // 3600)
    elif "scan_interval_seconds" in data or "auto_search_enabled" in data:
        next_enabled = (
            bool(data["auto_search_enabled"])
            if "auto_search_enabled" in data and data["auto_search_enabled"] is not None
            else bool(cfg.auto_search_enabled)
        )
        if not next_enabled:
            data["auto_search_enabled"] = False
            data["scan_interval_seconds"] = 0
            data["search_interval_hours"] = 0
        else:
            raw_secs = data.get("scan_interval_seconds", cfg.scan_interval_seconds)
            if raw_secs is not None:
                int_secs = int(raw_secs)
                if int_secs == 0:
                    data["auto_search_enabled"] = False
                    data["scan_interval_seconds"] = 0
                    data["search_interval_hours"] = 0
                elif int_secs not in (18000, 28800, 43200, 86400):
                    raise HTTPException(
                        status_code=400,
                        detail="Validation Error: Invalid auto-scan schedule. Allowed presets: Off, 5 hours, 8 hours, 12 hours, or 1 day.",
                    )
                else:
                    data["scan_interval_seconds"] = int_secs
                    data["search_interval_hours"] = int(int_secs // 3600)

    for key, val in data.items():
        if key == "whatsapp_number":
            raw_wa = (val or "").strip() if isinstance(val, str) else ""
            if raw_wa:
                normalized_wa = normalize_whatsapp_number(raw_wa)
                current_user.whatsapp_number = normalized_wa or raw_wa
            else:
                current_user.whatsapp_number = ""
            continue
        if key == "whatsapp_alerts_enabled" and val is not None:
            current_user.whatsapp_alerts_enabled = bool(val)
            continue
        if key == "recipient_email_slots" and val is not None:
            normalized_slots = normalize_email_slots(val, None, current_user.email)
            cfg.recipient_email_slots = json.dumps(normalized_slots)
            cfg.recipient_emails = active_emails_from_slots(normalized_slots)
            continue
        if key == "recipient_emails" and val is not None:
            if "recipient_email_slots" in data and data["recipient_email_slots"] is not None:
                continue
            existing_slots = normalize_email_slots(
                getattr(cfg, "recipient_email_slots", None),
                cfg.recipient_emails or "",
                current_user.email,
            )
            slot1_enabled = existing_slots[0]["enabled"] if existing_slots else True
            raw_parts = [
                p.strip()
                for p in str(val).replace(";", ",").replace("\n", ",").split(",")
                if p.strip()
            ]
            merged_in = [{"email": current_user.email, "enabled": slot1_enabled}]
            for p in raw_parts:
                if p.lower() != (current_user.email or "").lower():
                    merged_in.append({"email": p, "enabled": True})
            normalized_slots = normalize_email_slots(merged_in, None, current_user.email)
            cfg.recipient_email_slots = json.dumps(normalized_slots)
            cfg.recipient_emails = active_emails_from_slots(normalized_slots)
            continue
        if key == "scan_interval_seconds" and val is not None:
            setattr(cfg, key, int(val))
        elif key == "results_per_source" and val is not None:
            setattr(cfg, key, max(25, int(val)))
        elif key == "it_selected_options" and val is not None:
            valid_it_keys = ("it_all_jobs", "it_internships_freshers", "it_global_remote")
            cleaned_it = [x for x in list(val) if x in valid_it_keys][:1] or ["it_all_jobs"]
            setattr(cfg, key, json.dumps(cleaned_it))
        elif key == "non_it_role_levels" and val is not None:
            setattr(cfg, key, json.dumps(list(val)[:2]))
        elif val is not None and hasattr(cfg, key):
            setattr(cfg, key, val)

    # Always ensure next_run_at is a valid UTC ISO timestamp when auto-scan is enabled,
    # and NULL when disabled. Never reset a valid future next_run_at on unrelated saves.
    final_auto_enabled = bool(cfg.auto_search_enabled)
    final_interval_secs = int(cfg.scan_interval_seconds or 0)
    if not final_auto_enabled or final_interval_secs <= 0:
        cfg.next_run_at = None
    else:
        interval_changed = final_interval_secs != prev_scan_interval
        just_turned_on = not prev_auto_enabled
        missing_or_expired = prev_next_dt is None or prev_next_dt <= datetime.now(timezone.utc)
        if just_turned_on or interval_changed or missing_or_expired:
            cfg.next_run_at = _compute_next_scan_at_iso(final_interval_secs)

    # Source 2 (Search API + Groq) requires either its dedicated Serper/Tavily key or backend env key.
    has_s3_search_key = bool(
        (getattr(cfg, "ai_web_search_api_key", "") or "").strip()
        or (os.getenv("TAVILY_API_KEY") or "").strip()
        or (os.getenv("SERPER_API_KEY") or "").strip()
    )
    if bool(cfg.enable_ai_web_search) and not has_s3_search_key:
        raise HTTPException(
            status_code=400,
            detail="Validation Error: Enter your Tavily or Serper Search API key to enable Source 2 (Search API + Groq).",
        )

    # Lock Source 3 (Web Search + LLM) unless ANY of the 5 LLMs is enabled;
    any_llm_ready = bool(cfg.ai_enabled) and (
        (cfg.ai_provider or "").strip().lower() == "ollama"
        or bool((cfg.ai_api_key or "").strip())
    )
    if not any_llm_ready:
        cfg.enable_llm_web_search = False

    # Keep mutually exclusive block flags & legacy booleans strictly synchronized
    cfg.active_filter_block = active_block
    if active_block == "it":
        valid_it_keys = ("it_all_jobs", "it_internships_freshers", "it_global_remote")
        parsed_it = [x for x in _parse_json_list(cfg.it_selected_options, ["it_all_jobs"]) if x in valid_it_keys][:1]
        it_opts = parsed_it or ["it_all_jobs"]
        is_global_remote = it_opts[0] == "it_global_remote"
        cfg.it_selected_options = json.dumps(it_opts)
        cfg.include_regular_jobs = (it_opts[0] == "it_all_jobs") or is_global_remote
        cfg.include_internships_trainee = (
            it_opts[0] in ("it_all_jobs", "it_internships_freshers") or is_global_remote
        )
        cfg.karachi_freshers_interns_only = False
        cfg.karachi_it_jobs_only = (not is_global_remote) and ((cfg.it_city or "") == "Karachi")
        if is_global_remote:
            cfg.paid_internships_only = False
    else:
        non_it_lvls = _parse_json_list(cfg.non_it_role_levels, ["regular", "freshers_internships"])[:2]
        cfg.non_it_role_levels = json.dumps(non_it_lvls)
        cfg.include_regular_jobs = "regular" in non_it_lvls
        cfg.include_internships_trainee = "freshers_internships" in non_it_lvls
        cfg.karachi_freshers_interns_only = False
        cfg.karachi_it_jobs_only = False
        if (cfg.non_it_selected_field or "") == "Other":
            cfg.non_it_effective_field = (cfg.non_it_custom_field or "").strip() or "Other"
        else:
            cfg.non_it_effective_field = cfg.non_it_selected_field or "Electrical Engineering"

    new_search_snapshot = (
        cfg.active_filter_block,
        cfg.it_selected_options,
        cfg.it_city,
        cfg.non_it_selected_field,
        cfg.non_it_custom_field,
        cfg.non_it_city,
        cfg.non_it_role_levels,
        bool(cfg.enable_jsearch),
        bool(cfg.enable_linkedin_public),
        bool(getattr(cfg, "enable_ai_web_search", False)),
        bool(getattr(cfg, "enable_llm_web_search", False)),
        bool(getattr(cfg, "enable_jobspy_public", False)),
        bool(getattr(cfg, "enable_global_apis", False)),
    )
    now_cfg_utc = datetime.now(timezone.utc)
    current_user.last_active_at = now_cfg_utc
    if new_search_snapshot != prev_search_snapshot:
        current_user.profile_updated_at = now_cfg_utc
    db.commit()
    db.refresh(cfg)
    db.refresh(current_user)
    bump_user_sync_revision(current_user.id)

    # Trigger one-time WhatsApp welcome message if user saved/updated a valid number & alerts are ON
    saved_norm_wa = normalize_whatsapp_number(getattr(current_user, "whatsapp_number", None))
    if saved_norm_wa and bool(getattr(current_user, "whatsapp_alerts_enabled", False)):
        _trigger_one_time_whatsapp_welcome(db, current_user, saved_norm_wa)
    return cfg


@app.put("/settings", response_model=SettingsOut)
def save_settings(
    payload: SettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    data = payload.model_dump(exclude_unset=True)
    cfg = apply_user_settings_update(db=db, current_user=current_user, updates=data, is_partial=False)
    return serialize_settings(cfg, current_user)


@app.post("/ai/test")
async def ai_connection_test(
    payload: AITestIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cfg = get_user_settings(db, current_user.id)
    api_key = (payload.ai_api_key or "").strip() or (cfg.ai_api_key or "").strip()
    provider = (payload.ai_provider or cfg.ai_provider or "groq").strip()
    model = (payload.ai_model or "").strip() or (cfg.ai_model or "").strip() or "auto"
    return await test_llm_connection(provider=provider, api_key=api_key, model=model)


@app.post("/gemini-grounding/test")
async def gemini_grounding_key_test(
    payload: GeminiGroundingTestIn,
    current_user: User = Depends(get_current_user),
):
    """Validate Source 3's Serper or Tavily Search API key."""
    return await test_search_api_key(payload.api_key)


JSEARCH_QUOTA_EXCEEDED_MSG = (
    "Your JSearch RapidAPI limit is over. Use another API key, upgrade your subscription "
    "to increase your limit, or wait for your next reset (resets after a month)."
)


def _is_rapidapi_quota_exhausted(status_code: int, headers: dict, detail: str) -> bool:
    rem_raw = headers.get("x-ratelimit-requests-remaining")
    if rem_raw is not None:
        try:
            if int(str(rem_raw).strip()) <= 0:
                return True
        except Exception:
            pass
    low = (detail or "").lower()
    if status_code == 429:
        return True
    if any(k in low for k in ("quota", "rate limit", "too many requests", "exceeded the monthly", "limit exceeded")):
        return True
    return False


@app.post("/jsearch/test")
async def jsearch_connection_test(
    payload: JSearchTestIn,
    current_user: User = Depends(get_current_user),
):
    import httpx
    api_key = (payload.jsearch_api_key or "").strip()
    if not api_key:
        return {"ok": False, "error": "Your API key is not valid."}
    headers = {
        "X-RapidAPI-Key": api_key,
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
    }
    try:
        async with httpx.AsyncClient(timeout=15, headers=headers) as client:
            resp = await client.get(
                "https://jsearch.p.rapidapi.com/search-v2",
                params={"query": "software", "page": "1", "num_pages": "1"},
            )
            detail = ""
            try:
                body = resp.json()
                if isinstance(body, dict):
                    detail = str(body.get("message") or body.get("error") or "")[:200]
            except Exception:
                detail = (resp.text or "")[:200]

            quota_over = _is_rapidapi_quota_exhausted(resp.status_code, resp.headers, detail)
            if resp.status_code != 200 and quota_over:
                return {"ok": False, "quota_exceeded": True, "error": JSEARCH_QUOTA_EXCEEDED_MSG}
            if resp.status_code == 200:
                if quota_over:
                    return {"ok": False, "quota_exceeded": True, "error": JSEARCH_QUOTA_EXCEEDED_MSG}
                return {"ok": True, "message": "API key is working."}
            return {"ok": False, "quota_exceeded": False, "error": detail or f"HTTP {resp.status_code}"}
    except Exception as e:
        return {"ok": False, "quota_exceeded": False, "error": f"{type(e).__name__}: {e}"}


@app.get("/api/sync/revision")
def read_user_sync_revision(current_user: User = Depends(get_current_user)):
    """Strictly user-scoped sync revision for silent live Web/Mobile UI refresh."""
    return {
        "user_id": current_user.id,
        "sync_revision": get_user_sync_revision(current_user.id),
    }


WHATSAPP_WELCOME_MESSAGE = (
    "Welcome to *JobHunter AI*! Your AI agent is right here to make things effortless — you can chat with me directly, "
    "manage your settings, upload your CV (PDF/DOCX), run ATS checks, and control job alerts without even opening the app. "
    "Just tell me what you need and I'll handle it for you."
)


def _trigger_one_time_whatsapp_welcome(db: Session, user: User, normalized_wa: str) -> None:
    """Send one-time welcome message via WhatsApp service (idempotent per normalized number)."""
    import threading

    if not normalized_wa or not bool(getattr(user, "whatsapp_alerts_enabled", False)):
        return
    if (getattr(user, "whatsapp_welcome_sent_number", None) or "").strip() == normalized_wa:
        return
    user.whatsapp_welcome_sent_number = normalized_wa
    db.commit()

    def _send_bg():
        ok = send_whatsapp_text_sync(normalized_wa, WHATSAPP_WELCOME_MESSAGE)
        if not ok:
            # Allow retry on next save if gateway was offline
            db_retry = SessionLocal()
            try:
                u_obj = db_retry.query(User).filter(User.id == user.id).first()
                if u_obj and u_obj.whatsapp_welcome_sent_number == normalized_wa:
                    u_obj.whatsapp_welcome_sent_number = None
                    db_retry.commit()
            except Exception:
                db_retry.rollback()
            finally:
                db_retry.close()

    threading.Thread(target=_send_bg, daemon=True).start()


@app.get("/api/whatsapp/availability")
async def whatsapp_availability(
    force: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    avail = await check_whatsapp_availability(force_refresh=force)
    is_avail = bool(avail.get("available"))
    has_active_wa = bool(
        (getattr(current_user, "whatsapp_number", None) or "").strip()
        and bool(getattr(current_user, "whatsapp_alerts_enabled", False))
    )
    prev_seen = bool(getattr(current_user, "wa_last_seen_available", True))
    changed = False
    if not is_avail and prev_seen:
        current_user.wa_last_seen_available = False
        changed = True
    elif is_avail and not prev_seen:
        current_user.wa_last_seen_available = True
        # Only queue back-online popup if user does NOT already have saved number + alerts enabled
        current_user.wa_back_online_notice_pending = not has_active_wa
        changed = True
    elif is_avail and has_active_wa and bool(getattr(current_user, "wa_back_online_notice_pending", False)):
        current_user.wa_back_online_notice_pending = False
        changed = True

    if changed:
        db.commit()
        db.refresh(current_user)
    return {
        **avail,
        "back_online_notice": bool(
            is_avail and not has_active_wa and getattr(current_user, "wa_back_online_notice_pending", False)
        ),
    }


@app.post("/api/whatsapp/ack-back-online")
def ack_whatsapp_back_online(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.wa_back_online_notice_pending = False
    db.commit()
    return {"ok": True}


def _verify_whatsapp_gateway_key(x_api_key: Optional[str]) -> None:
    expected = (os.getenv("WHATSAPP_SERVICE_API_KEY") or "").strip()
    provided = (x_api_key or "").strip()
    if not expected:
        raise HTTPException(status_code=503, detail="WHATSAPP_SERVICE_API_KEY is not configured on backend.")
    if not provided or not hmac.compare_digest(provided, expected):
        raise HTTPException(status_code=401, detail="Unauthorized: invalid x-api-key.")


class WhatsAppWebhookIn(BaseModel):
    phone_number: str
    message_text: str


async def _run_scan_for_whatsapp_user(db: Session, user: User) -> dict:
    cfg = get_user_settings(db, user.id)
    if not (
        cfg.enable_jsearch
        or cfg.enable_linkedin_public
        or getattr(cfg, "enable_ai_web_search", False)
        or getattr(cfg, "enable_llm_web_search", False)
        or getattr(cfg, "enable_jobspy_public", False)
        or getattr(cfg, "enable_global_apis", False)
    ):
        raise HTTPException(status_code=400, detail="Enable at least one active job source before scanning.")

    now_utc = datetime.now(timezone.utc)
    prev_scan_utc = _as_utc(getattr(user, "last_scan_at", None))
    prof_upd_utc = _as_utc(getattr(user, "profile_updated_at", None))
    older_than_18h = prev_scan_utc is None or (now_utc - prev_scan_utc).total_seconds() >= 18 * 3600
    profile_changed = prof_upd_utc is not None and (prev_scan_utc is None or prof_upd_utc > prev_scan_utc)
    effective_force_refresh = older_than_18h or profile_changed

    user.last_scan_at = now_utc
    db.commit()
    ACTIVE_SCAN_USER_IDS.add(user.id)
    tok_uid = _CURRENT_SCAN_USER_ID.set(user.id)
    tok_skip = _WHATSAPP_QUOTA_SKIPPED.set(False)
    try:
        result = await run_agent_for_user(db, user.id, force_refresh=effective_force_refresh)
        done_utc = datetime.now(timezone.utc)
        cfg.last_run_at = done_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
        if bool(cfg.auto_search_enabled) and int(cfg.scan_interval_seconds or 0) > 0:
            cfg.next_run_at = _compute_next_scan_at_iso(int(cfg.scan_interval_seconds), done_utc)
        user.last_scan_at = done_utc
        user.last_active_at = done_utc
        db.commit()
        db.refresh(user)
        record_scan_job_snapshot(db, user.id)
        bump_user_sync_revision(user.id)
        return result if isinstance(result, dict) else {}
    finally:
        _CURRENT_SCAN_USER_ID.reset(tok_uid)
        _WHATSAPP_QUOTA_SKIPPED.reset(tok_skip)
        ACTIVE_SCAN_USER_IDS.discard(user.id)


@app.post("/api/whatsapp/webhook")
async def whatsapp_incoming_webhook(
    payload: WhatsAppWebhookIn,
    x_api_key: Optional[str] = Header(default=None, alias="x-api-key"),
    db: Session = Depends(get_db),
):
    _verify_whatsapp_gateway_key(x_api_key)
    ease_ops = {
        "update": update_ease_apply_settings_internal,
        "select_cv": select_ease_apply_cv_internal,
        "approve": approve_ease_apply_app_internal,
        "retry": retry_ease_apply_app_internal,
        "delete": delete_ease_apply_app_internal,
        "clear": clear_ease_apply_apps_internal,
    }
    return await handle_whatsapp_message(
        db=db,
        phone_number=payload.phone_number,
        message_text=payload.message_text,
        get_user_settings_fn=get_user_settings,
        apply_settings_fn=apply_user_settings_update,
        get_whatsapp_quota_fn=get_whatsapp_quota,
        run_scan_fn=_run_scan_for_whatsapp_user,
        delete_cv_fn=delete_cv_and_file,
        clear_jobs_fn=clear_user_jobs_and_sync,
        ease_apply_ops=ease_ops,
    )


@app.post("/api/whatsapp/voice")
@app.post("/whatsapp/voice")
async def whatsapp_incoming_voice(
    phone_number: str = Form(...),
    mimetype: str = Form("audio/ogg"),
    file: UploadFile = File(...),
    x_api_key: Optional[str] = Header(default=None, alias="x-api-key"),
    db: Session = Depends(get_db),
):
    _verify_whatsapp_gateway_key(x_api_key)
    audio_bytes = await file.read()
    if not audio_bytes or len(audio_bytes) > 10 * 1024 * 1024:
        return {
            "ok": True,
            "ignored": False,
            "ack_text": None,
            "reply_text": "❌ Voice message must be non-empty and under 10 MB.",
        }
    ease_ops = {
        "update": update_ease_apply_settings_internal,
        "select_cv": select_ease_apply_cv_internal,
        "approve": approve_ease_apply_app_internal,
        "retry": retry_ease_apply_app_internal,
        "delete": delete_ease_apply_app_internal,
        "clear": clear_ease_apply_apps_internal,
    }
    return await handle_whatsapp_voice(
        db=db,
        phone_number=phone_number,
        audio_bytes=audio_bytes,
        filename=os.path.basename(file.filename or "voice.ogg"),
        mimetype=mimetype,
        get_user_settings_fn=get_user_settings,
        apply_settings_fn=apply_user_settings_update,
        get_whatsapp_quota_fn=get_whatsapp_quota,
        run_scan_fn=_run_scan_for_whatsapp_user,
        delete_cv_fn=delete_cv_and_file,
        clear_jobs_fn=clear_user_jobs_and_sync,
        ease_apply_ops=ease_ops,
    )


@app.post("/api/whatsapp/cv-upload")
async def whatsapp_cv_upload(
    phone_number: str = Form(...),
    caption: str = Form(""),
    file: UploadFile = File(...),
    x_api_key: Optional[str] = Header(default=None, alias="x-api-key"),
    db: Session = Depends(get_db),
):
    _verify_whatsapp_gateway_key(x_api_key)
    user = find_active_user_by_whatsapp(db, phone_number)
    if not user or not bool(user.whatsapp_alerts_enabled):
        return {"ok": True, "ignored": True, "reply_text": None}

    existing_cv_count = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    if existing_cv_count >= MAX_CVS_PER_USER:
        return {
            "ok": True,
            "ignored": False,
            "reply_text": f"❌ Maximum {MAX_CVS_PER_USER} CVs allowed per account. Please delete an existing CV first before uploading a new one.",
        }

    orig_filename = os.path.basename(file.filename or "resume.pdf")
    ext = os.path.splitext(orig_filename)[1].lower()
    if ext not in (".pdf", ".docx"):
        return {
            "ok": True,
            "ignored": False,
            "reply_text": "❌ Only PDF and DOCX CV files are supported. Please send a `.pdf` or `.docx` file.",
        }

    file_bytes = await file.read()
    if not file_bytes or len(file_bytes) > 5 * 1024 * 1024:
        return {
            "ok": True,
            "ignored": False,
            "reply_text": "❌ CV file must be non-empty and under 5 MB.",
        }

    safe_filename = f"user_{user.id}_{int(datetime.utcnow().timestamp())}_{orig_filename}"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    with open(file_path, "wb") as out_f:
        out_f.write(file_bytes)

    raw_text = extract_text_from_file(file_path)
    user_cfg = get_user_settings(db, user.id)
    admin_cfg, admin_groq_ready = get_primary_admin_groq_config(db, get_user_settings)

    # Prefer user's LLM if enabled, else Admin's Groq if enabled
    use_ai = bool(user_cfg.ai_enabled and ((user_cfg.ai_provider or "").lower() == "ollama" or (user_cfg.ai_api_key or "").strip()))
    ai_prov = user_cfg.ai_provider or "groq"
    ai_key = user_cfg.ai_api_key or ""
    ai_mod = user_cfg.ai_model or "auto"
    if not use_ai and admin_groq_ready and admin_cfg:
        use_ai = True
        ai_prov = "groq"
        ai_key = admin_cfg.ai_api_key or ""
        ai_mod = admin_cfg.ai_model or "auto"

    cv_name = os.path.splitext(orig_filename)[0][:120] or "WhatsApp CV"
    target_role = (caption or "").strip()[:140] or (
        "IT / Software Engineering"
        if (user_cfg.active_filter_block or "it") == "it"
        else (user_cfg.non_it_effective_field or "General")
    )

    analysis = await analyze_cv_with_ai(
        raw_text=raw_text,
        target_role=target_role,
        ai_enabled=use_ai,
        ai_provider=ai_prov,
        ai_api_key=ai_key,
        ai_model=ai_mod,
    )

    cv_obj = CVProfile(
        user_id=user.id,
        name=cv_name,
        target_role=target_role,
        filename=orig_filename,
        raw_text=raw_text,
        extracted_skills=", ".join(analysis.get("skills", [])),
        experience_level=analysis.get("experience_level", "Fresher / Entry-Level"),
        ai_summary=analysis.get("summary", ""),
        ai_search_queries=", ".join(analysis.get("search_queries", [])),
        structured_analysis=json.dumps(analysis.get("structured_profile") or {}, ensure_ascii=False),
    )
    db.add(cv_obj)
    now_cv_utc = datetime.now(timezone.utc)
    user.last_active_at = now_cv_utc
    user.profile_updated_at = now_cv_utc
    db.commit()
    db.refresh(cv_obj)
    bump_user_sync_revision(user.id)

    total_cvs = db.query(CVProfile).filter(CVProfile.user_id == user.id).count()
    ats = await run_ats_check(cv=cv_obj, user_cfg=user_cfg, admin_cfg=admin_cfg if admin_groq_ready else None)
    badge = "✅ ATS Pass" if ats["passed"] else "⚠️ Needs Work"
    mode_lbl = "AI Enhanced" if ats["analysis_mode"] == "llm" else "Standard Fallback"
    tips = ats.get("suggestions", [])[:2]
    tips_txt = "\n".join(f"• {t}" for t in tips) if tips else "• Add quantified project outcomes to stand out."

    reply_text = (
        f"✅ CV Uploaded: *{orig_filename}* (Total CVs: {total_cvs})\n"
        f"📊 Initial ATS Verdict: *{ats['ats_score']}/100 ({ats['grade']})* — {badge} ({mode_lbl})\n"
        f"{ats.get('summary', '')}\n"
        f"*Quick Tips:*\n{tips_txt}\n"
        f"_Ask me for full extracted CV data anytime, or refine & re-upload your updated PDF/DOCX right here!_"
    )
    return {"ok": True, "ignored": False, "cv_id": cv_obj.id, "reply_text": reply_text}


@app.post("/email/test")
async def email_test(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cfg = get_user_settings(db, current_user.id)
    brevo_ready = is_brevo_configured()
    has_legacy_smtp = bool(cfg and cfg.smtp_email and cfg.smtp_app_password)

    if not brevo_ready and not has_legacy_smtp:
        return {
            "sent": False,
            "error": "Email provider is not configured. Set BREVO_API_KEY & BREVO_SENDER_EMAIL on the server or save your Gmail SMTP credentials.",
        }

    slots = normalize_email_slots(
        getattr(cfg, "recipient_email_slots", None) if cfg else None,
        (cfg.recipient_emails or "") if cfg else "",
        current_user.email,
    )
    recipients = active_emails_from_slots(slots)
    if not recipients:
        return {
            "sent": False,
            "error": "No enabled recipient emails. Turn ON at least one email slot first.",
        }

    html = (
        f"<h2>Success!</h2><p>Hello {current_user.full_name}, "
        f"your JobHunter AI email &amp; 2FA alert system is active.</p>"
    )
    ok = await send_email_alert_async(
        smtp_email=(cfg.smtp_email or "").strip() if cfg else "",
        app_password=(cfg.smtp_app_password or "").replace(" ", "").strip() if cfg else "",
        recipients_str=recipients,
        subject="JobHunter AI — Test Email Notification",
        sender_name="JobHunter AI",
        html_body=html,
    )
    if ok:
        return {"sent": True}
    return {
        "sent": False,
        "error": "Test email could not be delivered. Check server logs for [BREVO SEND ERROR] details.",
    }


@app.get("/whatsapp/quota")
def read_whatsapp_quota(current_user: User = Depends(get_current_user)):
    return get_whatsapp_quota(current_user)


@app.post("/settings/test-telegram")
@app.post("/telegram/test")
async def telegram_test(
    payload: TelegramTest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {
        "sent": False,
        "disabled": True,
        "message": TELEGRAM_DISABLED_MESSAGE,
    }


@app.post("/agent/run")
@app.post("/agent/run-now")
async def trigger_agent_now(
    force_refresh: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cfg = get_user_settings(db, current_user.id)
    if not (
        cfg.enable_jsearch
        or cfg.enable_linkedin_public
        or getattr(cfg, "enable_ai_web_search", False)
        or getattr(cfg, "enable_llm_web_search", False)
        or getattr(cfg, "enable_jobspy_public", False)
        or getattr(cfg, "enable_global_apis", False)
    ):
        raise HTTPException(status_code=400, detail="Please enable at least one active job source in 'Sources & Alerts' before scanning.")

    has_karachi_filter = bool(
        getattr(cfg, "karachi_freshers_interns_only", False)
        or getattr(cfg, "karachi_it_jobs_only", False)
    )
    if not (
        cfg.include_regular_jobs
        or cfg.include_internships_trainee
        or has_karachi_filter
    ):
        raise HTTPException(status_code=400, detail="Please select at least one job category in 'Sources & Alerts' before scanning.")

    now_utc = datetime.now(timezone.utc)
    is_admin_requester = (getattr(current_user, "role", "") or "").lower() == "admin"

    # Smart Refresh for non-admin users; Admin keeps explicit force_refresh control unchanged
    if is_admin_requester:
        effective_force_refresh = bool(force_refresh)
        used_cache = not effective_force_refresh
    elif force_refresh:
        effective_force_refresh = True
        used_cache = False
    else:
        prev_scan_utc = _as_utc(getattr(current_user, "last_scan_at", None))
        prof_upd_utc = _as_utc(getattr(current_user, "profile_updated_at", None))
        older_than_18h = prev_scan_utc is None or (now_utc - prev_scan_utc).total_seconds() >= 18 * 3600
        profile_changed = prof_upd_utc is not None and (prev_scan_utc is None or prof_upd_utc > prev_scan_utc)
        effective_force_refresh = older_than_18h or profile_changed
        used_cache = not effective_force_refresh

    current_user.last_scan_at = now_utc
    db.commit()

    ACTIVE_SCAN_USER_IDS.add(current_user.id)
    _touch_user_activity(db, current_user)
    tok_uid = _CURRENT_SCAN_USER_ID.set(current_user.id)
    tok_skip = _WHATSAPP_QUOTA_SKIPPED.set(False)
    try:
        result = await run_agent_for_user(db, current_user.id, force_refresh=effective_force_refresh)
        done_utc = datetime.now(timezone.utc)
        cfg.last_run_at = done_utc.strftime("%Y-%m-%d %H:%M:%S UTC")
        if bool(cfg.auto_search_enabled) and int(cfg.scan_interval_seconds or 0) > 0:
            cfg.next_run_at = _compute_next_scan_at_iso(int(cfg.scan_interval_seconds), done_utc)
        current_user.last_scan_at = done_utc
        current_user.last_active_at = done_utc
        db.commit()
        db.refresh(current_user)
        record_scan_job_snapshot(db, current_user.id)
        bump_user_sync_revision(current_user.id)
        wa_quota = get_whatsapp_quota(current_user)
        if isinstance(result, dict):
            result["whatsapp_quota"] = wa_quota
            result["whatsapp_quota_exhausted"] = bool(wa_quota["exhausted"] or _WHATSAPP_QUOTA_SKIPPED.get())
            if _WHATSAPP_QUOTA_SKIPPED.get():
                result["whatsapp_status"] = "quota_exhausted"
            if not is_admin_requester:
                result["used_cache"] = used_cache
                result["cache_note"] = (
                    "Showing recent results (updated earlier today)" if used_cache else ""
                )
        return result
    finally:
        _CURRENT_SCAN_USER_ID.reset(tok_uid)
        _WHATSAPP_QUOTA_SKIPPED.reset(tok_skip)
        ACTIVE_SCAN_USER_IDS.discard(current_user.id)


@app.get("/agent/logs")
def get_logs(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return (
        db.query(AgentLog)
        .filter(AgentLog.user_id == current_user.id)
        .order_by(AgentLog.id.desc())
        .limit(200)
        .all()
    )


@app.delete("/agent/logs")
@app.delete("/agent/logs/clear")
def clear_logs(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deleted = db.query(AgentLog).filter(AgentLog.user_id == current_user.id).delete()
    db.commit()
    return {"deleted": deleted}


# =============================================================================
# EASE APPLY — SETTINGS, STRICT CV GATE, QUEUE, APPROVE, RETRY & AUDIT LOGS
# =============================================================================

def update_ease_apply_settings_internal(
    db: Session,
    user: User,
    updates: dict,
) -> dict:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    data = dict(updates or {})

    # Strict CV Security Gate: 0 CVs blocks enabling or modifying Ease Apply
    cvs, selected_cv = validate_cv_gate(db, user.id, ea_cfg, require_selected_if_multi=False)

    if "selected_cv_id" in data and data["selected_cv_id"] is not None:
        cid = int(data["selected_cv_id"])
        match_cv = next((c for c in cvs if c.id == cid), None)
        if not match_cv:
            raise HTTPException(status_code=404, detail="Selected CV not found for your account.")
        ea_cfg.selected_cv_id = match_cv.id
        selected_cv = match_cv

    if "mode" in data and data["mode"] is not None:
        m = str(data["mode"]).strip().lower()
        if m not in ("approval", "auto"):
            raise HTTPException(status_code=400, detail="Invalid mode. Allowed values: 'approval' or 'auto'.")
        ea_cfg.mode = m

    if "daily_cap" in data and data["daily_cap"] is not None:
        cap = int(data["daily_cap"])
        if cap < 1 or cap > 100:
            raise HTTPException(status_code=400, detail="Daily cap must be between 1 and 100.")
        ea_cfg.daily_cap = cap

    if "use_user_email_enabled" in data and data["use_user_email_enabled"] is not None:
        ea_cfg.use_user_email_enabled = bool(data["use_user_email_enabled"])

    if "playwright_fallback_enabled" in data and data["playwright_fallback_enabled"] is not None:
        ea_cfg.playwright_fallback_enabled = bool(data["playwright_fallback_enabled"])

    if "enabled" in data and data["enabled"] is not None:
        next_en = bool(data["enabled"])
        if next_en:
            # Enforce multi-CV selection before enabling Ease Apply
            if len(cvs) > 1 and selected_cv is None:
                raise HTTPException(status_code=400, detail=MULTI_CV_REQUIRED_MSG)
        ea_cfg.enabled = next_en

    db.commit()
    db.refresh(ea_cfg)
    bump_user_sync_revision(user.id)
    return serialize_ease_apply_overview(db, user, ea_cfg)


def select_ease_apply_cv_internal(db: Session, user: User, cv_id: int) -> dict:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    cvs, _ = validate_cv_gate(db, user.id, ea_cfg, require_selected_if_multi=False)
    target = next((c for c in cvs if c.id == int(cv_id)), None)
    if not target:
        raise HTTPException(status_code=404, detail="CV not found for your account.")
    ea_cfg.selected_cv_id = target.id
    db.commit()
    db.refresh(ea_cfg)
    bump_user_sync_revision(user.id)
    return serialize_ease_apply_overview(db, user, ea_cfg)


async def queue_ease_apply_jobs_internal(
    db: Session,
    user: User,
    job_ids: List[int],
    cv_id_override: Optional[int] = None,
) -> dict:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    cvs, selected_cv = validate_cv_gate(db, user.id, ea_cfg, require_selected_if_multi=(cv_id_override is None))
    if cv_id_override is not None:
        chosen = next((c for c in cvs if c.id == int(cv_id_override)), None)
        if not chosen:
            raise HTTPException(status_code=404, detail="Selected CV not found.")
        selected_cv = chosen
        ea_cfg.selected_cv_id = chosen.id
        db.commit()
    if selected_cv is None:
        raise HTTPException(status_code=400, detail=MULTI_CV_REQUIRED_MSG)

    clean_ids = [int(jid) for jid in (job_ids or []) if jid]
    if not clean_ids:
        raise HTTPException(status_code=400, detail="Provide at least one job_id to queue.")

    created_rows = []
    blocked_skipped = 0
    for jid in clean_ids[:20]:
        job_obj = db.query(Job).filter(Job.id == jid, Job.user_id == user.id).first()
        if not job_obj:
            continue
        norm_url = normalize_apply_url(job_obj.apply_url)
        channel, _ = classify_apply_channel(job_obj.apply_url, job_obj.description or "")
        if channel == "blocked_portal":
            blocked_skipped += 1
            if len(clean_ids) == 1:
                raise HTTPException(
                    status_code=400,
                    detail=f"{BLOCKED_PORTAL_MSG} Please open the external link manually to apply.",
                )
            continue

        dup = find_duplicate_application(db, user.id, norm_url, job_obj.company, job_obj.title)
        if dup:
            row = EaseApplyApplication(
                user_id=user.id,
                job_id=job_obj.id,
                normalized_url=norm_url or (job_obj.apply_url or ""),
                company=job_obj.company,
                title=job_obj.title,
                cv_id=selected_cv.id,
                channel=channel,
                status="duplicate",
                retry_count=0,
                auto_removed=False,
                error_reason=f"Duplicate of application #{dup.id} ({dup.status}).",
            )
            db.add(row)
            db.commit()
            db.refresh(row)
            created_rows.append(row)
            continue

        row = EaseApplyApplication(
            user_id=user.id,
            job_id=job_obj.id,
            normalized_url=norm_url or (job_obj.apply_url or ""),
            company=job_obj.company,
            title=job_obj.title,
            cv_id=selected_cv.id,
            channel=channel,
            status="pending_approval",
            retry_count=0,
            auto_removed=False,
        )
        db.add(row)
        db.commit()
        db.refresh(row)

        if bool(ea_cfg.enabled) and ea_cfg.mode == "auto" and bool(ea_cfg.use_user_email_enabled):
            row = await execute_ease_apply_application(db, user, ea_cfg, row, selected_cv, UPLOAD_DIR)
        created_rows.append(row)

    if not created_rows and blocked_skipped > 0:
        raise HTTPException(
            status_code=400,
            detail=f"{BLOCKED_PORTAL_MSG} Please open the external link manually to apply.",
        )

    bump_user_sync_revision(user.id)
    return {
        "queued": len(created_rows),
        "blocked_skipped": blocked_skipped,
        "applications": [serialize_ease_apply_application(r) for r in created_rows],
    }


async def approve_ease_apply_app_internal(db: Session, user: User, app_id: int) -> dict:
    ea_cfg = get_or_create_ease_apply_settings(db, user.id)
    _, selected_cv = validate_cv_gate(db, user.id, ea_cfg, require_selected_if_multi=True)
    if not bool(ea_cfg.use_user_email_enabled):
        raise HTTPException(status_code=400, detail=EMAIL_CONSENT_REQUIRED_MSG)

    row = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.id == app_id, EaseApplyApplication.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail=f"Ease Apply application #{app_id} not found.")
    if row.status == "sent":
        raise HTTPException(status_code=400, detail=f"Application #{app_id} was already sent.")
    if row.channel == "blocked_portal" or row.status == "removed_blocked":
        row.channel = "blocked_portal"
        row.status = "removed_blocked"
        row.auto_removed = True
        row.error_reason = f"{BLOCKED_PORTAL_MSG} Auto-removed from active queue."
        db.commit()
        bump_user_sync_revision(user.id)
        raise HTTPException(
            status_code=400,
            detail=f"Cannot submit #{app_id}: {BLOCKED_PORTAL_MSG} Open the external link manually to apply.",
        )
    if int(getattr(row, "retry_count", 0) or 0) >= MAX_EASE_APPLY_RETRIES or row.status == "expired" or bool(getattr(row, "auto_removed", False)):
        row.status = "expired"
        row.auto_removed = True
        db.commit()
        bump_user_sync_revision(user.id)
        raise HTTPException(
            status_code=400,
            detail=f"Retry limit reached ({MAX_EASE_APPLY_RETRIES}/{MAX_EASE_APPLY_RETRIES}) for application #{app_id}. It was automatically removed from the active retry queue.",
        )

    cv_use = (
        db.query(CVProfile).filter(CVProfile.id == row.cv_id, CVProfile.user_id == user.id).first()
        if row.cv_id
        else selected_cv
    ) or selected_cv
    updated = await execute_ease_apply_application(db, user, ea_cfg, row, cv_use, UPLOAD_DIR)
    bump_user_sync_revision(user.id)
    return serialize_ease_apply_application(updated)


async def retry_ease_apply_app_internal(db: Session, user: User, app_id: int) -> dict:
    row = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.id == app_id, EaseApplyApplication.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail=f"Ease Apply application #{app_id} not found.")
    if row.channel == "blocked_portal" or row.status == "removed_blocked":
        row.channel = "blocked_portal"
        row.status = "removed_blocked"
        row.auto_removed = True
        row.error_reason = f"{BLOCKED_PORTAL_MSG} Auto-removed from active retry queue."
        db.commit()
        bump_user_sync_revision(user.id)
        raise HTTPException(
            status_code=400,
            detail=f"Retry blocked for #{app_id}: Indeed/LinkedIn jobs cannot be auto-retried (blocked portal). Please apply manually via the link.",
        )
    if int(getattr(row, "retry_count", 0) or 0) >= MAX_EASE_APPLY_RETRIES or row.status == "expired" or bool(getattr(row, "auto_removed", False)):
        row.status = "expired"
        row.auto_removed = True
        db.commit()
        bump_user_sync_revision(user.id)
        raise HTTPException(
            status_code=400,
            detail=f"Retry limit reached ({MAX_EASE_APPLY_RETRIES}/{MAX_EASE_APPLY_RETRIES}) for #{app_id}. Auto-removed from retry queue.",
        )
    return await approve_ease_apply_app_internal(db, user, app_id)


def delete_ease_apply_app_internal(db: Session, user: User, app_id: int) -> dict:
    row = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.id == app_id, EaseApplyApplication.user_id == user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail=f"Ease Apply application #{app_id} not found.")
    title = row.title
    company = row.company
    db.delete(row)
    db.commit()
    bump_user_sync_revision(user.id)
    return {"ok": True, "deleted_id": app_id, "title": title, "company": company}


def clear_ease_apply_apps_internal(
    db: Session,
    user: User,
    scope: str = "failed",
    confirm: bool = False,
) -> dict:
    sc = str(scope or "failed").strip().lower()
    if sc not in ("failed", "blocked", "all"):
        raise HTTPException(status_code=400, detail="Invalid scope. Use 'failed', 'blocked', or 'all'.")
    if sc == "all" and not bool(confirm):
        raise HTTPException(
            status_code=400,
            detail="Confirmation required to clear the entire Ease Apply queue (pass confirm=true).",
        )

    q = db.query(EaseApplyApplication).filter(EaseApplyApplication.user_id == user.id)
    if sc == "failed":
        q = q.filter(EaseApplyApplication.status.in_(("failed", "expired", "needs_cv")))
    elif sc == "blocked":
        q = q.filter(
            (EaseApplyApplication.channel == "blocked_portal")
            | (EaseApplyApplication.status == "removed_blocked")
        )

    deleted = q.delete(synchronize_session=False)
    db.commit()
    bump_user_sync_revision(user.id)
    return {"ok": True, "scope": sc, "deleted": int(deleted or 0)}


@app.get("/ease-apply")
def read_ease_apply_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ea_cfg = get_or_create_ease_apply_settings(db, current_user.id)
    return serialize_ease_apply_overview(db, current_user, ea_cfg)


@app.put("/ease-apply/settings")
def update_ease_apply_settings_route(
    payload: EaseApplySettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return update_ease_apply_settings_internal(
        db=db,
        user=current_user,
        updates=payload.model_dump(exclude_unset=True),
    )


@app.post("/ease-apply/select-cv")
def select_ease_apply_cv_route(
    payload: EaseApplySelectCVIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return select_ease_apply_cv_internal(db=db, user=current_user, cv_id=payload.cv_id)


@app.post("/ease-apply/queue")
async def queue_ease_apply_route(
    payload: EaseApplyQueueIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ids = list(payload.job_ids or [])
    if payload.job_id and payload.job_id not in ids:
        ids.insert(0, payload.job_id)
    return await queue_ease_apply_jobs_internal(
        db=db,
        user=current_user,
        job_ids=ids,
        cv_id_override=payload.cv_id,
    )


@app.post("/ease-apply/{app_id}/approve", response_model=EaseApplyApplicationOut)
async def approve_ease_apply_route(
    app_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await approve_ease_apply_app_internal(db=db, user=current_user, app_id=app_id)


@app.post("/ease-apply/{app_id}/retry", response_model=EaseApplyApplicationOut)
async def retry_ease_apply_route(
    app_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return await retry_ease_apply_app_internal(db=db, user=current_user, app_id=app_id)


@app.delete("/ease-apply/{app_id}")
def delete_ease_apply_route(
    app_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return delete_ease_apply_app_internal(db=db, user=current_user, app_id=app_id)


@app.post("/ease-apply/clear")
def clear_ease_apply_route(
    payload: EaseApplyClearIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return clear_ease_apply_apps_internal(
        db=db,
        user=current_user,
        scope=payload.scope,
        confirm=payload.confirm,
    )


@app.get("/ease-apply/logs", response_model=List[EaseApplyApplicationOut])
def list_ease_apply_logs_route(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(EaseApplyApplication)
        .filter(EaseApplyApplication.user_id == current_user.id)
        .order_by(EaseApplyApplication.id.desc())
        .limit(100)
        .all()
    )
    return [serialize_ease_apply_application(r) for r in rows]


# =============================================================================
# INBOX — DB-BACKED MESSAGES, ALERTS, UPDATES & IDEMPOTENT EVENT SYNC
# =============================================================================

@app.get("/inbox", response_model=InboxListOut)
def read_inbox_route(
    category: Optional[str] = None,
    q: Optional[str] = None,
    unread_only: bool = False,
    limit: int = 50,
    offset: int = 0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_inbox_messages(
        db=db,
        user=current_user,
        category=category,
        q=q,
        unread_only=unread_only,
        limit=limit,
        offset=offset,
    )


@app.get("/inbox/unread-count", response_model=InboxUnreadCountOut)
def read_inbox_unread_count_route(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    total_any = db.query(InboxMessage.id).filter(InboxMessage.user_id == current_user.id).first()
    if total_any is None:
        sync_inbox_events_for_user(db, current_user)
    counts = get_inbox_counts(db, current_user.id)
    return {"unread_count": counts["unread"], "counts": counts}


@app.post("/inbox/{msg_id}/read", response_model=InboxMessageOut)
def mark_inbox_message_read_route(
    msg_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(InboxMessage)
        .filter(
            InboxMessage.id == msg_id,
            InboxMessage.user_id == current_user.id,
            InboxMessage.is_deleted == False,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Inbox message not found.")
    row.is_read = True
    db.commit()
    db.refresh(row)
    bump_user_sync_revision(current_user.id)
    return _serialize_inbox_item(row)


@app.post("/inbox/{msg_id}/unread", response_model=InboxMessageOut)
def mark_inbox_message_unread_route(
    msg_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(InboxMessage)
        .filter(
            InboxMessage.id == msg_id,
            InboxMessage.user_id == current_user.id,
            InboxMessage.is_deleted == False,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Inbox message not found.")
    row.is_read = False
    db.commit()
    db.refresh(row)
    bump_user_sync_revision(current_user.id)
    return _serialize_inbox_item(row)


@app.delete("/inbox/{msg_id}")
def delete_inbox_message_route(
    msg_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(InboxMessage)
        .filter(
            InboxMessage.id == msg_id,
            InboxMessage.user_id == current_user.id,
            InboxMessage.is_deleted == False,
        )
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Inbox message not found.")
    row.is_deleted = True
    db.commit()
    bump_user_sync_revision(current_user.id)
    counts = get_inbox_counts(db, current_user.id)
    return {"ok": True, "deleted_id": msg_id, "unread_count": counts["unread"], "counts": counts}


@app.post("/inbox/sync-events")
def sync_inbox_events_route(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    res = sync_inbox_events_for_user(db, current_user)
    if res.get("synced", 0) > 0:
        bump_user_sync_revision(current_user.id)
    return res


# =========================================
# SUPPORT EMAIL, LIVE CHAT & NOTIFICATIONS
# =========================================

def _get_support_email() -> str:
    return (os.getenv("SUPPORT_EMAIL") or "aliiqbal1125@gmail.com").strip() or "aliiqbal1125@gmail.com"


def _notify_admins(db: Session, kind: str, title: str, body: str, related_user_id: Optional[int] = None):
    admins = db.query(User).filter(User.role == "admin", User.is_active == True).all()
    for adm in admins:
        db.add(
            AppNotification(
                user_id=adm.id,
                kind=kind,
                title=title[:200],
                body=body[:1000],
                related_user_id=related_user_id,
                is_read=False,
            )
        )
    db.commit()
    for adm in admins:
        try:
            bump_user_sync_revision(adm.id)
        except Exception:
            pass


@app.post("/support/contact")
def submit_support_contact(
    payload: SupportContactIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    import html as _html
    msg_clean = sanitize_inbox_text(payload.message)
    if len(msg_clean) < 3:
        raise HTTPException(status_code=400, detail="Please enter a message (at least 3 characters).")
    cat_clean = sanitize_inbox_text(payload.category or "General")[:80] or "General"
    subj_clean = sanitize_inbox_text(payload.subject or "")[:160] or f"Support Inquiry ({cat_clean})"
    support_email = _get_support_email()

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
      <h2 style="color:#0B4F35;margin-top:0;">JobHunt AI — Support Request</h2>
      <p><strong>From:</strong> {_html.escape(current_user.full_name)} ({_html.escape(current_user.email)})</p>
      <p><strong>Category:</strong> {_html.escape(cat_clean)}</p>
      <p><strong>Subject:</strong> {_html.escape(subj_clean)}</p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
      <p style="white-space:pre-line;color:#1e293b;">{_html.escape(msg_clean)}</p>
    </div>
    """
    sent_ok, provider = send_system_email(
        db=db,
        recipient_email=support_email,
        subject=f"[JobHunt AI Support] {subj_clean}",
        html_body=html_body,
        sender_name="JobHunt AI Support",
    )
    _notify_admins(
        db=db,
        kind="support_ticket",
        title=f"New Support Request: {subj_clean}",
        body=f"{current_user.full_name} ({current_user.email}): {msg_clean[:200]}",
        related_user_id=current_user.id,
    )
    return {
        "ok": True,
        "email_sent": bool(sent_ok),
        "provider": provider,
        "support_email": support_email,
        "message": (
            f"Support message sent to {support_email}."
            if sent_ok
            else f"Support request saved for {support_email} (email delivery is not configured in local dev)."
        ),
    }


@app.post("/support/bug-report")
def submit_bug_report(
    payload: BugReportIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    import html as _html
    msg_clean = sanitize_inbox_text(payload.message)
    if len(msg_clean) < 3:
        raise HTTPException(status_code=400, detail="Please describe the bug (at least 3 characters).")
    page_clean = sanitize_inbox_text(payload.page or "Web Workspace")[:120]
    support_email = _get_support_email()

    html_body = f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:20px;border:1px solid #fecaca;border-radius:12px;">
      <h2 style="color:#dc2626;margin-top:0;">JobHunt AI — Bug Report</h2>
      <p><strong>Reported By:</strong> {_html.escape(current_user.full_name)} ({_html.escape(current_user.email)})</p>
      <p><strong>Section:</strong> {_html.escape(page_clean)}</p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0;" />
      <p style="white-space:pre-line;color:#1e293b;">{_html.escape(msg_clean)}</p>
    </div>
    """
    sent_ok, provider = send_system_email(
        db=db,
        recipient_email=support_email,
        subject=f"[JobHunt AI Bug Report] from {current_user.full_name}",
        html_body=html_body,
        sender_name="JobHunt AI Bug Tracker",
    )
    _notify_admins(
        db=db,
        kind="support_ticket",
        title=f"Bug Report from {current_user.full_name}",
        body=msg_clean[:240],
        related_user_id=current_user.id,
    )
    return {
        "ok": True,
        "email_sent": bool(sent_ok),
        "provider": provider,
        "support_email": support_email,
        "message": (
            f"Bug report emailed to {support_email}. Thank you for helping improve JobHunt AI!"
            if sent_ok
            else f"Bug report saved for {support_email} (email delivery is not configured in local dev)."
        ),
    }


@app.get("/support/chat", response_model=List[SupportChatMessageOut])
def get_user_support_chat(
    mark_read: bool = True,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SupportChatMessage)
        .filter(SupportChatMessage.user_id == current_user.id)
        .order_by(SupportChatMessage.created_at.asc(), SupportChatMessage.id.asc())
        .limit(200)
        .all()
    )
    if mark_read:
        dirty = False
        for r in rows:
            if r.sender_role == "admin" and not r.is_read_by_user:
                r.is_read_by_user = True
                dirty = True
        unread_notifs = (
            db.query(AppNotification)
            .filter(
                AppNotification.user_id == current_user.id,
                AppNotification.kind == "support_chat",
                AppNotification.is_read == False,
            )
            .all()
        )
        for n in unread_notifs:
            n.is_read = True
            dirty = True
        if dirty:
            db.commit()
    return rows


@app.post("/support/chat", response_model=SupportChatMessageOut)
def send_user_support_chat(
    payload: SupportChatSendIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cleaned = sanitize_inbox_text(payload.message)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    msg = SupportChatMessage(
        user_id=current_user.id,
        sender_role="user",
        sender_name=current_user.full_name,
        message_text=cleaned[:2000],
        is_read_by_user=True,
        is_read_by_admin=False,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)

    _notify_admins(
        db=db,
        kind="support_chat",
        title="A user wants to chat with you",
        body=f"{current_user.full_name} ({current_user.email}): {cleaned[:160]}",
        related_user_id=current_user.id,
    )
    return msg


@app.get("/admin/support/chats", response_model=List[AdminChatThreadOut])
def admin_list_support_chats(
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SupportChatMessage)
        .order_by(SupportChatMessage.created_at.desc(), SupportChatMessage.id.desc())
        .all()
    )
    by_user: dict[int, dict] = {}
    for r in rows:
        entry = by_user.get(r.user_id)
        if not entry:
            by_user[r.user_id] = {
                "user_id": r.user_id,
                "last_message": r.message_text,
                "last_sender_role": r.sender_role,
                "last_message_at": r.created_at,
                "unread_count": 1 if (r.sender_role == "user" and not r.is_read_by_admin) else 0,
                "total_messages": 1,
            }
        else:
            entry["total_messages"] += 1
            if r.sender_role == "user" and not r.is_read_by_admin:
                entry["unread_count"] += 1

    if not by_user:
        return []

    users_map = {
        u.id: u
        for u in db.query(User).filter(User.id.in_(list(by_user.keys()))).all()
    }
    threads = []
    for uid, data in by_user.items():
        u = users_map.get(uid)
        threads.append(
            AdminChatThreadOut(
                user_id=uid,
                user_name=u.full_name if u else f"User #{uid}",
                user_email=u.email if u else "",
                last_message=data["last_message"],
                last_sender_role=data["last_sender_role"],
                last_message_at=data["last_message_at"],
                unread_count=data["unread_count"],
                total_messages=data["total_messages"],
            )
        )
    threads.sort(
        key=lambda t: (t.unread_count > 0, t.last_message_at or datetime.min.replace(tzinfo=timezone.utc)),
        reverse=True,
    )
    return threads


@app.get("/admin/support/chats/{target_user_id}", response_model=List[SupportChatMessageOut])
def admin_get_user_chat_thread(
    target_user_id: int,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SupportChatMessage)
        .filter(SupportChatMessage.user_id == target_user_id)
        .order_by(SupportChatMessage.created_at.asc(), SupportChatMessage.id.asc())
        .limit(250)
        .all()
    )
    dirty = False
    for r in rows:
        if r.sender_role == "user" and not r.is_read_by_admin:
            r.is_read_by_admin = True
            dirty = True
    notifs = (
        db.query(AppNotification)
        .filter(
            AppNotification.user_id == admin_user.id,
            AppNotification.kind == "support_chat",
            AppNotification.related_user_id == target_user_id,
            AppNotification.is_read == False,
        )
        .all()
    )
    for n in notifs:
        n.is_read = True
        dirty = True
    if dirty:
        db.commit()
    return rows


@app.post("/admin/support/chats/{target_user_id}", response_model=SupportChatMessageOut)
def admin_reply_support_chat(
    target_user_id: int,
    payload: SupportChatSendIn,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target_user = db.query(User).filter(User.id == target_user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found.")
    cleaned = sanitize_inbox_text(payload.message)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Reply message cannot be empty.")

    msg = SupportChatMessage(
        user_id=target_user_id,
        sender_role="admin",
        sender_name=admin_user.full_name or "JobHunt AI Support",
        message_text=cleaned[:2000],
        is_read_by_user=False,
        is_read_by_admin=True,
    )
    db.add(msg)
    db.add(
        AppNotification(
            user_id=target_user_id,
            kind="support_chat",
            title="Support replied to your chat",
            body=cleaned[:200],
            related_user_id=admin_user.id,
            is_read=False,
        )
    )
    db.commit()
    db.refresh(msg)
    try:
        bump_user_sync_revision(target_user_id)
    except Exception:
        pass
    return msg


@app.get("/notifications")
def list_in_app_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    app_notifs = (
        db.query(AppNotification)
        .filter(AppNotification.user_id == current_user.id)
        .order_by(AppNotification.created_at.desc(), AppNotification.id.desc())
        .limit(30)
        .all()
    )
    inbox_rows = (
        db.query(InboxMessage)
        .filter(
            InboxMessage.user_id == current_user.id,
            InboxMessage.is_deleted == False,
        )
        .order_by(InboxMessage.created_at.desc(), InboxMessage.id.desc())
        .limit(15)
        .all()
    )

    combined = []
    for n in app_notifs:
        combined.append(
            {
                "id": n.id,
                "source_type": "notification",
                "kind": n.kind,
                "title": n.title,
                "body": n.body,
                "related_user_id": n.related_user_id,
                "is_read": bool(n.is_read),
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
        )
    for m in inbox_rows:
        combined.append(
            {
                "id": m.id,
                "source_type": "inbox",
                "kind": "job" if m.category == "alert" else "update",
                "title": f"{m.sender_name}: {m.subject}",
                "body": (m.body_text or "")[:140],
                "related_user_id": None,
                "is_read": bool(m.is_read),
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
        )
    combined.sort(key=lambda item: item["created_at"] or "", reverse=True)
    unread_notif_count = (
        db.query(AppNotification)
        .filter(AppNotification.user_id == current_user.id, AppNotification.is_read == False)
        .count()
    )
    unread_inbox_count = (
        db.query(InboxMessage)
        .filter(
            InboxMessage.user_id == current_user.id,
            InboxMessage.is_deleted == False,
            InboxMessage.is_read == False,
        )
        .count()
    )
    return {
        "items": combined[:35],
        "unread_count": unread_notif_count + unread_inbox_count,
        "unread_support_count": unread_notif_count,
        "unread_inbox_count": unread_inbox_count,
    }


@app.post("/notifications/{notif_id}/read")
def mark_app_notification_read(
    notif_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(AppNotification)
        .filter(AppNotification.id == notif_id, AppNotification.user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Notification not found.")
    row.is_read = True
    db.commit()
    return {"ok": True, "id": notif_id}


@app.post("/notifications/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(AppNotification).filter(
        AppNotification.user_id == current_user.id,
        AppNotification.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.query(InboxMessage).filter(
        InboxMessage.user_id == current_user.id,
        InboxMessage.is_deleted == False,
        InboxMessage.is_read == False,
    ).update({"is_read": True}, synchronize_session=False)
    db.commit()
    return {"ok": True}
