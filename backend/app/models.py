from sqlalchemy import Column, Integer, String, Text, Boolean, Float, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.sql import func
from .database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(150), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), default="user")  # "admin" or "user"
    is_active = Column(Boolean, default=True)
    two_fa_enabled = Column(Boolean, default=False)
    failed_login_attempts = Column(Integer, default=0, nullable=False)
    lockout_cycles = Column(Integer, default=0, nullable=False)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    is_admin_locked = Column(Boolean, default=False, nullable=False)
    whatsapp_number = Column(String(40), nullable=True)
    whatsapp_alerts_enabled = Column(Boolean, default=False, nullable=False)
    whatsapp_daily_count = Column(Integer, default=0, nullable=False)
    whatsapp_daily_date = Column(String(20), nullable=True)
    wa_last_seen_available = Column(Boolean, default=True, nullable=False)
    wa_back_online_notice_pending = Column(Boolean, default=False, nullable=False)
    whatsapp_welcome_sent_number = Column(String(40), nullable=True)
    last_scan_at = Column(DateTime(timezone=True), nullable=True)
    profile_updated_at = Column(DateTime(timezone=True), nullable=True)
    cumulative_usage_seconds = Column(Integer, default=0, nullable=False)
    feedback_30h_prompted = Column(Boolean, default=False, nullable=False)
    feedback_30h_submitted = Column(Boolean, default=False, nullable=False)
    feedback_30h_rating = Column(String(40), nullable=True)
    feedback_30h_comment = Column(Text, nullable=True)
    feedback_30h_submitted_at = Column(DateTime(timezone=True), nullable=True)
    onboarding_completed = Column(Boolean, default=False, nullable=False)
    onboarding_version = Column(Integer, default=0, nullable=False)
    onboarding_completed_at = Column(DateTime(timezone=True), nullable=True)
    last_active_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class AppSettings(Base):
    __tablename__ = "app_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)

    telegram_bot_token = Column(String(255), default="")
    telegram_chat_id = Column(String(255), default="")

    # Email Notification Settings
    email_enabled = Column(Boolean, default=False)
    smtp_email = Column(String(255), default="")
    smtp_app_password = Column(String(255), default="")
    recipient_emails = Column(Text, default="")
    recipient_email_slots = Column(Text, default="[]")

    # AI LLM Intelligence Settings (Stage 1)
    ai_enabled = Column(Boolean, default=False)
    ai_provider = Column(String(50), default="gemini")  # "gemini" or "groq"
    ai_api_key = Column(String(255), default="")
    ai_model = Column(String(100), default="gemini-2.5-flash")

    # Job Source Toggles & Keys
    enable_global_apis = Column(Boolean, default=False)
    enable_linkedin_public = Column(Boolean, default=True)
    enable_jsearch = Column(Boolean, default=False)
    enable_ai_web_search = Column(Boolean, default=False)
    ai_web_search_api_key = Column(String(255), default="")
    enable_llm_web_search = Column(Boolean, default=False)
    enable_jobspy_public = Column(Boolean, default=True)
    web_search_api_key = Column(String(255), default="")
    jsearch_api_key = Column(String(255), default="")
    jsearch_queries = Column(Text, default="Software Quality Assurance Karachi, Software Engineer Intern Karachi, IT Trainee Karachi")

    # Mutually Exclusive IT vs Non-IT Filter Blocks & AI Search Filter
    active_filter_block = Column(String(20), default="it")  # "it" or "non_it"
    it_selected_options = Column(Text, default='["it_all_jobs"]')  # JSON list (min 1, max 2)
    it_city = Column(String(100), default="Overall Pakistan")

    non_it_selected_field = Column(String(150), default="Electrical Engineering")
    non_it_custom_field = Column(String(150), default="")
    non_it_effective_field = Column(String(150), default="Electrical Engineering")
    non_it_city = Column(String(100), default="Overall Pakistan")
    non_it_role_levels = Column(Text, default='["regular", "freshers_internships"]')  # JSON list

    ai_search_filter_enabled = Column(Boolean, default=True)
    results_per_source = Column(Integer, default=25)

    # Job Category Filters (Synced with IT / Non-IT blocks)
    include_regular_jobs = Column(Boolean, default=True)
    include_internships_trainee = Column(Boolean, default=True)
    paid_internships_only = Column(Boolean, default=False)
    karachi_freshers_interns_only = Column(Boolean, default=False)
    karachi_it_jobs_only = Column(Boolean, default=False)

    min_match_score = Column(Float, default=45.0)
    auto_search_enabled = Column(Boolean, default=False)
    search_interval_hours = Column(Integer, default=0)
    scan_interval_seconds = Column(Integer, default=0)
    last_run_at = Column(String(100), nullable=True)
    next_run_at = Column(String(100), nullable=True)


