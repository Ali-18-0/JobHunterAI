from pydantic import BaseModel, EmailStr
from typing import Optional, List
from datetime import datetime


# --- Auth & User Schemas ---

class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordConfirm(BaseModel):
    email: str
    otp_code: str
    new_password: str


class UserRegister(BaseModel):
    full_name: str
    email: EmailStr
    password: str


class AccessRequestIn(BaseModel):
    name: Optional[str] = ""
    email: Optional[str] = ""
    note: str


class UserLogin(BaseModel):
    email: EmailStr
    password: str
    portal: str = "user"  # "user" or "admin"


class UserOut(BaseModel):
    id: int
    full_name: str
    email: EmailStr
    role: str
    is_active: bool
    two_fa_enabled: bool = False
    onboarding_completed: bool = False
    onboarding_version: int = 0

    class Config:
        from_attributes = True


class RegisterVerifyOTP(BaseModel):
    email: EmailStr
    otp_code: str


class UserOTPVerify(BaseModel):
    email: EmailStr
    otp_code: str


class AdminOTPVerify(BaseModel):
    email: EmailStr
    otp_code: str


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str


class Toggle2FAIn(BaseModel):
    enabled: bool


class TokenOut(BaseModel):
    access_token: Optional[str] = None
    token_type: str = "bearer"
    user: Optional[UserOut] = None
    requires_2fa: bool = False
    delivery_channels: Optional[str] = None
    message: Optional[str] = None


class AdminActivityEvent(BaseModel):
    type: str
    label: str
    timestamp: Optional[str] = None


class AdminUserOut(BaseModel):
    id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    cv_count: int = 0
    job_count: int = 0
    created_at: Optional[datetime] = None
    last_active_at: Optional[datetime] = None
    total_scans: int = 0
    recent_scans_24h: int = 0
    live_status: str = "Inactive"
    active_tab: Optional[str] = None
    auto_scan_enabled: bool = False
    scan_interval_seconds: int = 0
    last_run_at: Optional[str] = None
    failed_login_attempts: int = 0
    lockout_cycles: int = 0
    locked_until: Optional[datetime] = None
    is_admin_locked: bool = False
    is_temp_locked: bool = False
    activity_history: List[AdminActivityEvent] = []


# --- Settings Schemas ---

class EmailSlotItem(BaseModel):
    email: str = ""
    enabled: bool = True
    locked: bool = False


class SettingsUpdate(BaseModel):
    telegram_bot_token: Optional[str] = None
    telegram_chat_id: Optional[str] = None
    whatsapp_number: Optional[str] = None
    whatsapp_alerts_enabled: Optional[bool] = None
    email_enabled: Optional[bool] = None
    smtp_email: Optional[str] = None
    smtp_app_password: Optional[str] = None
    recipient_emails: Optional[str] = None
    recipient_email_slots: Optional[List[EmailSlotItem]] = None
    ai_enabled: Optional[bool] = None
    ai_provider: Optional[str] = None
    ai_api_key: Optional[str] = None
    ai_model: Optional[str] = None
    enable_global_apis: Optional[bool] = None
    enable_jsearch: Optional[bool] = None
    enable_ai_web_search: Optional[bool] = None
    ai_web_search_api_key: Optional[str] = None
    enable_llm_web_search: Optional[bool] = None
    enable_jobspy_public: Optional[bool] = None
    web_search_api_key: Optional[str] = None
    jsearch_api_key: Optional[str] = None
    jsearch_queries: Optional[str] = None
    enable_linkedin_public: Optional[bool] = None
    active_filter_block: Optional[str] = None
    it_selected_options: Optional[List[str]] = None
    it_city: Optional[str] = None
    non_it_selected_field: Optional[str] = None
    non_it_custom_field: Optional[str] = None
    non_it_effective_field: Optional[str] = None
    non_it_city: Optional[str] = None
    non_it_role_levels: Optional[List[str]] = None
    ai_search_filter_enabled: Optional[bool] = None
    results_per_source: Optional[int] = None
    include_regular_jobs: Optional[bool] = None
    include_internships_trainee: Optional[bool] = None
    paid_internships_only: Optional[bool] = None
    karachi_freshers_interns_only: Optional[bool] = None
    karachi_it_jobs_only: Optional[bool] = None
    min_match_score: Optional[float] = None
    auto_search_enabled: Optional[bool] = None
    auto_scan_preset: Optional[str] = None  # "off" | "5h" | "8h" | "12h" | "1d"
    scan_interval_seconds: Optional[int] = None
    search_interval_hours: Optional[int] = None