class AgentLog(Base):
    __tablename__ = "agent_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    run_id = Column(String(64), nullable=True, index=True)
    source_tag = Column(String(120), nullable=True, index=True)
    level = Column(String(20), default="INFO")
    message = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class CVProfile(Base):
    __tablename__ = "cvs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    filename = Column(String(255), nullable=False)
    raw_text = Column(Text, nullable=False)
    extracted_skills = Column(Text, default="")
    experience_level = Column(String(100), default="Fresher / Entry-Level")
    ai_summary = Column(Text, default="")
    ai_search_queries = Column(Text, default="")
    structured_analysis = Column(Text, default="")
    target_role = Column(String(150), default="General IT")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Job(Base):
    __tablename__ = "jobs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source = Column(String(50), nullable=False, index=True)
    source_job_id = Column(String(255), nullable=False, index=True)
    title = Column(String(255), nullable=False, index=True)
    company = Column(String(255), nullable=False, index=True)
    location = Column(String(255), nullable=True)
    work_mode = Column(String(50), default="Unknown")
    job_type = Column(String(50), default="Full-time")
    stipend_status = Column(String(50), default="Not specified")
    category = Column(String(100), default="Software / IT")
    is_fresher_friendly = Column(Boolean, default=False)
    description = Column(Text, nullable=True)
    apply_url = Column(String(1000), nullable=False)
    posted_at = Column(String(100), nullable=True)
    deadline = Column(String(100), nullable=True)

    match_score = Column(Float, default=0.0)
    best_cv_name = Column(String(255), nullable=True)
    match_reason = Column(Text, nullable=True)
    missing_skills = Column(Text, nullable=True)

    is_active = Column(Boolean, default=True)
    notified = Column(Boolean, default=False)
    status = Column(String(50), default="new")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("user_id", "source", "source_job_id", name="uq_user_source_job_id"),
    )


class EaseApplySettings(Base):
    __tablename__ = "ease_apply_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    enabled = Column(Boolean, default=False, nullable=False)
    use_user_email_enabled = Column(Boolean, default=False, nullable=False)
    selected_cv_id = Column(Integer, ForeignKey("cvs.id", ondelete="SET NULL"), nullable=True)
    mode = Column(String(20), default="approval", nullable=False)  # "approval" | "auto"
    daily_cap = Column(Integer, default=10, nullable=False)
    playwright_fallback_enabled = Column(Boolean, default=False, nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class EaseApplyApplication(Base):
    __tablename__ = "ease_apply_applications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    normalized_url = Column(String(1000), nullable=False, index=True)
    company = Column(String(255), nullable=False, index=True)
    title = Column(String(255), nullable=False, index=True)
    cv_id = Column(Integer, ForeignKey("cvs.id", ondelete="SET NULL"), nullable=True)
    channel = Column(String(30), default="http_form", nullable=False)  # "gmail" | "http_form" | "playwright" | "blocked_portal"
    status = Column(String(30), default="pending_approval", nullable=False)  # "pending_approval" | "sent" | "failed" | "duplicate" | "needs_cv" | "expired" | "removed_blocked"
    retry_count = Column(Integer, default=0, nullable=False)
    auto_removed = Column(Boolean, default=False, nullable=False)
    error_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    sent_at = Column(DateTime(timezone=True), nullable=True)


class InboxMessage(Base):
    __tablename__ = "inbox_messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_key = Column(String(200), nullable=True, index=True)
    category = Column(String(30), default="message", nullable=False, index=True)  # "message" | "alert" | "update"
    sender_name = Column(String(255), nullable=False)
    sender_email = Column(String(255), nullable=True)
    company = Column(String(255), nullable=True)
    role_title = Column(String(255), nullable=True)
    subject = Column(String(500), nullable=False)
    body_text = Column(Text, nullable=False)
    status_badge = Column(String(40), default="Received", nullable=False)  # "Received" | "Under Review" | "Interview" | "Alert"
    applied_on = Column(String(100), nullable=True)
    job_id = Column(Integer, ForeignKey("jobs.id", ondelete="SET NULL"), nullable=True, index=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    is_deleted = Column(Boolean, default=False, nullable=False, index=True)
    source = Column(String(30), default="system", nullable=False)  # "ease_apply" | "whatsapp" | "gmail" | "system"
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class SupportChatMessage(Base):
    __tablename__ = "support_chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_role = Column(String(20), default="user", nullable=False)  # "user" | "admin"
    sender_name = Column(String(150), nullable=False)
    message_text = Column(Text, nullable=False)
    is_read_by_user = Column(Boolean, default=False, nullable=False)
    is_read_by_admin = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)


class AppNotification(Base):
    __tablename__ = "app_notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = Column(String(40), default="system", nullable=False)  # "support_chat" | "job" | "support_ticket" | "system"
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    related_user_id = Column(Integer, nullable=True)
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), index=True)