class SettingsOut(BaseModel):
    telegram_bot_token: str
    telegram_chat_id: str
    telegram_disabled: bool = True
    telegram_status_message: str = "Currently unavailable in Pakistan — Coming Soon (Work in Progress)"
    whatsapp_number: str = ""
    whatsapp_alerts_enabled: bool = False
    whatsapp_daily_used: int = 0
    whatsapp_daily_limit: int = 4
    whatsapp_daily_remaining: int = 4
    whatsapp_quota_resets_at: Optional[str] = None
    email_enabled: bool
    smtp_email: str
    smtp_app_password: str
    recipient_emails: str
    recipient_email_slots: List[EmailSlotItem] = []
    ai_enabled: bool = False
    ai_provider: str = "gemini"
    ai_api_key: str = ""
    ai_model: str = "gemini-2.5-flash"
    enable_global_apis: bool = False
    enable_jsearch: bool
    enable_ai_web_search: bool = False
    ai_web_search_api_key: str = ""
    enable_llm_web_search: bool = False
    enable_jobspy_public: bool = True
    web_search_api_key: str = ""
    jsearch_api_key: str
    jsearch_queries: str
    enable_linkedin_public: bool = True
    active_filter_block: str = "it"
    it_selected_options: List[str] = ["it_all_jobs"]
    it_city: str = "Overall Pakistan"
    non_it_selected_field: str = "Electrical Engineering"
    non_it_custom_field: str = ""
    non_it_effective_field: str = "Electrical Engineering"
    non_it_city: str = "Overall Pakistan"
    non_it_role_levels: List[str] = ["regular", "freshers_internships"]
    ai_search_filter_enabled: bool = True
    results_per_source: int = 25
    include_regular_jobs: bool
    include_internships_trainee: bool
    paid_internships_only: bool
    karachi_freshers_interns_only: bool = False
    karachi_it_jobs_only: bool = False
    min_match_score: float
    auto_search_enabled: bool = False
    auto_scan_enabled: bool = False
    auto_scan_preset: str = "off"
    search_interval_hours: int = 0
    auto_scan_interval_hours: int = 0
    scan_interval_seconds: int = 0
    last_run_at: Optional[str] = None
    next_run_at: Optional[str] = None
    next_scan_at: Optional[str] = None

    class Config:
        from_attributes = True


# --- CV & Job Schemas ---

class CVOut(BaseModel):
    id: int
    name: str
    filename: str
    extracted_skills: str
    experience_level: Optional[str] = "Fresher / Entry-Level"
    ai_summary: Optional[str] = ""
    ai_search_queries: Optional[str] = ""
    target_role: str
    is_active: bool
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class JobOut(BaseModel):
    id: int
    source: str
    source_job_id: str
    title: str
    company: str
    location: Optional[str] = None
    work_mode: str
    job_type: str
    stipend_status: str
    category: str
    is_fresher_friendly: bool
    description: Optional[str] = None
    apply_url: str
    posted_at: Optional[str] = None
    deadline: Optional[str] = None
    match_score: float = 0.0
    best_cv_name: Optional[str] = None
    match_reason: Optional[str] = None
    missing_skills: Optional[str] = None
    is_active: bool
    notified: bool
    status: str
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class TelegramTest(BaseModel):
    message: str = "JobHunter AI test notification!"


class AITestIn(BaseModel):
    ai_provider: str = "gemini"
    ai_api_key: str = ""
    ai_model: Optional[str] = None
