import { useEffect, useRef, useState } from "react";
import {
  registerUser,
  fetchRegistrationStatus,
  submitAccessRequest,
  verifyRegisterOTP,
  loginUser,
  verifyUserOTP,
  verifyAdminOTP,
  requestForgotPassword,
  confirmResetPassword,
  fetchCurrentUser,
  sendHeartbeat,
  sendAwayBeacon,
  changePassword,
  toggleUser2FA,
  fetchAdminStats,
  fetchAdminUsers,
  toggleAdminUser,
  unlockAdminUser,
  deleteAdminUser,
  fetchStats,
  fetchJobs,
  fetchGroupedJobs,
  clearAllJobs,
  updateJobStatus,
  generateJobApplication,
  fetchCVs,
  uploadCV,
  reanalyzeCV,
  activateCV,
  atsCheckCV,
  deleteCV,
  fetchSettings,
  updateSettings,
  testTelegram,
  testEmail,
  fetchWhatsAppAvailability,
  ackWhatsAppBackOnline,
  fetchSyncRevision,
  testAI,
  testJSearch,
  testGeminiGrounding,
  runAgentNow,
  fetchAgentLogs,
  clearAgentLogs,
  submitFeedbackMilestone,
  fetchInboxUnreadCount,
} from "./api";
import { formatWebExecutionLog } from "./utils/executionLogFormatter";
import WebAmbientBackdrop from "./components/WebAmbientBackdrop";
import RoyalGreenAuthBackdrop from "./components/RoyalGreenAuthBackdrop";
import OnboardingWizard from "./components/OnboardingWizard";
import RecipientEmailsInput from "./components/RecipientEmailsInput";
import EaseApplySection from "./components/EaseApplySection";
import EaseApplyAnalytics from "./components/EaseApplyAnalytics";
import InboxWorkspace from "./components/InboxWorkspace";
import AccountSettingsWorkspace from "./components/AccountSettingsWorkspace";
import DownloadAppWorkspace from "./components/DownloadAppWorkspace";
import AdminLiveChatPanel from "./components/AdminLiveChatPanel";
import NotificationBellMenu from "./components/NotificationBellMenu";
import LandingPage from "./components/LandingPage";
import CVWorkspace from "./components/CVWorkspace";
import JobListWorkspace from "./components/JobListWorkspace";
import DashboardWorkspace from "./components/DashboardWorkspace";
import ScanHistoryWorkspace from "./components/ScanHistoryWorkspace";
import { getEligibilityBadgeClasses, getJobApplyEligibility } from "./utils/easeApplyBadge";
import {
  Briefcase,
  LayoutDashboard,
  MessageCircle,
  Search,
  FileText,
  Send,
  RefreshCw,
  ExternalLink,
  Bookmark,
  CheckCircle,
  Trash2,
  Upload,
  Settings,
  Activity,
  GraduationCap,
  Play,
  Mail,
  Key,
  Layers,
  AlertTriangle,
  LogOut,
  Shield,
  Users,
  UserPlus,
  LogIn,
  Ban,
  UserCheck,
  ArrowLeft,
  UserCog,
  ShieldCheck,
  Eye,
  EyeOff,
  Check,
  Circle,
  Sparkles,
  TrendingUp,
  Award,
  FolderCheck,
  Timer,
  Bot,
  X,
  MapPin,
  Building2,
  Cpu,
  Compass,
  Zap,
  ChevronDown,
  ChevronRight,
  Menu,
  Lock,
  Unlock,
  BarChart3,
  Inbox,
  Bell,
  Smartphone,
} from "lucide-react";

const VALID_TABS = [
  "admin",
  "dashboard",
  "cvs",
  "jobs",
  "ease-apply",
  "analytics",
  "inbox",
  "ai",
  "email",
  "whatsapp",
  "logs",
  "download-app",
  "account",
  "settings",
];

function normalizeTab(tabName) {
  if (tabName === "settings" || tabName === "sources") return "ai";
  if (tabName === "whatsapp" || tabName === "alerts") return "email";
  if (tabName === "history") return "logs";
  return tabName;
}

function getSavedTabKey(userObj) {
  return userObj?.id ? `jobhunter_active_tab_${userObj.id}` : "jobhunter_active_tab";
}

function readHashTab() {
  try {
    const hash = window.location.hash || "";
    const m = hash.match(/^#tab=([a-z0-9_-]+)$/i);
    return m ? normalizeTab(m[1].toLowerCase()) : null;
  } catch {
    return null;
  }
}

function resolveRestoredTab(userObj) {
  const defaultTab = userObj?.role === "admin" ? "admin" : "dashboard";
  const isAllowed = (t) =>
    Boolean(t && VALID_TABS.includes(t) && (t !== "admin" || userObj?.role === "admin"));
  const hashTab = readHashTab();
  if (isAllowed(hashTab)) return normalizeTab(hashTab);
  try {
    const stored = normalizeTab(localStorage.getItem(getSavedTabKey(userObj)));
    if (isAllowed(stored)) return stored;
  } catch {
    // ignore storage errors
  }
  return defaultTab;
}

const JSEARCH_GUIDE_VIDEO_URL = "https://www.youtube.com/watch?v=uCwRDikF630";
const LLM_GUIDE_VIDEO_URL = "https://www.youtube.com/watch?v=uCwRDikF630";
const TAVILY_GUIDE_VIDEO_URL = "";
const JSEARCH_QUOTA_EXCEEDED_MSG =
  "Your JSearch RapidAPI limit is over. Use another API key, upgrade your subscription to increase your limit, or wait for your next reset (resets after a month).";

function toYouTubeEmbedUrl(rawUrl = "") {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    let videoId = "";
    if (host === "youtu.be") {
      videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
    } else if (host.includes("youtube.com")) {
      if (parsed.pathname.startsWith("/embed/")) {
        videoId = parsed.pathname.split("/embed/")[1]?.split("/")[0] || "";
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/shorts/")[1]?.split("/")[0] || "";
      } else {
        videoId = parsed.searchParams.get("v") || "";
      }
    }
    if (videoId) {
      return `https://www.youtube.com/embed/${videoId}`;
    }
  } catch {
    // Fallback to raw URL if not a standard URL string
  }
  return trimmed;
}

const INTERVAL_OPTIONS = [
  { label: "Off", preset: "off", seconds: 0 },
  { label: "5 hours", preset: "5h", seconds: 18000 },
  { label: "8 hours", preset: "8h", seconds: 28800 },
  { label: "12 hours", preset: "12h", seconds: 43200 },
  { label: "1 day", preset: "1d", seconds: 86400 },
];
const VALID_ACTIVE_INTERVALS = [18000, 28800, 43200, 86400];

function computeRemainingSecondsFromIso(isoStr) {
  if (!isoStr || typeof isoStr !== "string") return null;
  const targetMs = Date.parse(isoStr);
  if (!Number.isFinite(targetMs)) return null;
  return Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
}

function getAvatarStorageKey(userObj) {
  if (!userObj) return "jobhunter_avatar_guest";
  return `jobhunter_avatar_${userObj.id || userObj.email || "user"}`;
}

function loadStoredAvatar(userObj) {
  try {
    return localStorage.getItem(getAvatarStorageKey(userObj)) || "";
  } catch {
    return "";
  }
}

function UserAvatar({ user, src, size = "md" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isAdmin = user?.role === "admin";
  const initial = user?.full_name?.charAt(0)?.toUpperCase() || "U";
  const sizeClass =
    size === "lg"
      ? "w-14 h-14 text-xl rounded-2xl"
      : size === "sm"
      ? "w-8 h-8 text-xs rounded-lg"
      : "w-9 h-9 text-sm rounded-xl";

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={user?.full_name || "Profile"}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} object-cover border shrink-0 ${
          isAdmin ? "border-amber-400/50" : "border-indigo-400/40"
        }`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex items-center justify-center font-extrabold shrink-0 border ${
        isAdmin
          ? "bg-amber-500/15 text-amber-300 border-amber-400/40"
          : "bg-indigo-500/15 text-indigo-300 border-indigo-400/35"
      }`}
    >
      {initial}
    </div>
  );
}

function RevealJobCard({ index, children }) {
  const cardRef = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = cardRef.current;
    if (!el || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      Promise.resolve().then(() => setVisible(true));
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { rootMargin: "60px 0px", threshold: 0.04 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  const delayMs = Math.min(index % 8, 5) * 45;
  return (
    <div
      ref={cardRef}
      style={{ transitionDelay: visible ? `${delayMs}ms` : "0ms" }}
      className={`job-reveal-card ${visible ? "is-visible" : ""}`}
    >
      {children}
    </div>
  );
}

function ProgressiveJobList({ jobs, renderJob }) {
  const PAGE_SIZE = 12;
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef(null);
  const hasMore = visibleCount < jobs.length;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, jobs.length));
        }
      },
      { rootMargin: "220px 0px" }
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [hasMore, jobs.length]);

  const slice = jobs.slice(0, visibleCount);
  return (
    <div className="space-y-3.5 sm:space-y-4">
      {slice.map((job, idx) => (
        <RevealJobCard key={job.id} index={idx}>
          {renderJob(job)}
        </RevealJobCard>
      ))}
      {hasMore && (
        <div ref={sentinelRef} className="space-y-3 pt-1" aria-hidden="true">
          <div className="h-24 rounded-2xl bg-slate-900/80 border border-slate-800/90 animate-pulse" />
          <div className="h-24 rounded-2xl bg-slate-900/60 border border-slate-800/70 animate-pulse" />
        </div>
      )}
    </div>
  );
}

const CITY_OPTIONS = [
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
];

const NON_IT_TOP_FIELDS = [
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
];

const IT_OPTION_KEYS = [
  {
    key: "it_all_jobs",
    label: "All IT/CS jobs regular internship, trainee, and unpaid",
    desc: "All computer science & IT jobs including regular roles, trainees, and paid/unpaid internships.",
    disabled: false,
  },
  {
    key: "it_internships_freshers",
    label: "IT internship freshies only",
    desc: "Entry-level, fresh graduate, trainee, and internship opportunities in IT & CS.",
    disabled: false,
  },
  {
    key: "it_global_remote",
    label: "Global (Worldwide Remote)",
    desc: "Worldwide remote IT & Computer Science roles across global companies.",
    disabled: false,
  },
  {
    key: "it_worldwide_by_country",
    label: "Worldwide IT Jobs by Country",
    desc: "Apply to worldwide IT jobs according to country selection (coming soon).",
    disabled: true,
    comingSoon: true,
  },
];

const ACTIVE_IT_OPTION_KEYS = ["it_all_jobs", "it_internships_freshers", "it_global_remote"];

const AI_MODEL_OPTIONS = {
  groq: [
    { label: "Auto-Select Best Live Groq Model (Recommended)", value: "auto" },
    { label: "Llama 4 Scout 17B", value: "meta-llama/llama-4-scout-17b-16e-instruct" },
    { label: "Qwen 3 32B", value: "qwen/qwen3-32b" },
  ],
  gemini: [
    { label: "Auto-Select Best Live Gemini Model (Recommended)", value: "auto" },
    { label: "Gemini 2.5 Flash", value: "gemini-2.5-flash" },
    { label: "Gemini 2.0 Flash", value: "gemini-2.0-flash" },
  ],
  openrouter: [
    { label: "Auto-Select Best Free OpenRouter Model (Recommended)", value: "auto" },
    { label: "Llama 3.3 70B Instruct (:free)", value: "meta-llama/llama-3.3-70b-instruct:free" },
    { label: "DeepSeek R1 (:free)", value: "deepseek/deepseek-r1-0528:free" },
    { label: "Gemma 3 27B (:free)", value: "google/gemma-3-27b-it:free" },
  ],
  nvidia: [
    { label: "Auto-Select Best Live NVIDIA NIM Model (Recommended)", value: "auto" },
    { label: "Llama 3.3 70B Instruct", value: "meta/llama-3.3-70b-instruct" },
    { label: "DeepSeek R1", value: "deepseek-ai/deepseek-r1" },
    { label: "Nemotron 70B Instruct", value: "nvidia/llama-3.1-nemotron-70b-instruct" },
  ],
  ollama: [
    { label: "Auto-Detect Installed Local Model (Recommended)", value: "auto" },
    { label: "Llama 3.2 3B (Fast on 4GB GPU)", value: "llama3.2:3b" },
    { label: "Qwen 2.5 3B (Great for JSON)", value: "qwen2.5:3b" },
    { label: "Llama 3.1 8B", value: "llama3.1:8b" },
  ],
};

function normalizeSettingsState(cfg = {}) {
  const activeBlock = cfg.active_filter_block === "non_it" ? "non_it" : "it";

  let itSelected = Array.isArray(cfg.it_selected_options)
    ? cfg.it_selected_options.filter((k) => ACTIVE_IT_OPTION_KEYS.includes(k))
    : [];
  if (itSelected.length === 0) {
    if (cfg.include_internships_trainee && !cfg.include_regular_jobs) {
      itSelected = ["it_internships_freshers"];
    } else {
      itSelected = ["it_all_jobs"];
    }
  }
  itSelected = itSelected.slice(0, 1);

  let nonItLevels = Array.isArray(cfg.non_it_role_levels) ? [...cfg.non_it_role_levels] : [];
  if (nonItLevels.length === 0) {
    if (cfg.include_regular_jobs) nonItLevels.push("regular");
    if (cfg.include_internships_trainee) nonItLevels.push("freshers_internships");
    if (nonItLevels.length === 0) nonItLevels = ["regular", "freshers_internships"];
  }
  nonItLevels = nonItLevels.slice(0, 2);

  const selectedField =
    cfg.non_it_selected_field && NON_IT_TOP_FIELDS.includes(cfg.non_it_selected_field)
      ? cfg.non_it_selected_field
      : NON_IT_TOP_FIELDS[0];

  return {
    ...cfg,
    active_filter_block: activeBlock,
    it_selected_options: itSelected,
    it_city: cfg.it_city || "Overall Pakistan",
    non_it_selected_field: selectedField,
    non_it_custom_field: cfg.non_it_custom_field || "",
    non_it_city: cfg.non_it_city || "Overall Pakistan",
    non_it_role_levels: nonItLevels,
    ai_search_filter_enabled:
      cfg.ai_search_filter_enabled !== undefined
        ? Boolean(cfg.ai_search_filter_enabled)
        : Boolean(cfg.ai_enabled),
    karachi_freshers_interns_only: Boolean(cfg.karachi_freshers_interns_only),
    karachi_it_jobs_only: Boolean(cfg.karachi_it_jobs_only),
    enable_global_apis: false,
    enable_ai_web_search: Boolean(cfg.enable_ai_web_search),
    ai_web_search_api_key: cfg.ai_web_search_api_key || "",
    enable_llm_web_search: Boolean(cfg.enable_llm_web_search),
    enable_jobspy_public: Boolean(cfg.enable_jobspy_public),
    web_search_api_key: cfg.web_search_api_key || "",
  };
}

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

const SHORT_DATE_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function parseSafeDate(rawVal) {
  if (!rawVal) return null;
  const str = String(rawVal).trim();
  if (!str) return null;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const yr = parsed.getFullYear();
  if (yr < 2000 || yr > 2100) return null;
  return parsed;
}

function getPostedDateLabel(job) {
  const raw = job?.posted_at || job?.date_posted || "";
  const cleaned = String(raw).trim();
  if (cleaned) {
    const relMatch = cleaned.match(/^(\d+)\s*(d|day|days|h|hr|hrs|hour|hours|w|wk|week|weeks)\s*ago$/i);
    if (relMatch) {
      const unit = relMatch[2].toLowerCase().charAt(0);
      return `Posted: ${relMatch[1]}${unit} ago`;
    }
    const dt = parseSafeDate(cleaned);
    if (dt) {
      return `Posted: ${SHORT_DATE_FMT.format(dt)}`;
    }
    if (cleaned.length <= 28) {
      return `Posted: ${cleaned}`;
    }
  }
  const desc = String(job?.description || "");
  if (desc) {
    const mRel = desc.match(/\bposted\s+(\d+\s*(?:days?|hours?|weeks?)\s*ago)\b/i);
    if (mRel) {
      const compact = mRel[1].replace(/\s*days?/i, "d").replace(/\s*hours?/i, "h").replace(/\s*weeks?/i, "w");
      return `Posted: ${compact}`;
    }
    const mDate = desc.match(
      /\bposted(?:\s+on)?\s*[:-]?\s*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2})\b/i
    );
    if (mDate) {
      const dt = parseSafeDate(mDate[1]);
      if (dt) return `Posted: ${SHORT_DATE_FMT.format(dt)}`;
    }
  }
  return null;
}

function getDeadlineInfo(job) {
  let raw = job?.deadline || job?.expiration_datetime_utc || "";
  if (!raw && job?.description) {
    const m = String(job.description).match(
      /\b(?:deadline|apply\s+by|last\s+date(?:\s+to\s+apply)?|due\s+date|closing\s+date)\s*[:-]?\s*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/i
    );
    if (m) raw = m[1];
  }
  const dt = parseSafeDate(raw);
  if (!dt) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dueStart = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const daysLeft = Math.round((dueStart - todayStart) / 86400000);
  const dateStr = SHORT_DATE_FMT.format(dt);
  if (daysLeft > 1) return { label: `Due: ${dateStr} (${daysLeft} days left)`, urgent: daysLeft <= 3, expired: false };
  if (daysLeft === 1) return { label: `Due: ${dateStr} (1 day left)`, urgent: true, expired: false };
  if (daysLeft === 0) return { label: `Due: ${dateStr} (Due today)`, urgent: true, expired: false };
  return { label: `Due: ${dateStr} (Expired)`, urgent: false, expired: true };
}

function getApplicantsLabel(job) {
  const raw = job?.applicants_count ?? job?.num_applicants ?? job?.applicants;
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const num = Number(str);
  if (!Number.isNaN(num)) {
    if (num <= 0) return null;
    return `${num} ${num === 1 ? "applicant" : "applicants"}`;
  }
  if (/^\d+\+?$/.test(str)) {
    return `${str} applicants`;
  }
  return null;
}

function evaluatePasswordRules(pwd = "") {
  const rules = [
    {
      id: "length",
      label: "Minimum 12 characters long (12-16+ recommended)",
      passed: pwd.length >= 12,
    },
    {
      id: "uppercase",
      label: "At least 1 uppercase capital letter (A-Z)",
      passed: /[A-Z]/.test(pwd),
    },
    {
      id: "number",
      label: "At least 1 numeric digit (0-9)",
      passed: /[0-9]/.test(pwd),
    },
    {
      id: "special",
      label: "At least 1 special symbol (@, #, ., $, !, %, &, *)",
      passed: /[^A-Za-z0-9]/.test(pwd),
    },
  ];
  const isValid = rules.every((r) => r.passed);
  return { rules, isValid };
}

function PasswordStrengthChecklist({ password }) {
  const { rules, isValid } = evaluatePasswordRules(password);

  return (
    <div className="mt-3 p-3.5 sm:p-4 rounded-2xl bg-[#0f172a] border border-white/10 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
          Security Requirements
        </span>
        <span
          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
            isValid
              ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/35"
              : "bg-amber-500/20 text-amber-300 border-amber-400/35"
          }`}
        >
          {isValid ? "Ready to Submit" : `${rules.filter((r) => r.passed).length}/4 Met`}
        </span>
      </div>
      <ul className="space-y-2">
        {rules.map((rule) => (
          <li
            key={rule.id}
            className={`flex items-start sm:items-center gap-2.5 text-xs sm:text-sm font-medium transition-colors ${
              rule.passed ? "text-emerald-300 font-semibold" : "text-slate-300"
            }`}
          >
            {rule.passed ? (
              <span className="w-5 h-5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <Check size={12} strokeWidth={3} />
              </span>
            ) : (
              <Circle size={18} className="text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HoldPasswordInput({
  value,
  onChange,
  placeholder,
  required = true,
  minLength = 6,
  className = "w-full border border-slate-300 rounded-xl pl-4 pr-11 py-3 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500",
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        type={visible ? "text" : "password"}
        required={required}
        minLength={minLength}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        className={className}
      />
      <button
        type="button"
        title={visible ? "Hide password" : "Show password"}
        aria-label={visible ? "Hide password" : "Show password"}
        onClick={() => setVisible((v) => !v)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600 focus:outline-none select-none p-1.5 cursor-pointer"
      >
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </div>
  );
}

function BrandLogoMark({ isAdmin = false, size = "md" }) {
  const dims =
    size === "lg"
      ? "w-12 h-12 sm:w-16 sm:h-16 rounded-2xl"
      : "w-10 h-10 sm:w-11 sm:h-11 rounded-xl";
  const iconDims =
    size === "lg" ? "w-7 h-7 sm:w-9 sm:h-9" : "w-5 h-5 sm:w-6 sm:h-6";
  return (
    <div
      className={`${dims} flex items-center justify-center shadow-lg border border-white/15 shrink-0 transition-all duration-500 ${
        isAdmin
          ? "bg-gradient-to-tr from-amber-600 to-orange-500"
          : "bg-gradient-to-tr from-indigo-600 to-sky-500"
      }`}
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        className={`${iconDims} text-white`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="4" y="10" width="28" height="20" rx="4" stroke="currentColor" strokeWidth="2.6" />
        <path
          d="M13 10V7.5C13 6.11929 14.1193 5 15.5 5H20.5C21.8807 5 23 6.11929 23 7.5V10"
          stroke="currentColor"
          strokeWidth="2.6"
        />
        <circle cx="18" cy="20" r="3.5" stroke="currentColor" strokeWidth="2.4" />
        <path d="M20.8 22.8L24.5 26.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    </div>
  );
}

function parsePublicRoute(pathname) {
  const p = String(pathname || "/").replace(/\/+$/, "").toLowerCase() || "/";
  if (p === "/login" || p === "/signin") {
    return { route: "/login", authView: "user-login", showLanding: false };
  }
  if (p === "/register" || p === "/signup") {
    return { route: "/register", authView: "user-register", showLanding: false };
  }
  if (p === "/admin" || p === "/admin/login") {
    return { route: "/admin", authView: "admin-login", showLanding: false };
  }
  if (p === "/forgot-password") {
    return { route: "/forgot-password", authView: "forgot-password", showLanding: false };
  }
  return { route: "/", authView: "user-login", showLanding: true };
}

function getRouteForAuthView(view) {
  if (view === "user-register") return "/register";
  if (view === "admin-login") return "/admin";
  if (view === "forgot-password") return "/forgot-password";
  return "/login";
}

export default function App() {
  const initialPublicRoute = parsePublicRoute(
    typeof window !== "undefined" ? window.location.pathname : "/"
  );
  // --- Auth State ---
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [showPreLoginLanding, setShowPreLoginLanding] = useState(initialPublicRoute.showLanding);
  const [authView, setAuthView] = useState(initialPublicRoute.authView);
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(localStorage.getItem("jobhunter_remembered_email"));
    } catch {
      return false;
    }
  });
  const [authForm, setAuthForm] = useState(() => {
    let savedEmail = "";
    try {
      savedEmail = localStorage.getItem("jobhunter_remembered_email") || "";
    } catch {
      savedEmail = "";
    }
    return {
      full_name: "",
      email: savedEmail,
      password: "",
      confirm_password: "",
      new_password: "",
    };
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");
  const [backendLive, setBackendLive] = useState(null);

  // Registration capacity (30-user cap) & access request note state
  const [regStatus, setRegStatus] = useState({
    registered_count: null,
    max_users: 30,
    is_full: false,
  });
  const [showAccessRequestBox, setShowAccessRequestBox] = useState(false);
  const [accessReqName, setAccessReqName] = useState("");
  const [accessReqEmail, setAccessReqEmail] = useState("");
  const [accessReqNote, setAccessReqNote] = useState("");
  const [accessReqSending, setAccessReqSending] = useState(false);
  const [accessReqFeedback, setAccessReqFeedback] = useState({ type: "", text: "" });

  // Fetch public registration capacity & backend live status while unauthenticated
  useEffect(() => {
    if (user) return;
    let active = true;
    fetchRegistrationStatus()
      .then((data) => {
        if (!active) return;
        setBackendLive(true);
        if (data && typeof data.registered_count === "number") {
          setRegStatus({
            registered_count: data.registered_count,
            max_users: data.max_users || 30,
            is_full: Boolean(data.is_full),
          });
        }
      })
      .catch(() => {
        if (active) setBackendLive(false);
      });
    return () => {
      active = false;
    };
  }, [user, authView]);

  const handleSubmitAccessRequest = async (e) => {
    e.preventDefault();
    const trimmedNote = accessReqNote.trim();
    if (!trimmedNote) {
      setAccessReqFeedback({
        type: "error",
        text: "Please enter a short note before sending.",
      });
      return;
    }
    setAccessReqSending(true);
    setAccessReqFeedback({ type: "", text: "" });
    try {
      const res = await submitAccessRequest({
        name: (accessReqName || authForm.full_name || "").trim(),
        email: (accessReqEmail || authForm.email || "").trim(),
        note: trimmedNote,
      });
      setAccessReqNote("");
      setAccessReqFeedback({
        type: "success",
        text:
          res?.message ||
          "Your access request has been sent to the administrator.",
      });
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setAccessReqFeedback({
        type: "error",
        text:
          typeof detail === "string"
            ? detail
            : "Failed to submit your request. Please try again.",
      });
    } finally {
      setAccessReqSending(false);
    }
  };

  // Unified OTP Step
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpMessage, setOtpMessage] = useState("");

  // --- Account & Security State ---
  const [pwdForm, setPwdForm] = useState({
    current_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [pwdLoading, setPwdLoading] = useState(false);
  const [twoFaLoading, setTwoFaLoading] = useState(false);

  // --- Navigation, Responsive Drawer & Floating Toast ---
  const [activeTab, setActiveTab] = useState("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  // --- Workspace State ---
  const [stats, setStats] = useState({});
  const [jobs, setJobs] = useState([]);
  const [groupedJobsData, setGroupedJobsData] = useState(null);
  const [sourceActiveSubtab, setSourceActiveSubtab] = useState({
    jsearch: "all",
    linkedin_public: "all",
    ai_web_search: "all",
    llm_web_search: "all",
    jobspy_public: "all",
    global_remote: "all",
  });
  const [cvs, setCvs] = useState([]);
  const [settings, setSettings] = useState(null);
  const [savedSettingsSnapshot, setSavedSettingsSnapshot] = useState(null);
  const [pendingNavTab, setPendingNavTab] = useState(null);
  const [savingBeforeNav, setSavingBeforeNav] = useState(false);
  const externalUnsavedGuardRef = useRef(null);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [expandedLogRuns, setExpandedLogRuns] = useState({});
  const [showJsearchGuideVideo, setShowJsearchGuideVideo] = useState(false);
  const [showLlmGuideVideo, setShowLlmGuideVideo] = useState(false);
  const [showGeminiGroundingGuideVideo, setShowGeminiGroundingGuideVideo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [agentRunning, setAgentRunning] = useState(false);
  const [forceRefreshScan, setForceRefreshScan] = useState(false);
  const [lastScanCacheNote, setLastScanCacheNote] = useState("");
  const [refreshNowCooldownUntil, setRefreshNowCooldownUntil] = useState(0);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState("");
  const [feedbackComment, setFeedbackComment] = useState("");
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [timerIntervalDraft, setTimerIntervalDraft] = useState(0);
  const [savingTimer, setSavingTimer] = useState(false);
  const [waAvailability, setWaAvailability] = useState({
    available: true,
    reason: null,
    checked: false,
  });
  const [waBackOnlineNotice, setWaBackOnlineNotice] = useState(false);
  const [inboxUnreadCount, setInboxUnreadCount] = useState(0);
  const [settingsSubTabIntent, setSettingsSubTabIntent] = useState(null);
  const [openLiveChatSignal, setOpenLiveChatSignal] = useState(0);
  const [adminChatFocusUserId, setAdminChatFocusUserId] = useState(null);
  const [dashboardTheme, setDashboardTheme] = useState("light");
  const [defaultJobType, setDefaultJobType] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [avatarUrlInput, setAvatarUrlInput] = useState("");
  const loadAllRef = useRef(null);
  const loadAdminPortalRef = useRef(null);
  const handleRunAgentRef = useRef(null);
  const handleLogoutRef = useRef(null);

  // --- Job Description Modal State (Dashboard Only) ---
  const [selectedJobModal, setSelectedJobModal] = useState(null);
  const [selectedCvIdForApp, setSelectedCvIdForApp] = useState("");
  const [customAppNote, setCustomAppNote] = useState("");
  const [generatingApp, setGeneratingApp] = useState(false);
  const [generatedAppData, setGeneratedAppData] = useState(null);

  // --- AI Connection & CV Re-Analysis Testing State ---
  const [aiTesting, setAiTesting] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [jsearchKeyStatus, setJsearchKeyStatus] = useState({
    verified: false,
    verifiedKey: "",
    testing: false,
    error: "",
    message: "",
  });
  const [llmKeyStatus, setLlmKeyStatus] = useState({
    verified: false,
    verifiedKey: "",
    verifiedProvider: "",
    testing: false,
    error: "",
    message: "",
  });
  const [geminiGroundingKeyStatus, setGeminiGroundingKeyStatus] = useState({
    verified: false,
    verifiedKey: "",
    testing: false,
    error: "",
    message: "",
  });
  const [reanalyzingId, setReanalyzingId] = useState(null);
  const [atsCheckingId, setAtsCheckingId] = useState(null);
  const [atsModalData, setAtsModalData] = useState(null);
  const [showLlmApiKey, setShowLlmApiKey] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  // --- Customizable Live Countdown Timer State (Default OFF until user explicitly enables) ---
  const [scanIntervalSec, setScanIntervalSec] = useState(0);
  const [nextScanAt, setNextScanAt] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const autoTriggerLockRef = useRef(false);

  // --- Admin Portal State ---
  const [adminStats, setAdminStats] = useState({});
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [expandedAdminUsers, setExpandedAdminUsers] = useState({});
  const [unlockingUserId, setUnlockingUserId] = useState(null);

  // --- CV Upload Feedback State ---
  const [uploadStage, setUploadStage] = useState("");
  const [highlightedCvId, setHighlightedCvId] = useState(null);
  const cvListRef = useRef(null);
  const cvFileInputRef = useRef(null);

  // --- Filters & Forms ---
  const [minScore, setMinScore] = useState(0);
  const [workMode, setWorkMode] = useState("");
  const [jobTypeFilter, setJobTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [cvName, setCvName] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [cvFile, setCvFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const showToast = (type, message) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ type, message, id: Date.now() });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 5000);
  };

  useEffect(() => {
    const initAuth = async () => {
      const token = sessionStorage.getItem("jobhunter_token");
      if (!token) {
        setAuthChecking(false);
        return;
      }
      try {
        const me = await fetchCurrentUser();
        setUser(me);
        const restoredTab = resolveRestoredTab(me);
        setActiveTab(restoredTab);
        try {
          localStorage.setItem(getSavedTabKey(me), restoredTab);
          window.history.replaceState(null, "", `/app#tab=${restoredTab}`);
        } catch {
          // ignore storage/history errors
        }
      } catch {
        sessionStorage.removeItem("jobhunter_token");
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    };
    initAuth();
  }, []);

  const navigatePublicRoute = (targetPath, { replace = false, preserveFeedback = false } = {}) => {
    const parsed = parsePublicRoute(targetPath);
    try {
      const currentPath = (window.location.pathname || "/").replace(/\/+$/, "").toLowerCase() || "/";
      if (currentPath !== parsed.route) {
        if (replace) {
          window.history.replaceState({ route: parsed.route }, "", parsed.route);
        } else {
          window.history.pushState({ route: parsed.route }, "", parsed.route);
        }
      }
    } catch {
      // ignore history errors
    }
    setShowPreLoginLanding(parsed.showLanding);
    setAuthView(parsed.authView);
    setOtpStep(false);
    setOtpCode("");
    setOtpMessage("");
    if (!preserveFeedback) {
      setAuthError("");
      setAuthSuccess("");
    }
    let remembered = "";
    try {
      remembered = localStorage.getItem("jobhunter_remembered_email") || "";
    } catch {
      remembered = "";
    }
    setAuthForm({
      full_name: "",
      email: parsed.authView === "user-login" ? remembered : "",
      password: "",
      confirm_password: "",
      new_password: "",
    });
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  useEffect(() => {
    if (user) return;
    const onPopState = () => {
      const parsed = parsePublicRoute(window.location.pathname);
      setShowPreLoginLanding(parsed.showLanding);
      setAuthView(parsed.authView);
      setOtpStep(false);
      setOtpCode("");
      setOtpMessage("");
      setAuthError("");
      setAuthSuccess("");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [user]);

  const switchAuthView = (targetView, options = {}) => {
    navigatePublicRoute(getRouteForAuthView(targetView), options);
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    setAuthSuccess("");

    if (authView === "user-register" && !otpStep) {
      const { isValid } = evaluatePasswordRules(authForm.password);
      if (!isValid) {
        setAuthError("Please satisfy all 4 password security requirements before continuing.");
        return;
      }
      if (authForm.password !== authForm.confirm_password) {
        setAuthError(
          "Passwords do not match. Please ensure it matches the password entered above."
        );
        return;
      }
    }

    if (authView === "forgot-password" && otpStep) {
      const { isValid } = evaluatePasswordRules(authForm.new_password);
      if (!isValid) {
        setAuthError("Please satisfy all 4 new password security requirements before resetting.");
        return;
      }
    }

    setAuthLoading(true);
    try {
      if (authView === "forgot-password") {
        if (!otpStep) {
          const fpRes = await requestForgotPassword(authForm.email);
          setOtpStep(true);
          setOtpMessage(fpRes.message);
          setAuthLoading(false);
          return;
        } else {
          const resetRes = await confirmResetPassword({
            email: authForm.email,
            otp_code: otpCode,
            new_password: authForm.new_password,
          });
          setOtpStep(false);
          setOtpCode("");
          setOtpMessage("");
          setAuthForm({
            full_name: "",
            email: authForm.email,
            password: "",
            confirm_password: "",
            new_password: "",
          });
          setAuthView("user-login");
          setAuthSuccess(
            resetRes.message ||
              "Password reset successful! Please sign in with your new password."
          );
          setAuthLoading(false);
          return;
        }
      }

      let res;
      if (otpStep) {
        if (authView === "user-register") {
          res = await verifyRegisterOTP({ email: authForm.email, otp_code: otpCode });
        } else if (authView === "admin-login") {
          res = await verifyAdminOTP({ email: authForm.email, otp_code: otpCode });
        } else {
          res = await verifyUserOTP({ email: authForm.email, otp_code: otpCode });
        }
      } else if (authView === "user-register") {
        res = await registerUser({
          full_name: authForm.full_name,
          email: authForm.email,
          password: authForm.password,
        });
      } else {
        const portalType = authView === "admin-login" ? "admin" : "user";
        res = await loginUser({
          email: authForm.email,
          password: authForm.password,
          portal: portalType,
        });
      }

      if (res.requires_2fa) {
        setOtpStep(true);
        setOtpMessage(res.message || "Enter the 6-digit verification code sent to your email.");
        setAuthLoading(false);
        return;
      }

      if (!res.access_token && res.message) {
        setAuthSuccess(res.message);
        navigatePublicRoute("/login", { preserveFeedback: true });
        setAuthForm((prev) => ({ ...prev, password: "", confirm_password: "" }));
        setAuthLoading(false);
        return;
      }

      if (authView === "user-login") {
        try {
          if (rememberMe && authForm.email.trim()) {
            localStorage.setItem("jobhunter_remembered_email", authForm.email.trim());
          } else {
            localStorage.removeItem("jobhunter_remembered_email");
          }
        } catch {
          // ignore storage errors
        }
      }

      sessionStorage.setItem("jobhunter_token", res.access_token);
      setUser(res.user);
      setAuthForm({
        full_name: "",
        email: "",
        password: "",
        confirm_password: "",
        new_password: "",
      });
      setOtpStep(false);
      setOtpCode("");
      setOtpMessage("");
      setAuthSuccess("");
      const defaultTab = res.user.role === "admin" ? "admin" : "dashboard";
      setActiveTab(defaultTab);
      try {
        localStorage.setItem(getSavedTabKey(res.user), defaultTab);
        window.history.pushState(null, "", `/app#tab=${defaultTab}`);
      } catch {
        // ignore storage/history errors
      }
      showToast("success", `Welcome, ${res.user.full_name}!`);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      if (err?.response?.status === 403 && authView === "user-register") {
        setRegStatus((prev) => ({
          ...prev,
          registered_count: prev.max_users || 30,
          is_full: true,
        }));
        setShowAccessRequestBox(true);
      }
      setAuthError(
        typeof detail === "string"
          ? detail
          : err?.message || "Authentication failed. Please check your credentials."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const AI_SECTION_KEYS = [
    "ai_enabled",
    "ai_provider",
    "ai_api_key",
    "ai_model",
    "ai_search_filter_enabled",
    "enable_jsearch",
    "jsearch_api_key",
    "enable_ai_web_search",
    "ai_web_search_api_key",
    "enable_llm_web_search",
    "enable_linkedin_public",
    "enable_jobspy_public",
    "active_filter_block",
    "it_selected_options",
    "it_city",
    "paid_internships_only",
    "non_it_selected_field",
    "non_it_custom_field",
    "non_it_city",
    "non_it_role_levels",
    "min_match_score",
    "results_per_source",
  ];

  const EMAIL_SECTION_KEYS = [
    "email_enabled",
    "sender_gmail",
    "gmail_app_password",
    "recipient_emails",
    "recipient_email_slots",
    "whatsapp_number",
    "whatsapp_alerts_enabled",
    "telegram_enabled",
    "telegram_bot_token",
    "telegram_chat_id",
  ];

  const isSectionDirty = (sectionTab) => {
    if (!settings || !savedSettingsSnapshot) return false;
    const keys =
      sectionTab === "email" || sectionTab === "whatsapp"
        ? EMAIL_SECTION_KEYS
        : sectionTab === "ai" || sectionTab === "settings"
        ? AI_SECTION_KEYS
        : null;
    if (!keys) return false;
    return keys.some(
      (k) => JSON.stringify(settings[k] ?? null) !== JSON.stringify(savedSettingsSnapshot[k] ?? null)
    );
  };

  const commitTabSwitch = (nextTab) => {
    setActiveTab(nextTab);
    setMobileMenuOpen(false);
    try {
      if (user) {
        localStorage.setItem(getSavedTabKey(user), nextTab);
      }
      window.history.replaceState(null, "", `/app#tab=${nextTab}`);
    } catch {
      // ignore storage/history errors
    }
  };

  const selectTab = (tabName, { force = false } = {}) => {
    const nextTab = normalizeTab(tabName);
    if (nextTab === activeTab) {
      setMobileMenuOpen(false);
      return;
    }
    if (!force) {
      const activeIsSettingsDirty =
        (["ai", "settings", "email", "whatsapp"].includes(activeTab) && isSectionDirty(activeTab)) ||
        (activeTab === "account" && Boolean(externalUnsavedGuardRef.current?.dirty));
      if (activeIsSettingsDirty) {
        setMobileMenuOpen(false);
        setPendingNavTab(nextTab);
        return;
      }
    }
    commitTabSwitch(nextTab);
  };

  const handleLogout = () => {
    sendAwayBeacon(activeTab);
    try {
      if (user) {
        localStorage.removeItem(getSavedTabKey(user));
      }
      localStorage.removeItem("jobhunter_active_tab");
      window.history.replaceState({ route: "/" }, "", "/");
    } catch {
      // ignore storage/history errors
    }
    sessionStorage.removeItem("jobhunter_token");
    setUser(null);
    setJobs([]);
    setCvs([]);
    setSettings(null);
    setSavedSettingsSnapshot(null);
    setPendingNavTab(null);
    setNextScanAt(null);
    setScanIntervalSec(0);
    setTimerIntervalDraft(0);
    setSecondsLeft(0);
    setAdminUsers([]);
    setSelectedJobModal(null);
    setMobileMenuOpen(false);
    setOtpStep(false);
    setOtpCode("");
    setOtpMessage("");
    setAuthError("");
    setAuthSuccess("");
    setShowPreLoginLanding(true);
    setAuthView("user-login");
    setActiveTab("dashboard");
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  // 10-Minute Web Inactivity Auto-Logout (including minimized/backgrounded tabs)
  useEffect(() => {
    if (!user) return;
    const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
    let lastActivityAt = Date.now();
    let idleTimer;

    const triggerAutoLogout = () => {
      handleLogoutRef.current?.();
      setAuthError("Session expired due to 10 minutes of inactivity. Please sign in again.");
    };

    const scheduleCheck = () => {
      clearTimeout(idleTimer);
      const remaining = IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt);
      if (remaining <= 0) {
        triggerAutoLogout();
        return;
      }
      idleTimer = setTimeout(() => {
        if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) {
          triggerAutoLogout();
        } else {
          scheduleCheck();
        }
      }, remaining);
    };

    const resetTimer = () => {
      lastActivityAt = Date.now();
      scheduleCheck();
    };

    const handleVisibilityCheck = () => {
      if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) {
        triggerAutoLogout();
      } else if (document.visibilityState === "visible") {
        scheduleCheck();
      }
    };

    const activityEvents = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"];
    activityEvents.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    document.addEventListener("visibilitychange", handleVisibilityCheck);
    scheduleCheck();

    return () => {
      clearTimeout(idleTimer);
      activityEvents.forEach((evt) => window.removeEventListener(evt, resetTimer));
      document.removeEventListener("visibilitychange", handleVisibilityCheck);
    };
  }, [user]);

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const jobParams = {
        min_score: minScore,
        work_mode: workMode || undefined,
        job_type: jobTypeFilter || undefined,
        status: statusFilter || undefined,
      };
      const [s, j, gj, c, cfg, lg, waAvail, inboxMeta] = await Promise.all([
        fetchStats(),
        fetchJobs(jobParams),
        fetchGroupedJobs(jobParams).catch(() => null),
        fetchCVs(),
        fetchSettings(),
        fetchAgentLogs(),
        fetchWhatsAppAvailability().catch(() => ({ available: false, reason: "service_down" })),
        fetchInboxUnreadCount().catch(() => null),
      ]);
      setStats(s);
      setJobs(j);
      setGroupedJobsData(gj);
      setCvs(c);
      const normalizedCfg = normalizeSettingsState(cfg || {});
      setSettings(normalizedCfg);
      setSavedSettingsSnapshot(normalizedCfg);
      setLogs(lg);
      if (inboxMeta && typeof inboxMeta.unread_count === "number") {
        setInboxUnreadCount(inboxMeta.unread_count);
      }
      if (waAvail && typeof waAvail.available === "boolean") {
        setWaAvailability({
          available: waAvail.available,
          reason: waAvail.reason || null,
          checked: true,
        });
      }

      const rawSavedInterval = Number(cfg?.scan_interval_seconds) || 0;
      const autoOn = Boolean(cfg?.auto_search_enabled) && rawSavedInterval > 0;
      const clampedInterval = VALID_ACTIVE_INTERVALS.includes(rawSavedInterval)
        ? rawSavedInterval
        : 0;
      const effectiveInterval = autoOn && clampedInterval > 0 ? clampedInterval : 0;
      const serverNextScanAt =
        effectiveInterval > 0 ? cfg?.next_scan_at || cfg?.next_run_at || null : null;
      const serverRemaining = computeRemainingSecondsFromIso(serverNextScanAt);

      setScanIntervalSec(effectiveInterval);
      setTimerIntervalDraft(effectiveInterval);
      setNextScanAt(serverNextScanAt);
      setSecondsLeft(
        effectiveInterval === 0 || serverRemaining === null ? 0 : serverRemaining
      );
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        handleLogout();
        setAuthError(
          err?.response?.data?.detail || "Session expired or server restarted. Please sign in again."
        );
      } else {
        showToast("error", "Unable to load workspace data from backend.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshLogs = async () => {
    if (!user) return;
    setLogsLoading(true);
    try {
      const lg = await fetchAgentLogs();
      setLogs(Array.isArray(lg) ? lg : []);
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        handleLogout();
        setAuthError(
          err?.response?.data?.detail || "Session expired or server restarted. Please sign in again."
        );
      } else {
        showToast("error", "Unable to refresh Agent Activity Logs.");
      }
    } finally {
      setLogsLoading(false);
    }
  };

  const handleClearLogs = async () => {
    if (!user || clearingLogs) return;
    if (!window.confirm("Clear all of your personal Agent Activity Logs? This cannot be undone.")) {
      return;
    }
    setClearingLogs(true);
    try {
      const res = await clearAgentLogs();
      setLogs([]);
      setExpandedLogRuns({});
      showToast("success", `Cleared ${res?.deleted ?? 0} log entr${res?.deleted === 1 ? "y" : "ies"}.`);
    } catch (err) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        handleLogout();
        setAuthError(
          err?.response?.data?.detail || "Session expired or server restarted. Please sign in again."
        );
      } else {
        showToast("error", err?.response?.data?.detail || "Failed to clear Agent Activity Logs.");
      }
    } finally {
      setClearingLogs(false);
    }
  };

  const parseLogEntry = (rawMsg = "") => {
    const msg = String(rawMsg || "");
    const match = msg.match(/^\[(Source\s+\d+:[^\]]+)\]\s*(.*)$/);
    if (match) {
      return { sourceTag: match[1], text: match[2] };
    }
    return { sourceTag: null, text: msg };
  };

  const getLogLevelStyle = (level = "INFO") => {
    const upper = String(level || "INFO").toUpperCase();
    if (upper === "SUCCESS") {
      return {
        label: "SUCCESS",
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
        card: "bg-[#0f172a] border-emerald-500/30",
      };
    }
    if (upper === "ERROR") {
      return {
        label: "ERROR",
        badge: "bg-rose-500/15 text-rose-300 border-rose-500/35",
        card: "bg-[#0f172a] border-rose-500/30",
      };
    }
    if (upper === "WARNING" || upper === "WARN") {
      return {
        label: "WARNING",
        badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
        card: "bg-[#0f172a] border-amber-500/30",
      };
    }
    return {
      label: upper,
      badge: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
      card: "bg-[#0f172a] border-slate-800",
    };
  };

  const toggleLogRun = (groupKey) => {
    setExpandedLogRuns((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const groupAgentLogs = (rawLogs = []) => {
    if (!Array.isArray(rawLogs) || rawLogs.length === 0) return [];
    const map = new Map();

    // Sort newest-first by id so newest runs stay at top
    const sorted = [...rawLogs].sort((a, b) => (b.id || 0) - (a.id || 0));

    sorted.forEach((log) => {
      const key = log.run_id ? `run:${log.run_id}` : "legacy:previous";
      if (!map.has(key)) {
        map.set(key, {
          key,
          runId: log.run_id || null,
          entries: [],
        });
      }
      map.get(key).entries.push(log);
    });

    const sourceLabelMap = {
      source_1: "Source 1: JSearch Live Aggregator (RapidAPI)",
      source_2: "Source 4: LinkedIn Public Jobs (Pakistan & Local)",
      source_3: "Source 2: Search API + Groq (Tavily / Serper)",
      source_4: "Source 3: Web Search + LLM (Groq)",
      source_5: "Source 5: JobSpy Public (Indeed & Glassdoor)",
      source_6: "Source 6: Global Remote API",
    };

    return Array.from(map.values()).map((grp) => {
      // Chronological timeline order inside each card (P1 -> P2 -> ... -> P6)
      const steps = [...grp.entries].sort((a, b) => (a.id || 0) - (b.id || 0));
      const latest = grp.entries[0];

      const sources = [];
      const seenSrc = new Set();
      let fetchedTotal = null;
      let savedTotal = null;
      let hasSuccess = false;
      let hasError = false;
      let hasWarning = false;

      steps.forEach((step) => {
        const lvl = String(step.level || "INFO").toUpperCase();
        if (lvl === "SUCCESS") hasSuccess = true;
        if (lvl === "ERROR") hasError = true;
        if (lvl === "WARNING" || lvl === "WARN") hasWarning = true;

        const { sourceTag, text } = parseLogEntry(step.message);
        const mappedSource =
          sourceTag ||
          (step.source_tag && step.source_tag !== "scan" ? sourceLabelMap[step.source_tag] : null);
        if (mappedSource && !seenSrc.has(mappedSource)) {
          seenSrc.add(mappedSource);
          sources.push(mappedSource);
        }

        const fetchedMatch = text.match(/fetched\s+(\d+)\s+(?:fresh\s+)?(?:listings|job)/i);
        if (fetchedMatch) {
          fetchedTotal = Number(fetchedMatch[1]);
        }
        const savedMatch = text.match(/saved\s+\+(\d+)\s+new\s+jobs/i);
        if (savedMatch) {
          savedTotal = Number(savedMatch[1]);
        }
        const succMatch = text.match(/succeeded with\s+(\d+)\s+job/i);
        if (succMatch && fetchedTotal === null) {
          fetchedTotal = Number(succMatch[1]);
        }
      });

      const finalLevel =
        latest?.source_tag === "scan" && String(latest?.message || "").startsWith("Scan completed")
          ? String(latest.level || "INFO").toUpperCase()
          : hasSuccess
          ? "SUCCESS"
          : hasError && fetchedTotal === 0
          ? "ERROR"
          : hasWarning
          ? "WARNING"
          : "INFO";

      const title = grp.runId
        ? sources.length > 0
          ? sources.join(" • ")
          : "Agent Scan Run"
        : "Previous Logs (Un-grouped Legacy History)";

      const jobsBadgeText =
        fetchedTotal !== null
          ? savedTotal !== null
            ? `${fetchedTotal} found • +${savedTotal} saved`
            : `${fetchedTotal} job${fetchedTotal === 1 ? "" : "s"} found`
          : null;

      return {
        key: grp.key,
        runId: grp.runId,
        title,
        status: finalLevel,
        timestamp: latest?.created_at || "",
        steps,
        jobsBadgeText,
      };
    });
  };

  const loadAdminPortal = async () => {
    if (!user || user.role !== "admin") return;
    setAdminLoading(true);
    try {
      const [aStats, aUsers] = await Promise.all([fetchAdminStats(), fetchAdminUsers()]);
      setAdminStats(aStats);
      setAdminUsers(aUsers);
    } catch (err) {
      if (err?.response?.status === 401) {
        handleLogout();
        setAuthError("Session expired or server restarted. Please sign in again.");
      } else {
        showToast("error", err?.response?.data?.detail || "Failed to load Admin Portal data.");
      }
    } finally {
      setAdminLoading(false);
    }
  };

  const handleRunAgent = async (isAutoTrigger = false, explicitRefreshNow = false) => {
    if (agentRunning) return;
    if (explicitRefreshNow && Date.now() < refreshNowCooldownUntil) return;
    setAgentRunning(true);

    const isAdminReq = (user?.role || "").toLowerCase() === "admin";
    const sendForce = isAdminReq
      ? !isAutoTrigger && forceRefreshScan
      : Boolean(explicitRefreshNow);

    try {
      const res = await runAgentNow(sendForce);
      await loadAll();
      if (isAdminReq) {
        await loadAdminPortal();
      } else {
        if (res?.used_cache) {
          setLastScanCacheNote(
            res.cache_note || "Showing recent results (updated earlier today)"
          );
        } else {
          setLastScanCacheNote("");
        }
        if (explicitRefreshNow) {
          setRefreshNowCooldownUntil(Date.now() + 30000);
        }
      }
      if (res?.quota_exceeded) {
        showToast("error", res.quota_message || JSEARCH_QUOTA_EXCEEDED_MSG);
      } else if (!isAdminReq && res?.used_cache) {
        showToast("success", res.cache_note || "Showing recent results (updated earlier today)");
      } else {
        showToast(
          "success",
          `${isAutoTrigger ? "Scheduled auto-scan" : "Scan"} completed! Added +${
            res.collected?.total_added || 0
          } new jobs and matched ${res.notified_count || 0} opportunities.`
        );
      }
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Agent scan failed.");
    } finally {
      setAgentRunning(false);
      autoTriggerLockRef.current = false;
    }
  };

  useEffect(() => {
    loadAllRef.current = loadAll;
    loadAdminPortalRef.current = loadAdminPortal;
    handleRunAgentRef.current = handleRunAgent;
    handleLogoutRef.current = handleLogout;
  });

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadAllRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [user, minScore, workMode, jobTypeFilter, statusFilter]);

  useEffect(() => {
    if (!user || user.role !== "admin" || activeTab !== "admin") return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) loadAdminPortalRef.current?.();
    });
    return () => {
      cancelled = true;
    };
  }, [user, activeTab]);

  // Presence Heartbeat (every 25s while visible + immediate on login/focus; best-effort away on unload)
  useEffect(() => {
    if (!user) return;
    let active = true;

    const pingOnline = (elapsedSeconds = 0) => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      sendHeartbeat({
        status: "online",
        active_tab: activeTab,
        auto_scan_status:
          settings?.auto_search_enabled && Number(settings?.scan_interval_seconds || 0) > 0
            ? "on"
            : "off",
        elapsed_seconds: elapsedSeconds,
      })
        .then((res) => {
          if (
            active &&
            user?.role !== "admin" &&
            res?.feedback_milestone?.eligible
          ) {
            setFeedbackModalOpen(true);
          }
        })
        .catch(() => {});
    };

    pingOnline(0);
    const hbInterval = setInterval(() => pingOnline(25), 25000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        pingOnline(0);
      }
    };
    const handleUnload = () => {
      sendAwayBeacon(activeTab);
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      active = false;
      clearInterval(hbInterval);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [user, activeTab, settings?.auto_search_enabled]);

  // Live Admin Telemetry Polling (every 12s while Admin tab is active & visible + on focus)
  useEffect(() => {
    if (!user || user.role !== "admin" || activeTab !== "admin") return;
    let active = true;

    const pollSilent = async () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const [st, usrs] = await Promise.all([fetchAdminStats(), fetchAdminUsers()]);
        if (active) {
          setAdminStats(st);
          setAdminUsers(usrs);
        }
      } catch {
        // ignore transient background polling errors
      }
    };

    const pollInterval = setInterval(pollSilent, 12000);
    const onFocusOrVis = () => {
      if (document.visibilityState === "visible") {
        pollSilent();
      }
    };
    document.addEventListener("visibilitychange", onFocusOrVis);
    window.addEventListener("focus", onFocusOrVis);

    return () => {
      active = false;
      clearInterval(pollInterval);
      document.removeEventListener("visibilitychange", onFocusOrVis);
      window.removeEventListener("focus", onFocusOrVis);
    };
  }, [user, activeTab]);

  // Strictly user-scoped live UI sync: poll per-user sync_revision and silently refresh when changed (e.g., via WhatsApp)
  const lastSyncRevRef = useRef({ userId: null, rev: null });
  useEffect(() => {
    if (!user?.id) {
      lastSyncRevRef.current = { userId: null, rev: null };
      return;
    }
    let active = true;
    const uid = user.id;
    const pollSync = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      fetchSyncRevision()
        .then((res) => {
          if (!active || !res || res.user_id !== uid) return;
          const rev = Number(res.sync_revision ?? 0);
          if (lastSyncRevRef.current.userId !== uid) {
            lastSyncRevRef.current = { userId: uid, rev };
            return;
          }
          if (rev > Number(lastSyncRevRef.current.rev ?? 0)) {
            lastSyncRevRef.current = { userId: uid, rev };
            loadAll();
          }
        })
        .catch(() => {});
    };

    pollSync();
    const id = setInterval(pollSync, 6000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [user?.id]);

  // Re-check WhatsApp gateway availability on Email & WhatsApp tab open + 45s background polling
  useEffect(() => {
    if (!user) return;
    let active = true;
    const refreshWaStatus = (force = false) => {
      fetchWhatsAppAvailability(force)
        .then((res) => {
          if (active && res && typeof res.available === "boolean") {
            setWaAvailability({
              available: res.available,
              reason: res.reason || null,
              checked: true,
            });
            if (res.back_online_notice) {
              setWaBackOnlineNotice(true);
            }
          }
        })
        .catch(() => {
          if (active) {
            setWaAvailability({ available: false, reason: "service_down", checked: true });
          }
        });
    };

    if (activeTab === "email") {
      refreshWaStatus(true);
    }
    const id = setInterval(() => refreshWaStatus(false), 45000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [user, activeTab]);

  // Live 1-Second Countdown Ticker (Strictly OFF unless explicitly enabled and synced to backend UTC next_scan_at)
  const isAutoSearchEnabled = Boolean(settings?.auto_search_enabled) && scanIntervalSec > 0;
  useEffect(() => {
    if (!user || !isAutoSearchEnabled || !nextScanAt) return;

    const tick = () => {
      const remaining = computeRemainingSecondsFromIso(nextScanAt);
      if (remaining === null) {
        setSecondsLeft(0);
        return;
      }
      setSecondsLeft(remaining);
      if (remaining <= 0 && !autoTriggerLockRef.current && !agentRunning) {
        autoTriggerLockRef.current = true;
        handleRunAgentRef.current?.(true);
      }
    };

    tick();
    const ticker = setInterval(tick, 1000);

    return () => clearInterval(ticker);
  }, [user, isAutoSearchEnabled, nextScanAt, agentRunning]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      if (!user) {
        setProfileAvatar("");
        setAvatarUrlInput("");
        return;
      }
      const stored = loadStoredAvatar(user);
      setProfileAvatar(stored);
      setAvatarUrlInput(stored.startsWith("data:") ? "" : stored);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSaveAvatarUrl = () => {
    if (!user) return;
    const trimmed = (avatarUrlInput || "").trim();
    if (!trimmed) {
      showToast("error", "Enter a valid image URL or upload a photo.");
      return;
    }
    try {
      localStorage.setItem(getAvatarStorageKey(user), trimmed);
      setProfileAvatar(trimmed);
      showToast("success", "Profile picture updated.");
    } catch {
      showToast("error", "Could not save profile picture in browser storage.");
    }
  };

  const handleAvatarFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      showToast("error", "Please select a valid image file (PNG, JPG, WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 160;
        const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          try {
            localStorage.setItem(getAvatarStorageKey(user), dataUrl);
            setProfileAvatar(dataUrl);
            setAvatarUrlInput("");
            showToast("success", "Profile picture uploaded.");
          } catch {
            showToast("error", "Image too large for browser storage. Try a smaller photo or URL.");
          }
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveAvatar = () => {
    if (!user) return;
    try {
      localStorage.removeItem(getAvatarStorageKey(user));
    } catch {
      // ignore storage errors
    }
    setProfileAvatar("");
    setAvatarUrlInput("");
    showToast("success", "Profile picture removed.");
  };

  const VALID_THEMES = ["light", "dark", "indigo", "blue", "sky", "emerald", "amber", "pink", "rose"];

  useEffect(() => {
    if (!user?.id) {
      setDashboardTheme("light");
      setDefaultJobType("");
      return;
    }
    try {
      const savedTheme = localStorage.getItem(`jobhunter_theme_${user.id}`) || "light";
      setDashboardTheme(VALID_THEMES.includes(savedTheme) ? savedTheme : "light");
      const savedJobType = localStorage.getItem(`jobhunter_default_job_type_${user.id}`) || "";
      setDefaultJobType(savedJobType);
      if (savedJobType) {
        setJobTypeFilter(savedJobType);
      }
    } catch {
      // ignore storage errors
    }
  }, [user?.id]);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("jh-dark-doc", dashboardTheme === "dark");
    }
    return () => {
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("jh-dark-doc");
      }
    };
  }, [dashboardTheme]);

  const handleChangeDashboardTheme = (nextTheme) => {
    const mode = VALID_THEMES.includes(nextTheme) ? nextTheme : "light";
    setDashboardTheme(mode);
    if (user?.id) {
      try {
        localStorage.setItem(`jobhunter_theme_${user.id}`, mode);
      } catch {
        // ignore
      }
    }
  };

  const handleChangeDefaultJobType = (nextType) => {
    const val = String(nextType || "");
    setDefaultJobType(val);
    setJobTypeFilter(val);
    if (user?.id) {
      try {
        localStorage.setItem(`jobhunter_default_job_type_${user.id}`, val);
      } catch {
        // ignore
      }
    }
  };

  const handlePatchSettings = async (patch) => {
    if (!settings) throw new Error("Settings not loaded yet.");
    const merged = { ...settings, ...patch };
    const payload = buildSettingsPayload(merged);
    const updated = await updateSettings(payload);
    const nextNorm = normalizeSettingsState({ ...payload, ...updated });
    setSettings(nextNorm);
    setSavedSettingsSnapshot(nextNorm);
    return updated;
  };

  const handleSaveTimerSetting = async () => {
    const parsed = Number(timerIntervalDraft);
    const isTurningOff = parsed <= 0;
    const effectiveSecs = isTurningOff
      ? 0
      : VALID_ACTIVE_INTERVALS.includes(parsed)
      ? parsed
      : 18000;
    const matchedOpt = INTERVAL_OPTIONS.find((o) => o.seconds === effectiveSecs) || INTERVAL_OPTIONS[0];

    setSavingTimer(true);
    try {
      setScanIntervalSec(effectiveSecs);
      if (isTurningOff) {
        setNextScanAt(null);
        setSecondsLeft(0);
      }
      if (settings) {
        const nextSettings = normalizeSettingsState({
          ...settings,
          auto_search_enabled: !isTurningOff,
          auto_scan_preset: matchedOpt.preset,
          scan_interval_seconds: effectiveSecs,
        });
        const updated = await updateSettings({
          ...buildSettingsPayload(nextSettings),
          auto_search_enabled: !isTurningOff,
          auto_scan_preset: matchedOpt.preset,
          scan_interval_seconds: effectiveSecs,
        });
        const synced = normalizeSettingsState({ ...nextSettings, ...updated });
        setSettings(synced);
        const serverNextAt = !isTurningOff ? updated?.next_scan_at || updated?.next_run_at || null : null;
        const serverRem = computeRemainingSecondsFromIso(serverNextAt);
        setNextScanAt(serverNextAt);
        setSecondsLeft(isTurningOff || serverRem === null ? 0 : serverRem);
      }
      showToast("success", `Auto-scan schedule saved: ${matchedOpt.label}.`);
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to save auto-scan timer.");
    } finally {
      setSavingTimer(false);
    }
  };

  const handleIntervalChange = async (newIntervalSeconds) => {
    const parsed = Number(newIntervalSeconds);
    setTimerIntervalDraft(parsed);
    if (parsed > 0) {
      setScanIntervalSec(parsed);
      setSecondsLeft(parsed);
    }
  };

  // --- Mutually Exclusive Filter Block & Selection Helpers ---
  const switchFilterBlock = (blockName) => {
    setSettings((prev) => {
      if (!prev) return prev;
      if (blockName === "it") {
        const validIt = Array.isArray(prev.it_selected_options)
          ? prev.it_selected_options.filter((k) => ACTIVE_IT_OPTION_KEYS.includes(k))
          : [];
        const currentIt = validIt.length > 0 ? [validIt[0]] : ["it_all_jobs"];
        return {
          ...prev,
          active_filter_block: "it",
          it_selected_options: currentIt,
          it_city: prev.it_city || "Overall Pakistan",
        };
      }
      const currentLevels =
        Array.isArray(prev.non_it_role_levels) && prev.non_it_role_levels.length > 0
          ? prev.non_it_role_levels.slice(0, 2)
          : ["regular", "freshers_internships"];
      return {
        ...prev,
        active_filter_block: "non_it",
        non_it_selected_field: prev.non_it_selected_field || NON_IT_TOP_FIELDS[0],
        non_it_custom_field: prev.non_it_custom_field || "",
        non_it_city: prev.non_it_city || "Overall Pakistan",
        non_it_role_levels: currentLevels,
      };
    });
  };

  const toggleItOption = (optionKey) => {
    if (!ACTIVE_IT_OPTION_KEYS.includes(optionKey)) return;
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        active_filter_block: "it",
        it_selected_options: [optionKey],
      };
    });
  };

  const toggleNonItLevel = (levelKey) => {
    setSettings((prev) => {
      if (!prev) return prev;
      const current = Array.isArray(prev.non_it_role_levels)
        ? [...prev.non_it_role_levels]
        : ["regular", "freshers_internships"];
      const exists = current.includes(levelKey);

      if (exists) {
        if (current.length <= 1) {
          showToast("error", "Select at least 1 option: Regular Jobs or Freshers & Internships.");
          return prev;
        }
        return {
          ...prev,
          active_filter_block: "non_it",
          non_it_role_levels: current.filter((k) => k !== levelKey),
        };
      }

      if (current.length >= 2) {
        showToast("error", "Maximum 2 options allowed here.");
        return prev;
      }

      return {
        ...prev,
        active_filter_block: "non_it",
        non_it_role_levels: [...current, levelKey],
      };
    });
  };

  const handleClearJobs = async () => {
    if (!window.confirm("Are you sure you want to delete all discovered jobs from your workspace?"))
      return;
    try {
      const res = await clearAllJobs();
      await loadAll();
      showToast("success", `Cleared ${res.deleted} jobs from your dashboard.`);
    } catch {
      showToast("error", "Failed to clear jobs.");
    }
  };

  const handleUploadCV = async (e) => {
    e.preventDefault();
    if (cvs.length >= 4) {
      showToast("error", "Maximum 4 CVs allowed per account. Please delete an existing CV first.");
      return;
    }
    if (!cvFile || !cvName.trim()) {
      showToast("error", "Please enter a profile label and select a PDF, DOCX, or TXT file.");
      return;
    }
    setUploading(true);
    setUploadStage("Uploading CV...");
    const stageTimer = setTimeout(() => {
      setUploadStage("Validating & extracting skills...");
    }, 650);
    try {
      const fd = new FormData();
      fd.append("name", cvName.trim());
      fd.append("target_role", targetRole.trim() || "General");
      fd.append("file", cvFile);
      const createdCv = await uploadCV(fd);
      setCvName("");
      setTargetRole("");
      setCvFile(null);
      if (cvFileInputRef.current) {
        cvFileInputRef.current.value = "";
      }
      await loadAll();
      if (user?.role === "admin") {
        await loadAdminPortal();
      }
      if (createdCv?.id) {
        setHighlightedCvId(createdCv.id);
        setTimeout(() => {
          setHighlightedCvId((prev) => (prev === createdCv.id ? null : prev));
        }, 4500);
      }
      setTimeout(() => {
        cvListRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 100);
      showToast(
        "success",
        settings?.ai_enabled
          ? "CV uploaded & skills extracted with AI!"
          : "CV uploaded and skills extracted successfully!"
      );
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to upload CV.");
    } finally {
      clearTimeout(stageTimer);
      setUploading(false);
      setUploadStage("");
    }
  };

  const handleReanalyzeCV = async (id) => {
    setReanalyzingId(id);
    try {
      await reanalyzeCV(id);
      await loadAll();
      showToast(
        "success",
        settings?.ai_enabled
          ? "CV re-analyzed with AI! Smart search queries & skills updated."
          : "CV re-analyzed with rule-based extractor (Enable AI LLM in Settings for deep semantic parsing)."
      );
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to re-analyze CV.");
    } finally {
      setReanalyzingId(null);
    }
  };

  const handleAtsCheckCV = async (cv) => {
    setAtsCheckingId(cv.id);
    try {
      const report = await atsCheckCV(cv.id);
      setAtsModalData(report);
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to run ATS check on CV.");
    } finally {
      setAtsCheckingId(null);
    }
  };

  const handleDeleteCV = async (id) => {
    await deleteCV(id);
    await loadAll();
    if (user?.role === "admin") {
      await loadAdminPortal();
    }
    showToast("success", "CV profile deleted.");
  };

  const handleActivateCV = async (id) => {
    try {
      await activateCV(id);
      await loadAll();
      showToast("success", "Active CV switched successfully.");
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to switch active CV.");
    }
  };

  const handleStatusChange = async (id, status) => {
    const updatedJob = await updateJobStatus(id, status);
    if (selectedJobModal && selectedJobModal.id === id) {
      setSelectedJobModal(updatedJob);
    }
    await loadAll();
    showToast("success", `Job marked as ${status.toUpperCase()}.`);
  };

  const openJobModalWithReset = (job, autoGenerate = false) => {
    setSelectedJobModal(job);
    const matchedCv = cvs.find((c) => c.name === job.best_cv_name) || cvs[0];
    setSelectedCvIdForApp(matchedCv ? String(matchedCv.id) : "");
    setCustomAppNote("");
    setGeneratedAppData(null);

    if (autoGenerate) {
      handleGenerateCoverLetter(job.id, matchedCv ? matchedCv.id : null, "");
    }
  };

  const handleGenerateCoverLetter = async (jobId, cvIdOverride, noteOverride) => {
    setGeneratingApp(true);
    try {
      const cvIdToSend =
        cvIdOverride !== undefined
          ? cvIdOverride
          : selectedCvIdForApp
          ? Number(selectedCvIdForApp)
          : null;
      const noteToSend = noteOverride !== undefined ? noteOverride : customAppNote;

      const res = await generateJobApplication(jobId, {
        cv_id: cvIdToSend,
        custom_note: noteToSend,
      });
      setGeneratedAppData(res);
      showToast(
        "success",
        res.used_ai
          ? "AI Cover Letter & Pitch generated!"
          : "Template Cover Letter & Pitch generated (Enable AI in Settings for custom LLM)."
      );
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to generate cover letter.");
    } finally {
      setGeneratingApp(false);
    }
  };

  const buildSettingsPayload = (src) => {
    const activeBlock = src.active_filter_block === "non_it" ? "non_it" : "it";
    const rawItOpts = Array.isArray(src.it_selected_options)
      ? src.it_selected_options.filter((k) => ACTIVE_IT_OPTION_KEYS.includes(k))
      : [];
    const itOpts = rawItOpts.length > 0 ? [rawItOpts[0]] : ["it_all_jobs"];
    const isGlobalRemote = activeBlock === "it" && itOpts[0] === "it_global_remote";
    const nonItLvls = (Array.isArray(src.non_it_role_levels) ? src.non_it_role_levels : []).slice(0, 2);
    const effectiveField =
      src.non_it_selected_field === "Other"
        ? (src.non_it_custom_field || "").trim() || "Other"
        : src.non_it_selected_field || NON_IT_TOP_FIELDS[0];

    const includeRegular =
      activeBlock === "it"
        ? itOpts[0] === "it_all_jobs" || isGlobalRemote
        : nonItLvls.includes("regular");

    const includeInternships =
      activeBlock === "it"
        ? itOpts[0] === "it_all_jobs" ||
          itOpts[0] === "it_internships_freshers" ||
          isGlobalRemote
        : nonItLvls.includes("freshers_internships");

    const karachiFreshersOnly = false;

    const karachiItOnly =
      activeBlock === "it" && !isGlobalRemote && src.it_city === "Karachi";

    const isAnyLlmReady =
      Boolean(src.ai_enabled) &&
      ((src.ai_provider || "groq").toLowerCase() === "ollama" ||
        Boolean((src.ai_api_key || "").trim()));
    const isGroqLlmReady =
      Boolean(src.ai_enabled) && (src.ai_provider || "groq").toLowerCase() === "groq";

    const payload = {
      ...src,
      whatsapp_number: (src.whatsapp_number || "").trim(),
      whatsapp_alerts_enabled: Boolean(src.whatsapp_alerts_enabled),
      active_filter_block: activeBlock,
      it_selected_options: itOpts,
      it_city: src.it_city || "Overall Pakistan",
      non_it_selected_field: src.non_it_selected_field || NON_IT_TOP_FIELDS[0],
      non_it_custom_field: src.non_it_custom_field || "",
      non_it_effective_field: effectiveField,
      non_it_city: src.non_it_city || "Overall Pakistan",
      non_it_role_levels: nonItLvls.length > 0 ? nonItLvls : ["regular", "freshers_internships"],
      ai_search_filter_enabled: Boolean(src.ai_search_filter_enabled),
      include_regular_jobs: includeRegular,
      include_internships_trainee: includeInternships,
      paid_internships_only: isGlobalRemote ? false : Boolean(src.paid_internships_only),
      karachi_freshers_interns_only: karachiFreshersOnly,
      karachi_it_jobs_only: karachiItOnly,
      scan_interval_seconds: scanIntervalSec,
      enable_global_apis: false,
      enable_ai_web_search: isGroqLlmReady && Boolean(src.enable_ai_web_search),
      ai_web_search_api_key: (src.ai_web_search_api_key || "").trim(),
      enable_llm_web_search: isAnyLlmReady && Boolean(src.enable_llm_web_search),
      enable_jobspy_public: Boolean(src.enable_jobspy_public),
      web_search_api_key: (src.web_search_api_key || "").trim(),
    };
    delete payload.jsearch_queries;
    delete payload.enable_indeed_public;
    delete payload.linkedin_keywords;
    return payload;
  };

  const runJSearchKeyCheck = async (rawKey) => {
    const trimmed = String(rawKey || "").trim();
    if (!trimmed) {
      return { ok: false, error: "Error: Your API key is not valid." };
    }
    try {
      const res = await testJSearch({ jsearch_api_key: trimmed });
      if (res?.ok) {
        return { ok: true, quotaExceeded: false, message: "Success: API key is working." };
      }
      if (res?.quota_exceeded) {
        return { ok: false, quotaExceeded: true, error: res?.error || JSEARCH_QUOTA_EXCEEDED_MSG };
      }
      return { ok: false, quotaExceeded: false, error: res?.error || "Error: Your API key is not valid." };
    } catch (err) {
      return {
        ok: false,
        quotaExceeded: false,
        error: err?.response?.data?.detail || "Error: Your API key is not valid.",
      };
    }
  };

  const runLlmKeyCheck = async (provider, rawKey, model) => {
    const prov = provider || "groq";
    const trimmed = String(rawKey || "").trim();
    if (prov !== "ollama" && !trimmed) {
      return { ok: false, error: "Error: Your API key is not valid." };
    }
    try {
      const res = await testAI({
        ai_provider: prov,
        ai_api_key: trimmed,
        ai_model: model || "auto",
      });
      if (res?.ok) {
        return { ok: true, message: "Success: API key is working.", reply: res?.reply || "" };
      }
      return { ok: false, error: res?.error || "Error: Your API key is not valid." };
    } catch (err) {
      return {
        ok: false,
        error: err?.response?.data?.detail || "Error: Your API key is not valid.",
      };
    }
  };

  const handleTestAndSaveJSearch = async () => {
    if (!settings || jsearchKeyStatus.testing) return;
    const trimmed = (settings.jsearch_api_key || "").trim();
    if (!trimmed) {
      setJsearchKeyStatus({
        verified: false,
        verifiedKey: "",
        testing: false,
        error: "Error: Your API key is not valid.",
        message: "",
      });
      showToast("error", "Error: Your API key is not valid.");
      return;
    }

    setJsearchKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
    const check = await runJSearchKeyCheck(trimmed);
    if (!check.ok) {
      const errMsg = check.quotaExceeded
        ? JSEARCH_QUOTA_EXCEEDED_MSG
        : "Error: Your API key is not valid.";
      setJsearchKeyStatus({
        verified: false,
        verifiedKey: "",
        testing: false,
        error: errMsg,
        message: "",
      });
      showToast("error", errMsg);
      return;
    }

    try {
      const payload = buildSettingsPayload({ ...settings, jsearch_api_key: trimmed });
      const updated = await updateSettings(payload);
      setSettings(normalizeSettingsState({ ...payload, ...updated }));
      setJsearchKeyStatus({
        verified: true,
        verifiedKey: trimmed,
        testing: false,
        error: "",
        message: "Success: API key is working.",
      });
      showToast("success", "Success: API key is working.");
    } catch (err) {
      setJsearchKeyStatus({
        verified: true,
        verifiedKey: trimmed,
        testing: false,
        error: "",
        message: "Success: API key is working.",
      });
      showToast("error", err?.response?.data?.detail || "Key verified, but failed to save settings.");
    }
  };

  const handleTestAndSaveLlm = async () => {
    if (!settings || llmKeyStatus.testing) return;
    const provider = settings.ai_provider || "groq";
    const trimmed = (settings.ai_api_key || "").trim();
    if (provider !== "ollama" && !trimmed) {
      setLlmKeyStatus({
        verified: false,
        verifiedKey: "",
        verifiedProvider: "",
        testing: false,
        error: "Error: Your API key is not valid.",
        message: "",
      });
      showToast("error", "Error: Your API key is not valid.");
      return;
    }

    setLlmKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
    const check = await runLlmKeyCheck(provider, trimmed, settings.ai_model);
    if (!check.ok) {
      setLlmKeyStatus({
        verified: false,
        verifiedKey: "",
        verifiedProvider: "",
        testing: false,
        error: "Error: Your API key is not valid.",
        message: "",
      });
      showToast("error", "Error: Your API key is not valid.");
      return;
    }

    try {
      const payload = buildSettingsPayload({ ...settings, ai_api_key: trimmed });
      const updated = await updateSettings(payload);
      setSettings(normalizeSettingsState({ ...payload, ...updated }));
      setLlmKeyStatus({
        verified: true,
        verifiedKey: trimmed,
        verifiedProvider: provider,
        testing: false,
        error: "",
        message: "Success: API key is working.",
      });
      showToast("success", "Success: API key is working.");
    } catch (err) {
      setLlmKeyStatus({
        verified: true,
        verifiedKey: trimmed,
        verifiedProvider: provider,
        testing: false,
        error: "",
        message: "Success: API key is working.",
      });
      showToast("error", err?.response?.data?.detail || "Key verified, but failed to save settings.");
    }
  };

  const runGeminiGroundingKeyCheck = async (rawKey) => {
    const trimmed = String(rawKey || "").trim();
    if (!trimmed) {
      return { ok: false, error: "Enter your Serper or Tavily Search API key to use this source." };
    }
    try {
      const res = await testGeminiGrounding({ api_key: trimmed });
      if (res?.ok) {
        return { ok: true, error: "", message: res?.reply || "Success: Search API key is working." };
      }
      return {
        ok: false,
        error: res?.error || "Error: Your Search API key is not valid.",
      };
    } catch {
      return { ok: false, error: "Error: Your Search API key is not valid." };
    }
  };

  const handleTestGeminiGroundingKey = async () => {
    if (!settings || geminiGroundingKeyStatus.testing) return;
    const trimmed = (settings.ai_web_search_api_key || "").trim();
    if (!trimmed) {
      const errMsg = "Enter your Serper or Tavily Search API key to use this source.";
      setGeminiGroundingKeyStatus({
        verified: false,
        verifiedKey: "",
        testing: false,
        error: errMsg,
        message: "",
      });
      showToast("error", errMsg);
      return;
    }

    setGeminiGroundingKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
    const check = await runGeminiGroundingKeyCheck(trimmed);
    if (!check.ok) {
      setGeminiGroundingKeyStatus({
        verified: false,
        verifiedKey: "",
        testing: false,
        error: check.error,
        message: "",
      });
      showToast("error", check.error);
      return;
    }

    setGeminiGroundingKeyStatus({
      verified: true,
      verifiedKey: trimmed,
      testing: false,
      error: "",
      message: check.message || "Success: Search API key is working.",
    });
    showToast("success", check.message || "Success: Search API key is working.");
  };

  const handleSaveSettings = async (e, sectionOverride = null) => {
    e?.preventDefault?.();
    if (!settings || savingSettings) return false;

    const effectiveSection =
      sectionOverride ||
      (activeTab === "email" || activeTab === "whatsapp" ? "email" : "ai");

    // Per-section isolated save for Email & WhatsApp Alerts
    if (effectiveSection === "email") {
      setSavingSettings(true);
      try {
        const base = savedSettingsSnapshot || settings;
        const mergedEmail = { ...base };
        EMAIL_SECTION_KEYS.forEach((k) => {
          mergedEmail[k] = settings[k];
        });
        const payload = buildSettingsPayload(mergedEmail);
        const updated = await updateSettings(payload);
        const nextNorm = normalizeSettingsState({ ...payload, ...updated });
        setSettings(nextNorm);
        setSavedSettingsSnapshot(nextNorm);
        await loadAll();
        showToast("success", "Email & WhatsApp Alert settings saved!");
        return true;
      } catch (err) {
        const detail = err?.response?.data?.detail || "Failed to save alert settings.";
        showToast("error", detail);
        return false;
      } finally {
        setSavingSettings(false);
      }
    }

    const isAnyLlmReadyForSave =
      Boolean(settings.ai_enabled) &&
      ((settings.ai_provider || "groq").toLowerCase() === "ollama" ||
        Boolean((settings.ai_api_key || "").trim()));
    const isGroqLlmReadyForSave =
      Boolean(settings.ai_enabled) && (settings.ai_provider || "groq").toLowerCase() === "groq";

    const hasSource =
      settings.enable_jsearch ||
      settings.enable_linkedin_public ||
      (isGroqLlmReadyForSave && settings.enable_ai_web_search) ||
      (isAnyLlmReadyForSave && settings.enable_llm_web_search) ||
      settings.enable_jobspy_public;
    if (!hasSource) {
      showToast("error", "Validation Error: Please select at least one active job source before saving.");
      return false;
    }

    if (isGroqLlmReadyForSave && settings.enable_ai_web_search && !(settings.ai_web_search_api_key || "").trim()) {
      const errMsg = "Validation Error: Enter your Tavily or Serper Search API key to enable Source 2 (Search API + Groq).";
      setGeminiGroundingKeyStatus({
        verified: false,
        verifiedKey: "",
        testing: false,
        error: errMsg,
        message: "",
      });
      showToast("error", errMsg);
      return false;
    }

    if (settings.active_filter_block === "it") {
      const validIt = (settings.it_selected_options || []).filter((k) =>
        ACTIVE_IT_OPTION_KEYS.includes(k)
      );
      if (validIt.length !== 1) {
        showToast("error", "Select 1 active option in the IT & Computer Science block.");
        return false;
      }
    } else {
      const lvlCount = (settings.non_it_role_levels || []).length;
      if (lvlCount < 1 || lvlCount > 2) {
        showToast("error", "Select 1 to 2 options in the Non-IT block.");
        return false;
      }
      if (settings.non_it_selected_field === "Other" && !settings.non_it_custom_field?.trim()) {
        showToast("error", "Please enter your custom field name when 'Other' is selected.");
        return false;
      }
    }

    setSavingSettings(true);
    try {
      // Gatekeep enabled Source 1 (JSearch) key
      if (settings.enable_jsearch) {
        const trimmedJsearch = (settings.jsearch_api_key || "").trim();
        const isAlreadyVerified =
          jsearchKeyStatus.verified && jsearchKeyStatus.verifiedKey === trimmedJsearch;
        if (!isAlreadyVerified) {
          setJsearchKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
          const jCheck = await runJSearchKeyCheck(trimmedJsearch);
          if (!jCheck.ok) {
            const jErr = jCheck.quotaExceeded
              ? JSEARCH_QUOTA_EXCEEDED_MSG
              : "Error: Your JSearch API key is not valid. Please check it and try again.";
            setJsearchKeyStatus({
              verified: false,
              verifiedKey: "",
              testing: false,
              error: jErr,
              message: "",
            });
            showToast("error", jErr);
            return false;
          }
          setJsearchKeyStatus({
            verified: true,
            verifiedKey: trimmedJsearch,
            testing: false,
            error: "",
            message: "Success: API key is working.",
          });
        }
      }

      // Gatekeep enabled Source 2 (Search API + Groq) dedicated BYOK key
      if (isGroqLlmReadyForSave && settings.enable_ai_web_search) {
        const trimmedGroundingKey = (settings.ai_web_search_api_key || "").trim();
        const isAlreadyVerified =
          geminiGroundingKeyStatus.verified &&
          geminiGroundingKeyStatus.verifiedKey === trimmedGroundingKey;
        if (!isAlreadyVerified) {
          setGeminiGroundingKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
          const gCheck = await runGeminiGroundingKeyCheck(trimmedGroundingKey);
          if (!gCheck.ok) {
            setGeminiGroundingKeyStatus({
              verified: false,
              verifiedKey: "",
              testing: false,
              error: gCheck.error,
              message: "",
            });
            showToast("error", gCheck.error);
            return false;
          }
          setGeminiGroundingKeyStatus({
            verified: true,
            verifiedKey: trimmedGroundingKey,
            testing: false,
            error: "",
            message: "Success: Gemini Grounding API key is working.",
          });
        }
      }

      // Gatekeep enabled LLM key
      if (settings.ai_enabled) {
        const provider = settings.ai_provider || "groq";
        const trimmedLlm = (settings.ai_api_key || "").trim();
        const isAlreadyVerified =
          llmKeyStatus.verified &&
          llmKeyStatus.verifiedKey === trimmedLlm &&
          llmKeyStatus.verifiedProvider === provider;
        if (!isAlreadyVerified) {
          setLlmKeyStatus((prev) => ({ ...prev, testing: true, error: "", message: "" }));
          const lCheck = await runLlmKeyCheck(provider, trimmedLlm, settings.ai_model);
          if (!lCheck.ok) {
            setLlmKeyStatus({
              verified: false,
              verifiedKey: "",
              verifiedProvider: "",
              testing: false,
              error: "Error: Your LLM API key is not valid. Please check it and try again.",
              message: "",
            });
            showToast(
              "error",
              "Error: Your LLM API key is not valid. Please check it and try again."
            );
            return false;
          }
          setLlmKeyStatus({
            verified: true,
            verifiedKey: trimmedLlm,
            verifiedProvider: provider,
            testing: false,
            error: "",
            message: "Success: API key is working.",
          });
        }
      }

      const base = savedSettingsSnapshot || settings;
      const mergedAi = { ...base };
      AI_SECTION_KEYS.forEach((k) => {
        mergedAi[k] = settings[k];
      });
      const payload = buildSettingsPayload(mergedAi);
      const updated = await updateSettings(payload);
      const nextNorm = normalizeSettingsState({ ...payload, ...updated });
      setSettings(nextNorm);
      setSavedSettingsSnapshot(nextNorm);
      await loadAll();
      showToast(
        "success",
        "AI & Sources settings saved! Your filter block, city/Pakistan scope & AI rules are updated."
      );
      return true;
    } catch (err) {
      const detail = err?.response?.data?.detail || "Failed to save settings.";
      showToast("error", detail);
      return false;
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTestAIConnection = async () => {
    const provider = settings?.ai_provider || "groq";
    if (provider !== "ollama" && !settings?.ai_api_key?.trim()) {
      showToast("error", `Please enter your ${provider.toUpperCase()} API Key first.`);
      return;
    }
    setAiTesting(true);
    try {
      const res = await testAI({
        ai_provider: provider,
        ai_api_key: settings?.ai_api_key || "",
        ai_model: settings?.ai_model || "auto",
      });
      if (res.ok) {
        showToast("success", `AI LLM Connected! Response: "${res.reply}"`);
      } else {
        showToast("error", `AI Connection Failed: ${res.error}`);
      }
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to test AI connection.");
    } finally {
      setAiTesting(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    const { isValid } = evaluatePasswordRules(pwdForm.new_password);
    if (!isValid) {
      showToast("error", "Please meet all 4 password security requirements.");
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      showToast("error", "New password and confirm password do not match.");
      return;
    }
    setPwdLoading(true);
    try {
      const res = await changePassword({
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
      });
      setPwdForm({ current_password: "", new_password: "", confirm_password: "" });
      showToast("success", res.message || "Password changed successfully!");
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to update password.");
    } finally {
      setPwdLoading(false);
    }
  };

  const handleToggle2FA = async () => {
    setTwoFaLoading(true);
    try {
      const nextState = !user.two_fa_enabled;
      const updatedUser = await toggleUser2FA(nextState);
      setUser(updatedUser);
      showToast(
        "success",
        nextState
          ? "Two-Factor Authentication (2FA) enabled for your account."
          : "Two-Factor Authentication (2FA) disabled."
      );
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to update 2FA setting.");
    } finally {
      setTwoFaLoading(false);
    }
  };

  const handleToggleUser = async (targetUserId) => {
    try {
      await toggleAdminUser(targetUserId);
      await loadAdminPortal();
      showToast("success", "User account status updated.");
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Action failed.");
    }
  };

  const handleUnlockUser = async (targetUser) => {
    setUnlockingUserId(targetUser.id);
    try {
      await unlockAdminUser(targetUser.id);
      await loadAdminPortal();
      showToast("success", `Unlocked account for ${targetUser.email}.`);
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to unlock user account.");
    } finally {
      setUnlockingUserId(null);
    }
  };

  const handleDeleteUser = async (targetUser) => {
    if (
      !window.confirm(
        `Permanently delete user "${targetUser.full_name}" (${targetUser.email}) and all their CVs/jobs?`
      )
    )
      return;
    try {
      await deleteAdminUser(targetUser.id);
      await loadAdminPortal();
      showToast("success", `Deleted user ${targetUser.email}.`);
    } catch (err) {
      showToast("error", err?.response?.data?.detail || "Failed to delete user.");
    }
  };

  const groupedSourceSections = [
    {
      key: "jsearch",
      badgeText: "Source 1: JSearch Live Aggregator (RapidAPI)",
      subtitle: "LinkedIn, Indeed & Glassdoor live aggregation",
      badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
      accentBar: "from-purple-600 to-indigo-600",
    },
    {
      key: "ai_web_search",
      badgeText: "Source 2: Search API + Groq (Tavily / Serper)",
      subtitle: "Tavily / Serper Search API + single-batch Groq extraction",
      badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
      accentBar: "from-violet-600 to-fuchsia-600",
    },
    {
      key: "llm_web_search",
      badgeText: "Source 3: Web Search + LLM (Groq)",
      subtitle: "DuckDuckGo / Tavily / Serper + Any Configured LLM",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      accentBar: "from-emerald-500 to-teal-600",
    },
    {
      key: "linkedin_public",
      badgeText: "Source 4: LinkedIn Public Jobs (Pakistan & Local)",
      subtitle: "Direct public LinkedIn listings",
      badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
      accentBar: "from-sky-500 to-blue-600",
    },
    {
      key: "jobspy_public",
      badgeText: "Source 5: JobSpy Public (Indeed & Glassdoor)",
      subtitle: "Zero-API, Zero-AI public Indeed & Glassdoor discovery",
      badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
      accentBar: "from-cyan-500 to-teal-600",
    },
    {
      key: "global_remote",
      badgeText: "Source 6: Global Remote API",
      subtitle: "Remotive & Arbeitnow worldwide remote feed",
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      accentBar: "from-amber-500 to-orange-500",
    },
  ].map((meta, origIdx) => {
    const isEnabled =
      meta.key === "jsearch"
        ? Boolean(settings?.enable_jsearch)
        : meta.key === "ai_web_search"
        ? Boolean(settings?.enable_ai_web_search)
        : meta.key === "llm_web_search"
        ? Boolean(settings?.enable_llm_web_search)
        : meta.key === "linkedin_public"
        ? settings
          ? Boolean(settings.enable_linkedin_public)
          : true
        : meta.key === "jobspy_public"
        ? settings
          ? Boolean(settings.enable_jobspy_public)
          : true
        : Boolean(settings?.enable_global_apis);

    const apiBucket = groupedJobsData?.sources?.[meta.key];
    if (apiBucket) {
      return {
        ...meta,
        origIdx,
        isEnabled,
        best: Array.isArray(apiBucket.best) ? apiBucket.best : [],
        lowest: Array.isArray(apiBucket.lowest) ? apiBucket.lowest : [],
        bestCount: Number(apiBucket.best_count || 0),
        lowestCount: Number(apiBucket.lowest_count || 0),
        totalCount: Number(apiBucket.total_count || 0),
      };
    }
    const matching = jobs.filter((job) => {
      const s = (job.source || "").toLowerCase();
      if (meta.key === "jsearch") return s === "jsearch";
      if (meta.key === "linkedin_public") return s === "linkedin" || s === "linkedin_public";
      if (meta.key === "ai_web_search") return s === "ai_web_search";
      if (meta.key === "llm_web_search") return s === "llm_web_search";
      if (meta.key === "jobspy_public") return s === "jobspy_public";
      return s === "remotive" || s === "arbeitnow" || s === "global_remote";
    });
    const best = matching
      .filter((j) => Number(j.match_score || 0) >= 60)
      .sort((a, b) => Number(b.match_score || 0) - Number(a.match_score || 0));
    const lowest = matching
      .filter((j) => Number(j.match_score || 0) < 60)
      .sort((a, b) => Number(a.match_score || 0) - Number(b.match_score || 0));
    return {
      ...meta,
      origIdx,
      isEnabled,
      best,
      lowest,
      bestCount: best.length,
      lowestCount: lowest.length,
      totalCount: matching.length,
    };
  }).sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    if (a.isEnabled !== b.isEnabled) return a.isEnabled ? -1 : 1;
    return a.origIdx - b.origIdx;
  });

  const systemAdmins = adminUsers.filter((u) => u.role === "admin");
  const regularUsers = adminUsers.filter((u) => u.role !== "admin");

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-white">
        <div className="flex items-center gap-3 text-base sm:text-xl font-bold">
          <RefreshCw className="animate-spin text-indigo-400" size={26} />
          Initializing JobHunter AI...
        </div>
      </div>
    );
  }

  // --- PRE-LOGIN LANDING (/) & DEDICATED MINIMAL AUTH PAGES (/login, /register, /admin, /forgot-password) ---
  if (!user) {
    if (showPreLoginLanding && !authError) {
      return (
        <LandingPage
          onSignIn={() => navigatePublicRoute("/login")}
          onSignUp={() => navigatePublicRoute("/register")}
          onAdminLogin={() => navigatePublicRoute("/admin")}
        />
      );
    }

    const isAdminLogin = authView === "admin-login";
    const isRegister = authView === "user-register";
    const isForgot = authView === "forgot-password";

    const registerPasswordValid = evaluatePasswordRules(authForm.password).isValid;
    const hasRegisterConfirm = (authForm.confirm_password || "").length > 0;
    const registerPasswordsMatch =
      authForm.password.length > 0 &&
      hasRegisterConfirm &&
      authForm.password === authForm.confirm_password;
    const registerPasswordsMismatch =
      authForm.password.length > 0 &&
      hasRegisterConfirm &&
      authForm.password !== authForm.confirm_password;
    const forgotPasswordValid = evaluatePasswordRules(authForm.new_password).isValid;

    const isSubmitDisabled =
      authLoading ||
      (isRegister && !otpStep && (!registerPasswordValid || !registerPasswordsMatch)) ||
      (isForgot && otpStep && !forgotPasswordValid);

    const isAuthDark =
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("jh-dark-doc");

    const cardTitle = isAdminLogin
      ? "Admin Portal"
      : isRegister
      ? "Create Account"
      : isForgot
      ? "Reset Password"
      : "Sign In";

    const cardSubtitle = isAdminLogin
      ? "Enter administrator credentials to receive your 2FA code."
      : isRegister
      ? "Set up your free JobHunt AI workspace in seconds."
      : isForgot
      ? "Enter your email to receive a 6-digit password reset code."
      : "Sign in to access your JobHunt AI workspace.";

    return (
      <div
        className={`${
          isAuthDark ? "jh-dark text-slate-100" : "jh-light text-[#0F172A]"
        } min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-8 sm:py-12 relative overflow-x-clip`}
      >
        <RoyalGreenAuthBackdrop isAdmin={isAdminLogin} isDark={isAuthDark} />

        <div className="relative z-10 w-full max-w-[440px] space-y-4">
          {/* Top Bar: Back to Home + Compact Backend Status / User Cap Pill */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigatePublicRoute("/")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition shadow-2xs cursor-pointer border ${
                isAuthDark
                  ? "bg-slate-900/80 hover:bg-slate-900 border-emerald-500/30 text-emerald-300"
                  : "bg-white/90 hover:bg-white border-emerald-200/90 text-[#0B4F35]"
              }`}
            >
              <ArrowLeft size={14} />
              <span>Back to Home</span>
            </button>

            <div className="flex items-center gap-1.5">
              {isRegister && regStatus.registered_count !== null && (
                <span
                  className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${
                    regStatus.is_full
                      ? "bg-rose-500/15 text-rose-600 border-rose-300/60"
                      : isAuthDark
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      : "bg-emerald-50 text-[#0B4F35] border-emerald-200"
                  }`}
                >
                  {regStatus.registered_count}/{regStatus.max_users}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  isAuthDark
                    ? "bg-slate-900/80 border-slate-700 text-slate-300"
                    : "bg-white/85 border-slate-200 text-slate-600"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    backendLive === false
                      ? "bg-rose-500"
                      : backendLive === true
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-amber-400"
                  }`}
                />
                {backendLive === false ? "Offline" : "Server Live"}
              </span>
            </div>
          </div>

          {/* Minimal Centered Glass Auth Card */}
          <div
            className={`w-full rounded-3xl border backdrop-blur-xl p-6 sm:p-8 shadow-[0_24px_64px_-16px_rgba(6,56,37,0.22)] ${
              isAuthDark
                ? "bg-slate-900/90 border-emerald-500/25"
                : "bg-white/95 border-emerald-200/80"
            }`}
          >
            {/* Brand Mark + Concise Title */}
            <div className="text-center space-y-2 mb-6">
              <div
                className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center shadow-md ${
                  isAdminLogin
                    ? "bg-amber-600 text-white"
                    : "bg-gradient-to-br from-[#0B4F35] to-[#168058] text-white"
                }`}
              >
                {isAdminLogin ? <Shield size={22} /> : <Briefcase size={22} />}
              </div>
              <div>
                <p
                  className={`text-[11px] font-extrabold uppercase tracking-widest ${
                    isAdminLogin
                      ? "text-amber-600"
                      : isAuthDark
                      ? "text-emerald-300"
                      : "text-[#0B4F35]"
                  }`}
                >
                  JobHunt AI
                </p>
                <h1
                  className={`text-2xl font-black tracking-tight mt-0.5 ${
                    isAuthDark ? "text-white" : "text-[#0F172A]"
                  }`}
                >
                  {cardTitle}
                </h1>
                <p className={`text-xs sm:text-sm mt-1 ${isAuthDark ? "text-slate-400" : "text-slate-500"}`}>
                  {cardSubtitle}
                </p>
              </div>
            </div>

            {authSuccess && (
              <div className="mb-4 p-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-emerald-700 text-xs font-semibold flex items-start gap-2">
                <CheckCircle size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                <span className={isAuthDark ? "text-emerald-200" : "text-emerald-800"}>{authSuccess}</span>
              </div>
            )}

            {authError && (
              <div className="mb-4 p-3 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs font-semibold flex items-start gap-2">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-500" />
                <span className={isAuthDark ? "text-rose-200" : "text-rose-700"}>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {otpStep ? (
                <div className="space-y-4">
                  <div
                    className={`p-3 rounded-2xl border text-xs font-medium ${
                      isAdminLogin
                        ? "bg-amber-500/10 border-amber-400/40 text-amber-800"
                        : "bg-emerald-500/10 border-emerald-400/40 text-[#063825]"
                    }`}
                  >
                    <span className={isAuthDark ? "text-slate-200" : ""}>{otpMessage}</span>
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                      {isAdminLogin
                        ? "6-Digit Admin 2FA Code"
                        : isRegister
                        ? "6-Digit Email Verification Code"
                        : "6-Digit One-Time Password (OTP)"}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      pattern="\d{6}"
                      placeholder="123456"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                      className={`w-full border-2 rounded-2xl px-4 py-3 text-center text-xl font-extrabold tracking-[0.4em] focus:outline-none ${
                        isAdminLogin
                          ? "border-amber-500 focus:ring-2 focus:ring-amber-500/25"
                          : "border-[#0B4F35] focus:ring-2 focus:ring-[#168058]/30"
                      }`}
                    />
                  </div>

                  {isForgot && (
                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                        Create New Password
                      </label>
                      <HoldPasswordInput
                        placeholder="Create strong new password"
                        minLength={12}
                        value={authForm.new_password}
                        onChange={(e) => setAuthForm({ ...authForm, new_password: e.target.value })}
                        className="w-full border border-slate-300 focus:border-[#0B4F35] rounded-2xl pl-4 pr-11 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#168058]/25"
                      />
                      <PasswordStrengthChecklist password={authForm.new_password} />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep(false);
                      setOtpCode("");
                      setAuthError("");
                    }}
                    className={`text-xs font-bold underline cursor-pointer ${
                      isAuthDark ? "text-slate-300 hover:text-white" : "text-slate-600 hover:text-[#0B4F35]"
                    }`}
                  >
                    Back &amp; edit details
                  </button>
                </div>
              ) : (
                <>
                  {isRegister && (
                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Muhammad Ali"
                        value={authForm.full_name}
                        onChange={(e) => setAuthForm({ ...authForm, full_name: e.target.value })}
                        className="w-full border border-slate-300 focus:border-[#0B4F35] rounded-2xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#168058]/25"
                      />
                    </div>
                  )}

                  <div>
                    <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                      {isAdminLogin ? "Admin Email" : "Email Address"}
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={authForm.email}
                      onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                      className={`w-full border border-slate-300 rounded-2xl px-4 py-3 text-sm focus:outline-none focus:ring-2 ${
                        isAdminLogin
                          ? "focus:border-amber-500 focus:ring-amber-500/25"
                          : "focus:border-[#0B4F35] focus:ring-[#168058]/25"
                      }`}
                    />
                  </div>

                  {!isForgot && (
                    <div>
                      <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                        Password
                      </label>
                      <HoldPasswordInput
                        placeholder={
                          isRegister
                            ? "Create a strong password"
                            : isAdminLogin
                            ? "Enter administrator password"
                            : "Enter your password"
                        }
                        minLength={isRegister ? 12 : 6}
                        value={authForm.password}
                        onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                        className={`w-full border border-slate-300 rounded-2xl pl-4 pr-11 py-3 text-sm focus:outline-none focus:ring-2 ${
                          isAdminLogin
                            ? "focus:border-amber-500 focus:ring-amber-500/25"
                            : "focus:border-[#0B4F35] focus:ring-[#168058]/25"
                        }`}
                      />

                      {isRegister && (
                        <>
                          <PasswordStrengthChecklist password={authForm.password} />
                          <div className="mt-3.5">
                            <label className={`block text-xs font-bold mb-1.5 ${isAuthDark ? "text-slate-200" : "text-slate-700"}`}>
                              Confirm Password
                            </label>
                            <HoldPasswordInput
                              placeholder="Re-enter your password"
                              minLength={12}
                              value={authForm.confirm_password}
                              onChange={(e) =>
                                setAuthForm({ ...authForm, confirm_password: e.target.value })
                              }
                              className={`w-full rounded-2xl pl-4 pr-11 py-3 text-sm focus:outline-none transition ${
                                registerPasswordsMismatch
                                  ? "border-2 border-[#DC2626] ring-2 ring-rose-500/15"
                                  : registerPasswordsMatch
                                  ? "border-2 border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                  : "border border-slate-300 focus:border-[#0B4F35] focus:ring-2 focus:ring-[#168058]/25"
                              }`}
                            />
                            {registerPasswordsMismatch && (
                              <p className="mt-1 text-xs font-bold text-[#DC2626] flex items-center gap-1">
                                <AlertTriangle size={13} className="shrink-0" />
                                <span>Passwords do not match.</span>
                              </p>
                            )}
                            {registerPasswordsMatch && (
                              <p className="mt-1 text-xs font-bold text-emerald-600 flex items-center gap-1">
                                <CheckCircle size={13} className="shrink-0" />
                                <span>Passwords match</span>
                              </p>
                            )}
                          </div>
                        </>
                      )}

                      {authView === "user-login" && (
                        <div className="flex items-center justify-between gap-2 mt-2.5">
                          <label className={`inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none ${isAuthDark ? "text-slate-300" : "text-slate-600"}`}>
                            <input
                              type="checkbox"
                              checked={rememberMe}
                              onChange={(e) => setRememberMe(e.target.checked)}
                              className="w-3.5 h-3.5 rounded accent-[#0B4F35] cursor-pointer"
                            />
                            <span>Remember me</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => navigatePublicRoute("/forgot-password")}
                            className={`text-xs font-bold cursor-pointer ${
                              isAuthDark
                                ? "text-emerald-300 hover:text-emerald-200"
                                : "text-[#0B4F35] hover:text-[#168058]"
                            }`}
                          >
                            Forgot Password?
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {isRegister && !otpStep && regStatus.is_full ? (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccessRequestBox((prev) => !prev);
                      setAccessReqFeedback({ type: "", text: "" });
                    }}
                    className="w-full py-3 rounded-2xl text-sm font-bold transition flex items-center justify-center gap-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                  >
                    <Lock size={15} />
                    <span>{regStatus.max_users || 30} users limit reached</span>
                  </button>
                  <p className="text-xs text-amber-700 font-semibold text-center">
                    Limit reached — request access from the administrator below.
                  </p>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitDisabled}
                  className={`w-full py-3.5 rounded-2xl text-sm font-extrabold transition shadow-lg flex items-center justify-center gap-2 ${
                    isSubmitDisabled
                      ? "bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed shadow-none"
                      : isAdminLogin
                      ? "bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/25 cursor-pointer"
                      : "bg-[#0B4F35] hover:bg-[#083F2A] text-white shadow-[#0B4F35]/25 cursor-pointer"
                  }`}
                >
                  {isAdminLogin && <Shield size={16} />}
                  <span>
                    {authLoading
                      ? "Verifying..."
                      : otpStep
                      ? isAdminLogin
                        ? "Verify 2FA & Enter Admin"
                        : isRegister
                        ? "Verify & Complete Registration"
                        : isForgot
                        ? "Verify & Reset Password"
                        : "Verify & Sign In"
                      : isAdminLogin
                      ? "Sign In to Admin"
                      : isRegister
                      ? "Create Account"
                      : isForgot
                      ? "Send Reset Code"
                      : "Sign In"}
                  </span>
                </button>
              )}
            </form>

            {isRegister && !otpStep && regStatus.is_full && showAccessRequestBox && (
              <form
                onSubmit={handleSubmitAccessRequest}
                className="mt-4 p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-slate-900">Request Account Access</p>
                  <button
                    type="button"
                    onClick={() => setShowAccessRequestBox(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Your name (optional)"
                    value={accessReqName}
                    onChange={(e) => setAccessReqName(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0B4F35]"
                  />
                  <input
                    type="email"
                    placeholder="Your email (optional)"
                    value={accessReqEmail}
                    onChange={(e) => setAccessReqEmail(e.target.value)}
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0B4F35]"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  placeholder="Short note requesting account access..."
                  value={accessReqNote}
                  onChange={(e) => setAccessReqNote(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#0B4F35] resize-none"
                />
                {accessReqFeedback.text && (
                  <p
                    className={`text-xs font-semibold ${
                      accessReqFeedback.type === "success" ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {accessReqFeedback.text}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={accessReqSending}
                  className="w-full py-2 rounded-xl text-xs font-extrabold bg-[#0B4F35] hover:bg-[#083F2A] text-white cursor-pointer disabled:opacity-60"
                >
                  {accessReqSending ? "Sending..." : "Send Note"}
                </button>
              </form>
            )}

            {/* Clean Footer Route Links */}
            <div
              className={`mt-6 pt-4 border-t text-center text-xs space-y-2 ${
                isAuthDark ? "border-slate-800 text-slate-400" : "border-slate-100 text-slate-500"
              }`}
            >
              {authView === "user-login" && (
                <>
                  <p>
                    Don&apos;t have an account?{" "}
                    <button
                      type="button"
                      onClick={() => navigatePublicRoute("/register")}
                      className={`font-extrabold hover:underline cursor-pointer ${
                        isAuthDark ? "text-emerald-300" : "text-[#0B4F35]"
                      }`}
                    >
                      Create Account
                    </button>
                  </p>
                  <p>
                    <button
                      type="button"
                      onClick={() => navigatePublicRoute("/admin")}
                      className="inline-flex items-center gap-1 font-bold text-amber-600 hover:underline cursor-pointer"
                    >
                      <Shield size={12} />
                      Admin Login
                    </button>
                  </p>
                </>
              )}

              {isRegister && (
                <p>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => navigatePublicRoute("/login")}
                    className={`font-extrabold hover:underline cursor-pointer ${
                      isAuthDark ? "text-emerald-300" : "text-[#0B4F35]"
                    }`}
                  >
                    Sign In
                  </button>
                </p>
              )}

              {(isAdminLogin || isForgot) && (
                <p>
                  <button
                    type="button"
                    onClick={() => navigatePublicRoute("/login")}
                    className={`inline-flex items-center gap-1 font-extrabold hover:underline cursor-pointer ${
                      isAuthDark ? "text-emerald-300" : "text-[#0B4F35]"
                    }`}
                  >
                    <ArrowLeft size={13} />
                    Back to User Sign In
                  </button>
                </p>
              )}
            </div>
          </div>

          <p className={`text-center text-[11px] font-medium ${isAuthDark ? "text-slate-400" : "text-slate-500"}`}>
            © 2026 JobHunt AI • Secure Workspace
          </p>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED WORKSPACE ---
  const isAdminUser = user.role === "admin";
  const isTimerLoaded = Boolean(settings);
  const isAutoTimerEnabled = Boolean(settings?.auto_search_enabled) && scanIntervalSec > 0;
  const settingsPwdValid = evaluatePasswordRules(pwdForm.new_password).isValid;
  const settingsPwdMatch =
    pwdForm.new_password.length > 0 && pwdForm.new_password === pwdForm.confirm_password;
  const currentProvider = settings?.ai_provider || "groq";
  const activeBlock = settings?.active_filter_block === "non_it" ? "non_it" : "it";
  const itSelectedList = Array.isArray(settings?.it_selected_options)
    ? settings.it_selected_options
    : ["it_all_jobs"];
  const nonItLevelsList = Array.isArray(settings?.non_it_role_levels)
    ? settings.non_it_role_levels
    : ["regular", "freshers_internships"];

  const hasFloatingSaveBar =
    Boolean(settings) && ["ai", "email", "whatsapp", "settings"].includes(activeTab);

  const navItems = [
    ...(isAdminUser
      ? [{ id: "admin", label: "Admin Portal", icon: Shield, accent: "amber" }]
      : []),
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "cvs", label: "Upload CV", headerTitle: "CV Section", icon: Upload, badge: cvs.length },
    { id: "jobs", label: "Job List", icon: Search, badge: jobs.length },
    { id: "ease-apply", label: "Ease Apply", icon: Zap, locked: true },
    { id: "analytics", label: "Analytics", icon: BarChart3 },
    {
      id: "inbox",
      label: "Inbox",
      icon: Inbox,
      badge: inboxUnreadCount > 0 ? inboxUnreadCount : undefined,
    },
    { id: "ai", label: "AI & Sources", icon: Cpu },
    { id: "email", label: "Email & WhatsApp Alerts", icon: Mail },
    { id: "logs", label: "Scan History", icon: Activity },
    { id: "download-app", label: "Download App", icon: Smartphone },
    { id: "account", label: "Account Settings", icon: UserCog },
  ];

  const activeNavMeta = navItems.find((item) => item.id === activeTab) || {
    label: "Dashboard",
    icon: LayoutDashboard,
  };
  const activeSectionTitle = activeNavMeta.headerTitle || activeNavMeta.label || "Dashboard";
  const ActiveSectionIcon = activeNavMeta.icon || LayoutDashboard;
  const topDashboardJobs = [...jobs]
    .sort((a, b) => (b.match_score || 0) - (a.match_score || 0))
    .slice(0, 4);

  // Gate the main workspace completely behind the full-screen OnboardingWizard
  // until the user (regular or admin) finishes or skips setup (zero dashboard flash on login/load).
  if (user?.onboarding_completed === false) {
    if (!settings) {
      return (
        <div
          className="min-h-[100dvh] flex flex-col items-center justify-center p-6 text-slate-800"
          style={{
            background:
              "linear-gradient(145deg, #E0F2FE 0%, #BAE6FD 42%, #ECFDF5 78%, #E0F2FE 100%)",
          }}
        >
          <div className="bg-white/95 rounded-3xl border border-sky-200/80 shadow-xl px-8 py-7 flex flex-col items-center gap-3">
            <RefreshCw size={24} className="text-sky-600 animate-spin" />
            <p className="text-sm font-extrabold text-slate-900">Preparing your setup...</p>
          </div>
        </div>
      );
    }

    return (
      <OnboardingWizard
        user={user}
        settings={settings}
        cvs={cvs}
        buildSettingsPayload={buildSettingsPayload}
        initialAvatar={profileAvatar}
        onAvatarChange={(nextAvatar) => setProfileAvatar(nextAvatar)}
        onComplete={async ({ skipped, savedLabels = [] } = {}) => {
          setUser((prev) => (prev ? { ...prev, onboarding_completed: true } : prev));
          await loadAll();
          if (skipped && savedLabels.length > 0) {
            showToast(
              "success",
              `Setup skipped — your saved progress (${savedLabels.join(", ")}) was kept.`
            );
          } else if (!skipped) {
            showToast("success", "Setup complete! Welcome to your JobHunter AI workspace.");
          }
        }}
      />
    );
  }

  const isAccentTheme = !["light", "dark"].includes(dashboardTheme);

  return (
    <div
      data-jh-accent={isAccentTheme ? dashboardTheme : undefined}
      className={`${
        dashboardTheme === "dark"
          ? "jh-workspace-dark"
          : isAccentTheme
          ? "jh-light jh-theme-accent"
          : "jh-light"
      } min-h-[100dvh] flex bg-transparent text-slate-900 relative overflow-x-clip`}
    >
      {dashboardTheme === "light" && (
        <WebAmbientBackdrop variant={activeTab === "dashboard" ? "light" : "tinted"} />
      )}

      {/* DESKTOP LEFT SIDEBAR (ROYAL GREEN THEME — NO UPGRADE / GO PRO CARDS) */}
      <aside className="jh-royal-sidebar hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-0 h-[100dvh] bg-gradient-to-b from-[#0B4F35] via-[#08422C] to-[#063825] text-white border-r border-[#146C4B] z-30 shadow-[4px_0_24px_rgba(6,56,37,0.22)]">
        <div className="h-16 px-5 flex items-center border-b border-[#146C4B]/75">
          <button
            type="button"
            onClick={() => selectTab(isAdminUser ? "admin" : "dashboard")}
            className="flex items-center gap-2.5 cursor-pointer text-left"
          >
            <BrandLogoMark isAdmin={isAdminUser} size="sm" />
            <div className="leading-tight">
              <span className="text-base font-extrabold tracking-tight text-white block">
                JobHunter{" "}
                <span className={isAdminUser ? "text-amber-300" : "text-emerald-300"}>AI</span>
              </span>
              <span className="text-[11px] font-semibold text-emerald-100/75">
                {isAdminUser ? "Admin Workspace" : "Smart Job Assistant"}
              </span>
            </div>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const isAmber = item.accent === "amber";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm transition cursor-pointer ${
                  isActive
                    ? isAmber
                      ? "bg-amber-400/20 text-amber-100 font-bold border border-amber-300/45 shadow-xs"
                      : "bg-[#168058] text-white font-bold border border-emerald-300/40 shadow-[0_2px_10px_rgba(4,34,22,0.25)]"
                    : "font-semibold text-white/[0.84] hover:bg-white/10 hover:text-white border border-transparent"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    size={17}
                    className={
                      isActive
                        ? isAmber
                          ? "text-amber-300 shrink-0"
                          : "text-white shrink-0"
                        : "text-emerald-200/80 shrink-0"
                    }
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.locked ? (
                  <span
                    title="Working in Process — Coming Soon"
                    className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40 shrink-0"
                  >
                    <Lock size={10} />
                    Soon
                  </span>
                ) : typeof item.badge === "number" && (
                  <span
                    className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                      isActive
                        ? "bg-white text-[#0B4F35]"
                        : item.id === "inbox"
                        ? "bg-emerald-300 text-[#052E1E]"
                        : "bg-white/15 text-emerald-50 border border-white/15"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#146C4B]/75 space-y-2.5 bg-[#052E1E]/60">
          <button
            type="button"
            onClick={() => selectTab("account")}
            className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-[#146C4B]/80 hover:border-emerald-300/45 transition cursor-pointer text-left"
          >
            <UserAvatar user={user} src={profileAvatar} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate">{user.full_name}</p>
              <p className="text-[11px] text-emerald-100/75 truncate">{user.email}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-50 hover:text-rose-100 hover:bg-rose-500/25 border border-[#146C4B]/80 hover:border-rose-300/45 bg-white/[0.08] transition cursor-pointer"
          >
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* RIGHT CONTENT SHELL */}
      <div className="jh-main-shell flex-1 min-w-0 flex flex-col relative z-10">
        {/* TOP UTILITY BAR (DESKTOP + MOBILE) */}
        <header className="sticky top-0 z-20 w-full bg-white/85 backdrop-blur-md border-b border-slate-200/85">
          <div className="max-w-[1600px] mx-auto px-2.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-3">
            {/* LEFT: MOBILE BRAND OR DESKTOP SECTION TITLE */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => selectTab(isAdminUser ? "admin" : "dashboard")}
                className="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0 cursor-pointer text-left"
              >
                <span className="scale-85 sm:scale-100 origin-left inline-flex shrink-0">
                  <BrandLogoMark isAdmin={isAdminUser} size="sm" />
                </span>
                <span className="text-[13px] sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap -ml-0.5 sm:ml-0">
                  JobHunter{" "}
                  <span className={isAdminUser ? "text-amber-600" : "text-indigo-600"}>AI</span>
                </span>
              </button>
              <div className="hidden lg:flex items-center gap-2.5 min-w-0">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 truncate">
                  {activeSectionTitle}
                </h1>
                {activeTab === "cvs" && (
                  <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#0B4F35] border border-emerald-200 shrink-0">
                    {cvs.length}/4 CVs
                  </span>
                )}
                {isAdminUser && (
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                    Admin
                  </span>
                )}
              </div>
            </div>

            {/* RIGHT: COMPACT AUTO-SCAN TIMER + SCAN ACTIONS + MOBILE HAMBURGER */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {isTimerLoaded && (
                <div className="hidden xl:flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
                  <Timer
                    size={13}
                    className={
                      isAutoTimerEnabled ? "text-emerald-600 shrink-0" : "text-slate-400 shrink-0"
                    }
                  />
                  <span
                    className={`font-mono text-xs font-bold tracking-wider ${
                      isAutoTimerEnabled ? "text-emerald-700" : "text-slate-500"
                    }`}
                    title={
                      isAutoTimerEnabled
                        ? `Next auto-scan in ${formatCountdown(secondsLeft)}`
                        : "Auto-scan is Off"
                    }
                  >
                    {isAutoTimerEnabled ? formatCountdown(secondsLeft) : "OFF"}
                  </span>
                  <select
                    aria-label="Auto-scan interval"
                    value={timerIntervalDraft}
                    onChange={(e) => setTimerIntervalDraft(Number(e.target.value))}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.seconds} value={opt.seconds}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingTimer}
                    onClick={handleSaveTimerSetting}
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-700 border border-slate-200 transition cursor-pointer disabled:opacity-50"
                  >
                    {savingTimer ? "..." : "Save"}
                  </button>
                </div>
              )}

              {/* Compact Force Refresh Toggle (Desktop — Admin Only) */}
              {isAdminUser && (
                <label
                  title="Bypass 18h cache on manual scan"
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={forceRefreshScan}
                    onChange={(e) => setForceRefreshScan(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-emerald-600 cursor-pointer"
                  />
                  <span>Force</span>
                </label>
              )}

              {/* Primary Scan Action (Compact on mobile so JobHunter AI never clips) */}
              <button
                type="button"
                onClick={() => handleRunAgent(false)}
                disabled={agentRunning}
                className="inline-flex items-center gap-1 sm:gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-extrabold transition shadow-xs disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <Play size={11} className={`sm:w-[13px] sm:h-[13px] shrink-0 ${agentRunning ? "animate-spin" : ""}`} />
                <span className="sm:hidden">{agentRunning ? "..." : "Scan"}</span>
                <span className="hidden sm:inline">{agentRunning ? "Scanning..." : "Scan Jobs"}</span>
              </button>

              {/* In-App Notification Bell Dropdown (Job & Support/Live Chat Notifications) */}
              <NotificationBellMenu
                user={user}
                isAdminUser={isAdminUser}
                unreadBadgeOverride={inboxUnreadCount}
                onUnreadSummaryChange={({ unreadInbox }) => {
                  if (typeof unreadInbox === "number") {
                    setInboxUnreadCount(unreadInbox);
                  }
                }}
                onOpenAdminChat={(targetUid) => {
                  setAdminChatFocusUserId(targetUid);
                  selectTab("admin");
                }}
                onOpenUserSupportChat={() => {
                  setSettingsSubTabIntent("help");
                  setOpenLiveChatSignal((n) => n + 1);
                  selectTab("account");
                }}
                onOpenInbox={() => selectTab("inbox")}
              />

              {/* Top Header User Profile Chip (Shows signed-in display name e.g. Muhammad Ali) */}
              <button
                type="button"
                onClick={() => selectTab("account")}
                title="Open Account Settings"
                className="hidden md:inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 transition cursor-pointer shrink-0 max-w-[210px]"
              >
                <UserAvatar user={user} src={profileAvatar} size="sm" />
                <span className="text-xs font-extrabold text-slate-800 truncate">
                  {user?.full_name || "Muhammad Ali"}
                </span>
                <ChevronDown size={13} className="text-slate-400 shrink-0" />
              </button>

              {/* Compact Mobile Timer Readout */}
              {isTimerLoaded && (
                <span
                  className={`lg:hidden font-mono text-[10px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-1 rounded-md sm:rounded-lg border tabular-nums whitespace-nowrap ${
                    isAutoTimerEnabled
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-100 text-slate-500 border-slate-200"
                  }`}
                >
                  {isAutoTimerEnabled ? formatCountdown(secondsLeft) : "OFF"}
                </span>
              )}

              {/* Mobile Hamburger Menu Button */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition cursor-pointer shrink-0"
                aria-label="Open navigation menu"
              >
                <Menu size={18} />
              </button>
            </div>
          </div>

          {/* MOBILE ACTIVE SECTION INDICATOR BAR (< lg — Clearly highlights Dashboard, CV Section, etc.) */}
          <div className="lg:hidden border-t border-slate-200/80 bg-slate-50/90 px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B4F35] text-white text-xs font-extrabold tracking-tight shadow-2xs shrink-0 max-w-full">
                <ActiveSectionIcon size={13} className="text-emerald-200 shrink-0" />
                <span className="truncate">{activeSectionTitle}</span>
              </span>
              {activeTab === "cvs" && (
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-[#0B4F35] border border-emerald-200 shrink-0">
                  {cvs.length}/4 CVs
                </span>
              )}
              {isAdminUser && (
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                  Admin
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="text-[11px] font-bold text-slate-600 hover:text-[#0B4F35] px-2 py-1 rounded-lg bg-white border border-slate-200 transition cursor-pointer shrink-0"
            >
              Switch Section
            </button>
          </div>
        </header>

        {/* MOBILE DRAWER BACKDROP */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 lg:hidden"
          />
        )}

        {/* FLOATING POP-UP TOAST NOTIFICATION */}
        {toast && (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`fixed ${
              hasFloatingSaveBar ? "bottom-20 sm:bottom-24" : "bottom-4 sm:bottom-6"
            } left-4 right-4 sm:left-auto sm:right-6 z-[60] max-w-md sm:w-auto sm:min-w-[320px] rounded-2xl shadow-2xl border px-4 py-3.5 sm:px-5 sm:py-4 flex items-start gap-3 backdrop-blur-md transition-all duration-300 ${
              toast.type === "error"
                ? "bg-rose-600/95 border-rose-400 text-white shadow-rose-900/20"
                : "bg-emerald-600/95 border-emerald-400 text-white shadow-emerald-900/20"
            }`}
          >
            <div className="p-1.5 sm:p-2 rounded-xl bg-white/20 shrink-0 mt-0.5">
              {toast.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-white/85">
                {toast.type === "error" ? "Action Required / Error" : "Success"}
              </p>
              <p className="text-xs sm:text-sm font-bold text-white leading-snug mt-0.5 break-words">
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition shrink-0"
              title="Dismiss notification"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* RESPONSIVE MOBILE SLIDE-OUT DRAWER (< lg — ROYAL GREEN THEME) */}
        <aside
          className={`jh-royal-sidebar fixed inset-y-0 right-0 z-50 w-[300px] max-w-[85vw] h-[100dvh] bg-gradient-to-b from-[#0B4F35] via-[#08422C] to-[#063825] text-white flex flex-col justify-between p-5 border-l border-[#146C4B] select-none shadow-2xl overflow-y-auto transition-transform duration-300 ease-out lg:hidden ${
            mobileMenuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#146C4B]/75">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar user={user} src={profileAvatar} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                    {user.full_name}
                    {isAdminUser && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-amber-400/20 text-amber-200 border border-amber-300/40 rounded font-extrabold uppercase shrink-0">
                        Admin
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-emerald-100/75 truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            <nav className="mt-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const isAmber = item.accent === "amber";
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition ${
                      isActive
                        ? isAmber
                          ? "bg-amber-400/20 text-amber-100 font-bold border border-amber-300/45"
                          : "bg-[#168058] text-white font-bold border border-emerald-300/40 shadow-xs"
                        : "font-semibold text-white/[0.84] hover:bg-white/10 hover:text-white border border-transparent"
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon
                        size={17}
                        className={
                          isActive
                            ? isAmber
                              ? "text-amber-300 shrink-0"
                              : "text-white shrink-0"
                            : "text-emerald-200/80 shrink-0"
                        }
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.locked ? (
                      <span
                        title="Working in Process — Coming Soon"
                        className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40 shrink-0"
                      >
                        <Lock size={10} />
                        Soon
                      </span>
                    ) : typeof item.badge === "number" && (
                      <span
                        className={`text-xs font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                          isActive
                            ? "bg-white text-[#0B4F35]"
                            : item.id === "inbox"
                            ? "bg-emerald-300 text-[#052E1E]"
                            : "bg-white/15 text-emerald-50 border border-white/15"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 mt-6 pt-4 border-t border-[#146C4B]/75">
            <div className="bg-[#052E1E]/65 border border-[#146C4B]/80 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-50">
                <span className="flex items-center gap-1.5">
                  <Timer size={14} className="text-emerald-300" />
                  Auto-Scan Timer
                </span>
                <span className="font-mono text-emerald-300">
                  {isTimerLoaded ? (isAutoTimerEnabled ? formatCountdown(secondsLeft) : "OFF") : ""}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={timerIntervalDraft}
                  onChange={(e) => setTimerIntervalDraft(Number(e.target.value))}
                  className="flex-1 bg-white border border-emerald-200/60 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800"
                >
                  {INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.seconds} value={opt.seconds}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={savingTimer}
                  onClick={handleSaveTimerSetting}
                  className="px-3 py-1.5 rounded-lg bg-[#168058] hover:bg-[#1C9467] border border-emerald-300/35 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  {savingTimer ? "..." : "Save"}
                </button>
              </div>
              {isAdminUser && (
                <label className="flex items-center gap-2 text-xs text-emerald-100/85 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={forceRefreshScan}
                    onChange={(e) => setForceRefreshScan(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-emerald-400"
                  />
                  <span>Force Refresh (Bypass 18h Cache)</span>
                </label>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleRunAgent(false);
              }}
              disabled={agentRunning}
              className="w-full flex items-center justify-center gap-2 bg-[#168058] hover:bg-[#1C9467] border border-emerald-300/40 text-white py-2.5 px-4 rounded-xl text-sm font-extrabold transition disabled:opacity-60"
            >
              <Play size={16} className={agentRunning ? "animate-spin" : ""} />
              {agentRunning ? "Scanning..." : "Scan Jobs Now"}
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                handleLogout();
              }}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-50 hover:text-rose-100 hover:bg-rose-500/25 border border-[#146C4B]/80 hover:border-rose-300/45 bg-white/[0.08] transition cursor-pointer"
            >
              <LogOut size={14} />
              Sign Out
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT CANVAS */}
        <main
          className={`flex-1 w-full mx-auto space-y-6 ${
            activeTab !== "admin"
              ? "max-w-[1600px] px-3 sm:px-4 lg:px-5 py-4"
              : "max-w-[1280px] px-4 sm:px-6 lg:px-8 py-6"
          }`}
        >
          {/* SECTION 1: DASHBOARD OVERVIEW (Redesigned SaaS Multi-Column Bento) */}
          {activeTab === "dashboard" && (
            <DashboardWorkspace
              user={user}
              stats={stats}
              jobs={jobs}
              cvs={cvs}
              logs={logs}
              isTimerLoaded={isTimerLoaded}
              isAutoTimerEnabled={isAutoTimerEnabled}
              secondsLeft={secondsLeft}
              formatCountdown={formatCountdown}
              agentRunning={agentRunning}
              onRunAgent={handleRunAgent}
              onNavigateTab={selectTab}
              onReloadAll={loadAll}
              onSelectJobModal={setSelectedJobModal}
              showToast={showToast}
            />
          )}

        {/* TAB 1: DISCOVERED JOBS (Redesigned Split-View Job Board) */}
        {activeTab === "jobs" && (
          <JobListWorkspace
            jobs={jobs}
            cvs={cvs}
            groupedSourceSections={groupedSourceSections}
            loading={loading}
            minScore={minScore}
            setMinScore={setMinScore}
            jobTypeFilter={jobTypeFilter}
            setJobTypeFilter={setJobTypeFilter}
            workMode={workMode}
            setWorkMode={setWorkMode}
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            isAdminUser={isAdminUser}
            lastScanCacheNote={lastScanCacheNote}
            agentRunning={agentRunning}
            refreshNowCooldownUntil={refreshNowCooldownUntil}
            onRunAgent={handleRunAgent}
            onClearJobs={handleClearJobs}
            onStatusChange={handleStatusChange}
            onOpenAICoverLetter={(job) => openJobModalWithReset(job, true)}
            onNavigateTab={selectTab}
            getPostedDateLabel={getPostedDateLabel}
            getDeadlineInfo={getDeadlineInfo}
            showToast={showToast}
          />
        )}

        {/* TAB 2: CV MANAGEMENT (Redesigned 3-Column CV Intelligence Workspace) */}
        {activeTab === "cvs" && (
          <div ref={cvListRef}>
            <CVWorkspace
              cvs={cvs}
              settings={settings}
              cvName={cvName}
              setCvName={setCvName}
              targetRole={targetRole}
              setTargetRole={setTargetRole}
              cvFile={cvFile}
              setCvFile={setCvFile}
              cvFileInputRef={cvFileInputRef}
              uploading={uploading}
              uploadStage={uploadStage}
              highlightedCvId={highlightedCvId}
              reanalyzingId={reanalyzingId}
              atsCheckingId={atsCheckingId}
              onUploadCV={handleUploadCV}
              onReanalyzeCV={handleReanalyzeCV}
              onAtsCheckCV={handleAtsCheckCV}
              onDeleteCV={handleDeleteCV}
              onActivateCV={handleActivateCV}
              showToast={showToast}
            />
          </div>
        )}

        {/* SECTIONS 4-6 SETTINGS FORM: AI & SOURCES + EMAIL & WHATSAPP ALERTS */}
        {["ai", "email", "whatsapp", "settings"].includes(activeTab) && settings && (
          <form onSubmit={handleSaveSettings} className="space-y-5 pb-28 sm:pb-24">
            {(activeTab === "ai" || activeTab === "settings") && (() => {
              const activeSourcesCount = [
                Boolean(settings.enable_jsearch),
                Boolean(settings.ai_enabled && currentProvider === "groq" && settings.enable_ai_web_search),
                Boolean(settings.ai_enabled && (currentProvider === "ollama" || (settings.ai_api_key || "").trim()) && settings.enable_llm_web_search),
                Boolean(settings.enable_linkedin_public),
                Boolean(settings.enable_jobspy_public),
              ].filter(Boolean).length;
              const selectedModelLabel =
                (AI_MODEL_OPTIONS[currentProvider] || []).find(
                  (m) => m.value === (settings.ai_model || "auto")
                )?.label || settings.ai_model || "Auto";

              return (
                <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
                  {/* TOP HEADER BANNER */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Cpu size={21} />
                      </div>
                      <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                          AI &amp; Sources
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                          Configure your LLM intelligence engine, job discovery sources, and IT / Non-IT category filters.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                          settings.ai_enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            settings.ai_enabled ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                          }`}
                        />
                        {settings.ai_enabled
                          ? `LLM ON • ${currentProvider.toUpperCase()}`
                          : "LLM OFF"}
                      </span>
                      <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100">
                        {activeSourcesCount}/5 Sources Active
                      </span>
                      <button
                        type="submit"
                        disabled={loading || savingSettings}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-xs transition cursor-pointer"
                      >
                        {savingSettings ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <CheckCircle size={14} />
                        )}
                        {savingSettings ? "Saving..." : "Save Settings"}
                      </button>
                    </div>
                  </div>

                  {/* LLM CONFIGURATION CARD (Crisp White & Soft Indigo Frame) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                          <Bot size={20} />
                        </div>
                        <div className="min-w-0">
                          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex flex-wrap items-center gap-2">
                            AI LLM Intelligence Engine
                            <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#5B4CE6] border border-[#E0E7FF]">
                              {selectedModelLabel.split("(")[0].trim()}
                            </span>
                          </h2>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {isAdminUser
                              ? "Enabling the LLM extracts cleaner job listings and powers shared Groq sources."
                              : "Enhances CV matching, semantic job extraction, and WhatsApp AI Agent intelligence."}
                          </p>
                        </div>
                      </div>

                      <label className="inline-flex items-center justify-between sm:justify-start gap-2.5 bg-[#F5F3FF] px-4 py-2 rounded-full border border-[#DDD6FE] cursor-pointer shrink-0">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-800">
                          Enable AI LLM
                        </span>
                        <input
                          type="checkbox"
                          checked={Boolean(settings.ai_enabled)}
                          onChange={(e) => setSettings({ ...settings, ai_enabled: e.target.checked })}
                          className="w-4 h-4 accent-[#5B4CE6]"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl bg-[#F5F3FF] border border-[#E0E7FF] px-4 py-3 text-xs sm:text-sm text-[#4338CA] leading-relaxed">
                      <strong className="font-extrabold">Tip:</strong>{" "}
                      {isAdminUser ? (
                        "Enabling Groq here automatically shares your API key with Source 2 and Source 3 below."
                      ) : (
                        <>
                          Recommended for best job search &amp; CV matching — get a free API key from{" "}
                          <a
                            href="https://console.groq.com"
                            target="_blank"
                            rel="noreferrer"
                            className="underline font-extrabold text-[#5B4CE6] hover:text-indigo-900"
                          >
                            Groq Console
                          </a>
                          .
                        </>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                          AI Provider
                        </label>
                        <select
                          value={currentProvider}
                          onChange={(e) => {
                            const nextProv = e.target.value;
                            const defaultModel = AI_MODEL_OPTIONS[nextProv]?.[0]?.value || "auto";
                            setSettings({
                              ...settings,
                              ai_provider: nextProv,
                              ai_model: defaultModel,
                            });
                            setLlmKeyStatus({
                              verified: false,
                              verifiedKey: "",
                              verifiedProvider: "",
                              testing: false,
                              error: "",
                              message: "",
                            });
                          }}
                          className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#5B4CE6] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none"
                        >
                          <option value="groq">Groq Cloud API (console.groq.com)</option>
                          <option value="gemini">Google Gemini API (aistudio.google.com)</option>
                          <option value="openrouter">OpenRouter Free Models (openrouter.ai)</option>
                          <option value="nvidia">NVIDIA NIM API (build.nvidia.com)</option>
                          <option value="ollama">Ollama Local PC (100% Free)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                          AI Model
                        </label>
                        <select
                          value={settings.ai_model || AI_MODEL_OPTIONS[currentProvider]?.[0]?.value || "auto"}
                          onChange={(e) => setSettings({ ...settings, ai_model: e.target.value })}
                          className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#5B4CE6] rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 outline-none"
                        >
                          {(AI_MODEL_OPTIONS[currentProvider] || []).map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                          {currentProvider === "groq"
                            ? "Groq API Key (gsk_...)"
                            : currentProvider === "openrouter"
                            ? "OpenRouter API Key (sk-or-...)"
                            : currentProvider === "nvidia"
                            ? "NVIDIA NIM API Key (nvapi-...)"
                            : currentProvider === "ollama"
                            ? "Ollama Server URL (Optional)"
                            : "Google Gemini API Key (AIza...)"}
                        </label>
                        <div className="relative">
                          <input
                            type={currentProvider === "ollama" || showLlmApiKey ? "text" : "password"}
                            placeholder={
                              currentProvider === "groq"
                                ? "gsk_..."
                                : currentProvider === "openrouter"
                                ? "sk-or-v1-..."
                                : currentProvider === "nvidia"
                                ? "nvapi-..."
                                : currentProvider === "ollama"
                                ? "http://localhost:11434"
                                : "AIza..."
                            }
                            value={settings.ai_api_key || ""}
                            onChange={(e) => {
                              setSettings({ ...settings, ai_api_key: e.target.value });
                              setLlmKeyStatus({
                                verified: false,
                                verifiedKey: "",
                                verifiedProvider: "",
                                testing: false,
                                error: "",
                                message: "",
                              });
                            }}
                            className="w-full bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#5B4CE6] rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-slate-900 placeholder-slate-400 outline-none"
                          />
                          {currentProvider !== "ollama" && (
                            <button
                              type="button"
                              onClick={() => setShowLlmApiKey((v) => !v)}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                              aria-label={showLlmApiKey ? "Hide API key" : "Show API key"}
                            >
                              {showLlmApiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* LLM Validation & Guide Controls */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {settings.ai_enabled && (
                          <button
                            type="button"
                            disabled={llmKeyStatus.testing || savingSettings}
                            onClick={handleTestAndSaveLlm}
                            className="inline-flex items-center gap-1.5 bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 text-white font-bold px-4 py-2 rounded-xl text-xs transition cursor-pointer"
                          >
                            {llmKeyStatus.testing ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle size={13} />
                            )}
                            {llmKeyStatus.testing ? "Testing..." : "Test & Save Key"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={aiTesting}
                          onClick={handleTestAIConnection}
                          className="inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 font-bold px-4 py-2 rounded-xl text-xs transition cursor-pointer disabled:opacity-60"
                        >
                          <Sparkles size={13} />
                          {aiTesting ? "Testing LLM..." : "Test AI Connection"}
                        </button>
                        {settings.ai_enabled && (
                          <button
                            type="button"
                            onClick={() => setShowLlmGuideVideo((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold px-3.5 py-2 rounded-xl text-xs transition cursor-pointer"
                          >
                            <Play size={12} />
                            {showLlmGuideVideo ? "Hide API Guide" : "Watch API Guide"}
                          </button>
                        )}
                      </div>
                      <div className="text-xs font-bold">
                        {llmKeyStatus.message && (
                          <span className="text-emerald-700">{llmKeyStatus.message}</span>
                        )}
                        {llmKeyStatus.error && (
                          <span className="text-rose-600">{llmKeyStatus.error}</span>
                        )}
                      </div>
                    </div>

                    {settings.ai_enabled && showLlmGuideVideo && (
                      <div className="w-full aspect-video max-w-2xl rounded-2xl overflow-hidden border border-slate-200 bg-black shadow-sm">
                        <iframe
                          src={toYouTubeEmbedUrl(LLM_GUIDE_VIDEO_URL)}
                          title="How to get your LLM API key in 2 minutes"
                          className="w-full h-full"
                          loading="lazy"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      </div>
                    )}

                    {/* Query & Match Filtering Toggle */}
                    <label className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 flex items-start sm:items-center justify-between gap-3 cursor-pointer">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                          Use LLM for Job Search Query &amp; Match Filtering
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Refines field/city/level matching using your saved AI key, with automatic deterministic fallback if offline.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.ai_search_filter_enabled)}
                        onChange={(e) =>
                          setSettings({ ...settings, ai_search_filter_enabled: e.target.checked })
                        }
                        className="w-4 h-4 accent-[#5B4CE6] shrink-0 mt-1 sm:mt-0"
                      />
                    </label>
                  </div>

                  {/* JOB SOURCES GRID (SOURCES 1–5 + SOURCE 6 COMING SOON) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                          <Key size={18} className="text-[#5B4CE6] shrink-0" />
                          1. Job Sources (Sources 1–5)
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Combine free-tier API sources (1–3) with direct zero-API sources (4–5) for maximum coverage.
                        </p>
                      </div>
                      <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100">
                        {activeSourcesCount} Active
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {/* SOURCE 1: JSEARCH (RAPIDAPI) */}
                      {(() => {
                        const s1On = Boolean(settings.enable_jsearch);
                        const s1HasKey = Boolean((settings.jsearch_api_key || "").trim());
                        const s1Badge = !s1On
                          ? { text: "Disabled", cls: "bg-slate-100 text-slate-600 border-slate-200" }
                          : s1HasKey
                          ? { text: "Active", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" }
                          : { text: "Validation Required", cls: "bg-amber-50 text-amber-800 border-amber-200" };
                        return (
                          <div className={`p-4 rounded-2xl border space-y-3 transition ${s1On ? "bg-white border-indigo-200 shadow-2xs" : "bg-slate-50/70 border-slate-200"}`}>
                            <label className="flex items-start justify-between gap-3 cursor-pointer">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-extrabold text-slate-900">
                                    Source 1: JSearch (RapidAPI)
                                  </span>
                                  <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${s1Badge.cls}`}>
                                    {s1Badge.text}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  Best results (free-tier RapidAPI key • ~200 scans/month • 0–20 jobs/scan).
                                </p>
                              </div>
                              <input
                                type="checkbox"
                                checked={s1On}
                                onChange={(e) => setSettings({ ...settings, enable_jsearch: e.target.checked })}
                                className="w-5 h-5 accent-[#5B4CE6] shrink-0 mt-0.5"
                              />
                            </label>

                            {s1On && (
                              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="password"
                                    placeholder="Paste your RapidAPI key..."
                                    value={settings.jsearch_api_key || ""}
                                    onChange={(e) => {
                                      setSettings({ ...settings, jsearch_api_key: e.target.value });
                                      setJsearchKeyStatus({
                                        verified: false,
                                        verifiedKey: "",
                                        testing: false,
                                        error: "",
                                        message: "",
                                      });
                                    }}
                                    className="flex-1 border border-slate-200 focus:border-[#5B4CE6] rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-900 bg-slate-50 focus:bg-white outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={jsearchKeyStatus.testing || savingSettings}
                                    onClick={handleTestAndSaveJSearch}
                                    className="inline-flex items-center justify-center gap-1.5 bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition cursor-pointer shrink-0"
                                  >
                                    {jsearchKeyStatus.testing ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                                    {jsearchKeyStatus.testing ? "Testing..." : "Test & Save"}
                                  </button>
                                </div>
                                {jsearchKeyStatus.message && <p className="text-xs font-bold text-emerald-700">{jsearchKeyStatus.message}</p>}
                                {jsearchKeyStatus.error && <p className="text-xs font-bold text-rose-600">{jsearchKeyStatus.error}</p>}
                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                  <span>
                                    Get free key from{" "}
                                    <a href="https://rapidapi.com" target="_blank" rel="noopener noreferrer" className="font-bold text-[#5B4CE6] underline">
                                      RapidAPI
                                    </a>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setShowJsearchGuideVideo((prev) => !prev)}
                                    className="font-bold text-[#5B4CE6] hover:underline cursor-pointer"
                                  >
                                    {showJsearchGuideVideo ? "Hide guide" : "Watch guide"}
                                  </button>
                                </div>
                                {showJsearchGuideVideo && (
                                  <div className="w-full aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black">
                                    <iframe
                                      src={toYouTubeEmbedUrl(JSEARCH_GUIDE_VIDEO_URL)}
                                      title="How to get your RapidAPI key"
                                      className="w-full h-full"
                                      loading="lazy"
                                      allowFullScreen
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* SOURCE 2: SEARCH API (TAVILY / SERPER) + GROQ */}
                      {(() => {
                        const isLlmOnForS2 = Boolean(settings.ai_enabled);
                        const isGroqSelectedForS2 = currentProvider === "groq";
                        const isS2Unlocked = isLlmOnForS2 && isGroqSelectedForS2;
                        const isS2Active = isS2Unlocked && Boolean(settings.enable_ai_web_search);
                        const s2HasKey = Boolean((settings.ai_web_search_api_key || "").trim());
                        const tavilyEmbedUrl = toYouTubeEmbedUrl(TAVILY_GUIDE_VIDEO_URL);
                        const s2LockMessage = !isLlmOnForS2
                          ? "Locked: Enable AI LLM above first."
                          : "Locked: Select Groq as AI provider above to unlock.";
                        const s2Badge = !isS2Unlocked
                          ? { text: "Locked", cls: "bg-amber-50 text-amber-800 border-amber-200" }
                          : !isS2Active
                          ? { text: "Disabled", cls: "bg-slate-100 text-slate-600 border-slate-200" }
                          : s2HasKey
                          ? { text: "Active", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" }
                          : { text: "Validation Required", cls: "bg-amber-50 text-amber-800 border-amber-200" };
                        return (
                          <div
                            aria-disabled={!isS2Unlocked}
                            className={`p-4 rounded-2xl border space-y-3 transition ${
                              !isS2Unlocked
                                ? "bg-slate-100/80 border-dashed border-slate-300 opacity-75"
                                : isS2Active
                                ? "bg-white border-violet-200 shadow-2xs"
                                : "bg-slate-50/70 border-slate-200"
                            }`}
                          >
                            <label className={`flex items-start justify-between gap-3 ${isS2Unlocked ? "cursor-pointer" : "cursor-not-allowed select-none"}`}>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-extrabold text-slate-900">
                                    Source 2: Search API + Groq
                                  </span>
                                  <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${s2Badge.cls}`}>
                                    {s2Badge.text}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  {isS2Unlocked
                                    ? "Tavily or Serper API key + Groq extraction (0–15 jobs/scan)."
                                    : s2LockMessage}
                                </p>
                              </div>
                              <input
                                type="checkbox"
                                disabled={!isS2Unlocked}
                                checked={isS2Active}
                                onChange={(e) => {
                                  if (!isS2Unlocked) return;
                                  const nextChecked = e.target.checked;
                                  setSettings({ ...settings, enable_ai_web_search: nextChecked });
                                  if (!nextChecked) setGeminiGroundingKeyStatus((prev) => ({ ...prev, error: "" }));
                                }}
                                className="w-5 h-5 accent-[#5B4CE6] shrink-0 mt-0.5"
                              />
                            </label>

                            {isS2Active && (
                              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="password"
                                    placeholder="Tavily (tvly-...) or Serper Search API key"
                                    value={settings.ai_web_search_api_key || ""}
                                    onChange={(e) => {
                                      setSettings({ ...settings, ai_web_search_api_key: e.target.value });
                                      setGeminiGroundingKeyStatus({
                                        verified: false,
                                        verifiedKey: "",
                                        testing: false,
                                        error: "",
                                        message: "",
                                      });
                                    }}
                                    className={`flex-1 border rounded-xl px-3.5 py-2 text-xs sm:text-sm outline-none ${
                                      !s2HasKey
                                        ? "bg-white border-rose-300 ring-1 ring-rose-200"
                                        : "bg-slate-50 focus:bg-white border-slate-200 focus:border-[#5B4CE6]"
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    disabled={geminiGroundingKeyStatus.testing || savingSettings}
                                    onClick={handleTestGeminiGroundingKey}
                                    className="inline-flex items-center justify-center gap-1.5 bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-50 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition cursor-pointer shrink-0"
                                  >
                                    {geminiGroundingKeyStatus.testing ? <RefreshCw size={13} className="animate-spin" /> : <CheckCircle size={13} />}
                                    {geminiGroundingKeyStatus.testing ? "Testing..." : "Test"}
                                  </button>
                                </div>
                                {!s2HasKey && (
                                  <p className="text-xs font-bold text-rose-600">
                                    Required: Enter your Tavily or Serper API key before saving.
                                  </p>
                                )}
                                {geminiGroundingKeyStatus.message && <p className="text-xs font-bold text-emerald-700">{geminiGroundingKeyStatus.message}</p>}
                                {geminiGroundingKeyStatus.error && <p className="text-xs font-bold text-rose-600">{geminiGroundingKeyStatus.error}</p>}
                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                  <span>
                                    Free key from{" "}
                                    <a href="https://tavily.com" target="_blank" rel="noopener noreferrer" className="font-bold text-[#5B4CE6] underline">
                                      Tavily
                                    </a>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setShowGeminiGroundingGuideVideo((prev) => !prev)}
                                    className="font-bold text-[#5B4CE6] hover:underline cursor-pointer"
                                  >
                                    {showGeminiGroundingGuideVideo ? "Hide guide" : "Quick guide"}
                                  </button>
                                </div>
                                {showGeminiGroundingGuideVideo && (
                                  tavilyEmbedUrl ? (
                                    <div className="w-full aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black">
                                      <iframe src={tavilyEmbedUrl} title="Tavily API key guide" className="w-full h-full" loading="lazy" allowFullScreen />
                                    </div>
                                  ) : (
                                    <div className="rounded-xl bg-[#F5F3FF] border border-[#E0E7FF] p-3 text-[11px] text-slate-700 space-y-1">
                                      <p className="font-extrabold text-[#4338CA]">Get free Tavily key (`tvly-...`):</p>
                                      <p>Sign in at <a href="https://app.tavily.com/home" target="_blank" rel="noreferrer" className="underline font-bold text-[#5B4CE6]">app.tavily.com/home</a> → API Keys → copy &amp; Test.</p>
                                    </div>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* SOURCE 3: WEB SEARCH + ANY LLM */}
                      {(() => {
                        const isAnyLlmReady =
                          Boolean(settings.ai_enabled) &&
                          (currentProvider === "ollama" || Boolean((settings.ai_api_key || "").trim()));
                        const isS3On = isAnyLlmReady && Boolean(settings.enable_llm_web_search);
                        return (
                          <div
                            aria-disabled={!isAnyLlmReady}
                            className={`p-4 rounded-2xl border space-y-3 transition ${
                              !isAnyLlmReady
                                ? "bg-slate-100/80 border-dashed border-slate-300 opacity-75"
                                : isS3On
                                ? "bg-white border-emerald-200 shadow-2xs"
                                : "bg-slate-50/70 border-slate-200"
                            }`}
                          >
                            <label className={`flex items-start justify-between gap-3 ${isAnyLlmReady ? "cursor-pointer" : "cursor-not-allowed select-none"}`}>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-sm font-extrabold text-slate-900">
                                    Source 3: Web Search + LLM
                                  </span>
                                  <span
                                    className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                                      !isAnyLlmReady
                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                        : isS3On
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-slate-100 text-slate-600 border-slate-200"
                                    }`}
                                  >
                                    {!isAnyLlmReady ? "Locked" : isS3On ? "Active" : "Disabled"}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-500">
                                  {isAnyLlmReady
                                    ? `Uses your active ${currentProvider.toUpperCase()} LLM for web search (4–25 jobs/scan).`
                                    : "Locked: Enable AI LLM above first."}
                                </p>
                              </div>
                              <input
                                type="checkbox"
                                disabled={!isAnyLlmReady}
                                checked={isS3On}
                                onChange={(e) => {
                                  if (!isAnyLlmReady) return;
                                  setSettings({ ...settings, enable_llm_web_search: e.target.checked });
                                }}
                                className="w-5 h-5 accent-emerald-600 shrink-0 mt-0.5"
                              />
                            </label>
                            {isS3On && (
                              <input
                                type="password"
                                placeholder="Optional Tavily/Serper key (leave blank for free DuckDuckGo)"
                                value={settings.web_search_api_key || ""}
                                onChange={(e) => setSettings({ ...settings, web_search_api_key: e.target.value })}
                                className="w-full border border-slate-200 focus:border-[#5B4CE6] rounded-xl px-3.5 py-2 text-xs text-slate-900 bg-slate-50 focus:bg-white outline-none"
                              />
                            )}
                          </div>
                        );
                      })()}

                      {/* SOURCE 4: LINKEDIN PUBLIC JOBS */}
                      <div className={`p-4 rounded-2xl border transition ${settings.enable_linkedin_public ? "bg-white border-sky-200 shadow-2xs" : "bg-slate-50/70 border-slate-200"}`}>
                        <label className="flex items-start justify-between gap-3 cursor-pointer">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-extrabold text-slate-900">
                                Source 4: LinkedIn Public Jobs
                              </span>
                              <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${settings.enable_linkedin_public ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
                                {settings.enable_linkedin_public ? "Active" : "Disabled"}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                                Zero-API
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              Direct toggle — fetches public LinkedIn listings with no API key needed (0–25 jobs/scan).
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={Boolean(settings.enable_linkedin_public)}
                            onChange={(e) => setSettings({ ...settings, enable_linkedin_public: e.target.checked })}
                            className="w-5 h-5 accent-[#5B4CE6] shrink-0 mt-0.5"
                          />
                        </label>
                      </div>

                      {/* SOURCE 5: JOBSPY PUBLIC */}
                      <div className={`p-4 rounded-2xl border transition ${settings.enable_jobspy_public ? "bg-white border-cyan-200 shadow-2xs" : "bg-slate-50/70 border-slate-200"}`}>
                        <label className="flex items-start justify-between gap-3 cursor-pointer">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-extrabold text-slate-900">
                                Source 5: JobSpy (Indeed &amp; Glassdoor)
                              </span>
                              <span className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${settings.enable_jobspy_public ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"}`}>
                                {settings.enable_jobspy_public ? "Active" : "Disabled"}
                              </span>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200">
                                Zero-API
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              Direct toggle — fetches public Indeed &amp; Glassdoor postings with no API key (0–40 jobs/scan).
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={Boolean(settings.enable_jobspy_public)}
                            onChange={(e) => setSettings({ ...settings, enable_jobspy_public: e.target.checked })}
                            className="w-5 h-5 accent-[#5B4CE6] shrink-0 mt-0.5"
                          />
                        </label>
                      </div>

                      {/* SOURCE 6: COMING SOON */}
                      <div aria-disabled="true" className="p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-100/75 opacity-70 pointer-events-none select-none">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-extrabold text-slate-600">
                                Source 6: Global Remote API
                              </span>
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                Currently Unavailable
                              </span>
                            </div>
                            <p className="text-xs text-slate-500">
                              Remotive &amp; Arbeitnow remote feed — coming soon.
                            </p>
                          </div>
                          <input type="checkbox" disabled checked={false} readOnly tabIndex={-1} className="w-5 h-5 accent-slate-400 shrink-0 mt-0.5" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 2: MUTUALLY EXCLUSIVE IT vs NON-IT FILTER BLOCKS */}
                  <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                          2. Job Category Filters (Choose IT Block OR Non-IT Block)
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Mutually exclusive tracks — selecting one automatically switches off the other.
                        </p>
                      </div>
                      <span className="text-[11px] font-bold uppercase px-2.5 py-1 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100">
                        Mutually Exclusive
                      </span>
                    </div>

                    {/* BLOCK A: IT & COMPUTER SCIENCE */}
                    <div
                      className={`p-4 sm:p-5 rounded-2xl border-2 transition-all space-y-4 ${
                        activeBlock === "it"
                          ? "border-[#5B4CE6] bg-[#F5F3FF]/50 shadow-xs"
                          : "border-slate-200 bg-slate-50/60 opacity-85"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeBlock === "it"}
                            onChange={() => switchFilterBlock("it")}
                            className="w-5 h-5 accent-[#5B4CE6] shrink-0"
                          />
                          <span className="inline-flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900">
                            <Cpu size={18} className="text-[#5B4CE6] shrink-0" />
                            Block A: IT &amp; Computer Science
                          </span>
                        </label>
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-100 text-[#4338CA]">
                          Single Select (1 Active)
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {IT_OPTION_KEYS.map((opt) => {
                          const isDisabled = Boolean(opt.disabled);
                          const checked =
                            !isDisabled && activeBlock === "it" && itSelectedList[0] === opt.key;
                          return (
                            <label
                              key={opt.key}
                              aria-disabled={isDisabled}
                              className={`p-3.5 rounded-xl border flex items-start gap-3 transition ${
                                isDisabled
                                  ? "bg-slate-100/90 border-slate-200 opacity-70 cursor-not-allowed select-none"
                                  : checked
                                  ? "bg-white border-[#5B4CE6] ring-1 ring-[#5B4CE6]/25 shadow-2xs cursor-pointer"
                                  : "bg-white border-slate-200 hover:border-indigo-300 cursor-pointer"
                              }`}
                            >
                              <input
                                type="radio"
                                name="it_category_option"
                                disabled={isDisabled}
                                checked={checked}
                                onChange={() => {
                                  if (isDisabled) return;
                                  toggleItOption(opt.key);
                                }}
                                className="w-4 h-4 accent-[#5B4CE6] mt-1 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={`text-xs sm:text-sm font-extrabold ${isDisabled ? "text-slate-500" : "text-slate-900"}`}>
                                    {opt.label}
                                  </span>
                                  {opt.comingSoon && (
                                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                                      Coming Soon
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-500 mt-0.5">{opt.desc}</div>
                              </div>
                            </label>
                          );
                        })}
                      </div>

                      {(() => {
                        const isGlobalRemote =
                          activeBlock === "it" && itSelectedList[0] === "it_global_remote";
                        return (
                          <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className={isGlobalRemote ? "opacity-50" : ""}>
                                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                                  City / Pakistan Scope (IT Block)
                                </label>
                                <select
                                  disabled={isGlobalRemote}
                                  value={settings.it_city || "Overall Pakistan"}
                                  onChange={(e) =>
                                    setSettings({
                                      ...settings,
                                      active_filter_block: "it",
                                      it_city: e.target.value,
                                    })
                                  }
                                  className={`w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 ${
                                    isGlobalRemote ? "bg-slate-100 cursor-not-allowed" : "bg-white"
                                  }`}
                                >
                                  {CITY_OPTIONS.map((city) => (
                                    <option key={city} value={city}>
                                      {city}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <label
                                className={`flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl self-end w-full ${
                                  isGlobalRemote ? "bg-slate-100 opacity-50 cursor-not-allowed" : "bg-white cursor-pointer"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  disabled={isGlobalRemote}
                                  checked={!isGlobalRemote && Boolean(settings.paid_internships_only)}
                                  onChange={(e) => {
                                    if (isGlobalRemote) return;
                                    setSettings({ ...settings, paid_internships_only: e.target.checked });
                                  }}
                                  className="w-4 h-4 accent-[#5B4CE6] shrink-0"
                                />
                                <span className="text-xs sm:text-sm font-bold text-slate-800">
                                  Exclude Explicitly Unpaid Internships
                                </span>
                              </label>
                            </div>
                            {isGlobalRemote && (
                              <p className="text-xs font-semibold text-slate-500">
                                City and unpaid-internship exclusions are disabled for Global Remote mode.
                              </p>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* BLOCK B: NON-IT / 35 TOP FIELDS + OTHER */}
                    <div
                      className={`p-4 sm:p-5 rounded-2xl border-2 transition-all space-y-4 ${
                        activeBlock === "non_it"
                          ? "border-emerald-500 bg-emerald-50/40 shadow-xs"
                          : "border-slate-200 bg-slate-50/60 opacity-85"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeBlock === "non_it"}
                            onChange={() => switchFilterBlock("non_it")}
                            className="w-5 h-5 accent-emerald-600 shrink-0"
                          />
                          <span className="inline-flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-900">
                            <Compass size={18} className="text-emerald-600 shrink-0" />
                            Block B: Non-IT Top Merit Fields (35 Fields + Other)
                          </span>
                        </label>
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                          {nonItLevelsList.length}/2 Role Levels
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                            Select Field (35 Top Fields or Other)
                          </label>
                          <select
                            value={settings.non_it_selected_field || NON_IT_TOP_FIELDS[0]}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                active_filter_block: "non_it",
                                non_it_selected_field: e.target.value,
                              })
                            }
                            className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white"
                          >
                            {NON_IT_TOP_FIELDS.map((field) => (
                              <option key={field} value={field}>
                                {field}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                            City / Pakistan Scope
                          </label>
                          <select
                            value={settings.non_it_city || "Overall Pakistan"}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                active_filter_block: "non_it",
                                non_it_city: e.target.value,
                              })
                            }
                            className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-white"
                          >
                            {CITY_OPTIONS.map((city) => (
                              <option key={city} value={city}>
                                {city}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {settings.non_it_selected_field === "Other" && (
                        <div>
                          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 mb-1.5">
                            Custom Field Name
                          </label>
                          <input
                            type="text"
                            placeholder="Type your custom field (e.g. Actuarial Science, Aviation Management)..."
                            value={settings.non_it_custom_field || ""}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                active_filter_block: "non_it",
                                non_it_custom_field: e.target.value,
                              })
                            }
                            className="w-full border-2 border-emerald-400 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-white"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <label
                          className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                            activeBlock === "non_it" && nonItLevelsList.includes("regular")
                              ? "bg-white border-emerald-400 shadow-2xs"
                              : "bg-white/80 border-slate-200"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={activeBlock === "non_it" && nonItLevelsList.includes("regular")}
                            onChange={() => {
                              if (activeBlock !== "non_it") {
                                setSettings((prev) => ({
                                  ...prev,
                                  active_filter_block: "non_it",
                                  non_it_role_levels: ["regular"],
                                }));
                              } else {
                                toggleNonItLevel("regular");
                              }
                            }}
                            className="w-4 h-4 accent-emerald-600 shrink-0"
                          />
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">Regular Jobs</div>
                            <div className="text-xs text-slate-500">All general / full-time roles in selected field</div>
                          </div>
                        </label>

                        <label
                          className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                            activeBlock === "non_it" && nonItLevelsList.includes("freshers_internships")
                              ? "bg-white border-emerald-400 shadow-2xs"
                              : "bg-white/80 border-slate-200"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={activeBlock === "non_it" && nonItLevelsList.includes("freshers_internships")}
                            onChange={() => {
                              if (activeBlock !== "non_it") {
                                setSettings((prev) => ({
                                  ...prev,
                                  active_filter_block: "non_it",
                                  non_it_role_levels: ["freshers_internships"],
                                }));
                              } else {
                                toggleNonItLevel("freshers_internships");
                              }
                            }}
                            className="w-4 h-4 accent-emerald-600 shrink-0"
                          />
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">Freshers &amp; Internships</div>
                            <div className="text-xs text-slate-500">Paid &amp; unpaid internships and fresher/trainee roles</div>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* BLOCK C: WORLDWIDE APPLY (COMING SOON) */}
                    <div aria-disabled="true" className="p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-100/75 opacity-75 pointer-events-none select-none flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <Compass size={17} className="text-slate-500 shrink-0" />
                        <div>
                          <p className="text-sm font-extrabold text-slate-700">Block C: Worldwide Apply — Any Field &amp; Country</p>
                          <p className="text-xs text-slate-500">Work in progress — apply to jobs in any country, city, and field.</p>
                        </div>
                      </div>
                      <span className="text-[10.5px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        Coming Soon
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {activeTab === "email" && (() => {
              const isWaLocked = waAvailability.checked && !waAvailability.available;
              const activeEmailSlotsCount = Array.isArray(settings.recipient_email_slots)
                ? settings.recipient_email_slots.filter((s) => s.enabled && (s.email || "").trim()).length
                : (settings.recipient_emails || "").split(",").filter((x) => x.trim()).length;

              return (
                <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
                  {/* TOP HEADER BANNER */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Mail size={21} />
                      </div>
                      <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                          Email &amp; WhatsApp Alerts
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-500">
                          Manage unlimited 5-slot email digests, WhatsApp AI Agent controls, and auto-scan scheduling.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                          settings.email_enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        <Mail size={12} />
                        {settings.email_enabled ? `Email ON (${activeEmailSlotsCount}/5)` : "Email OFF"}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-full border ${
                          isWaLocked
                            ? "bg-sky-50 text-sky-800 border-sky-200"
                            : settings.whatsapp_alerts_enabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-600 border-slate-200"
                        }`}
                      >
                        {isWaLocked ? <Lock size={12} /> : <MessageCircle size={12} />}
                        {isWaLocked
                          ? "WhatsApp Unavailable"
                          : settings.whatsapp_alerts_enabled
                          ? "WhatsApp Connected"
                          : "WhatsApp OFF"}
                      </span>
                      <button
                        type="submit"
                        disabled={loading || savingSettings}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-xs transition cursor-pointer"
                      >
                        {savingSettings ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                        {savingSettings ? "Saving..." : "Save Settings"}
                      </button>
                    </div>
                  </div>

                  {/* 2-COLUMN RESPONSIVE LAYOUT */}
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                    {/* LEFT COLUMN (7 COLS): EMAIL ALERTS + SCHEDULE + TELEGRAM */}
                    <div className="xl:col-span-7 space-y-4 min-w-0">
                      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                              <Mail size={18} />
                            </span>
                            <div>
                              <h2 className="text-base font-extrabold text-slate-900">
                                {isAdminUser
                                  ? "Multi-Email Job Digest Alerts (Gmail SMTP)"
                                  : "Multi-Email Job Digest Alerts"}
                              </h2>
                              <p className="text-xs text-slate-500">
                                Unlimited email digests across up to 5 recipient slots (Slot 1 locked to login email).
                              </p>
                            </div>
                          </div>
                          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-50 border border-slate-200 cursor-pointer">
                            <span className="text-xs font-extrabold text-slate-700">
                              {settings.email_enabled ? "ON" : "OFF"}
                            </span>
                            <input
                              type="checkbox"
                              checked={settings.email_enabled}
                              onChange={(e) => setSettings({ ...settings, email_enabled: e.target.checked })}
                              className="w-4 h-4 accent-[#5B4CE6]"
                            />
                          </label>
                        </div>

                        {isAdminUser && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                Sender Gmail Address (Admin SMTP)
                              </label>
                              <input
                                type="email"
                                placeholder="yourname@gmail.com"
                                value={settings.smtp_email}
                                onChange={(e) => setSettings({ ...settings, smtp_email: e.target.value })}
                                className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                Google 16-Digit App Password
                              </label>
                              <input
                                type="password"
                                placeholder="xxxx xxxx xxxx xxxx"
                                value={settings.smtp_app_password}
                                onChange={(e) =>
                                  setSettings({ ...settings, smtp_app_password: e.target.value })
                                }
                                className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white"
                              />
                            </div>
                          </div>
                        )}

                        <RecipientEmailsInput
                          value={settings.recipient_emails || ""}
                          slots={settings.recipient_email_slots}
                          loginEmail={user?.email || ""}
                          onSlotsChange={(nextSlots) => {
                            const activeCsv = nextSlots
                              .filter((s) => s.enabled && (s.email || "").trim())
                              .map((s) => s.email.trim())
                              .join(", ");
                            setSettings((prev) => ({
                              ...prev,
                              recipient_email_slots: nextSlots,
                              recipient_emails: activeCsv,
                            }));
                          }}
                          maxEmails={5}
                        />

                        {/* Schedule & Match Threshold Row */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                          <div>
                            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                              Minimum Alert Match Score (%)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={settings.min_match_score}
                              onChange={(e) =>
                                setSettings({ ...settings, min_match_score: Number(e.target.value) })
                              }
                              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-[#5B4CE6]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                              Auto-Scan Schedule Preset
                            </label>
                            <select
                              value={settings.auto_search_enabled ? scanIntervalSec : 0}
                              onChange={(e) => {
                                const secs = Number(e.target.value);
                                const isOff = secs <= 0;
                                const matched =
                                  INTERVAL_OPTIONS.find((o) => o.seconds === secs) || INTERVAL_OPTIONS[0];
                                setSettings({
                                  ...settings,
                                  auto_search_enabled: !isOff,
                                  auto_scan_preset: matched.preset,
                                  scan_interval_seconds: secs,
                                });
                                handleIntervalChange(secs);
                              }}
                              className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 bg-slate-50 focus:bg-white outline-none focus:border-[#5B4CE6]"
                            >
                              {INTERVAL_OPTIONS.map((opt) => (
                                <option key={opt.seconds} value={opt.seconds}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <p className="text-xs text-slate-500">
                            Select Off to pause background scans. Manual scans &amp; Email digests stay unlimited.
                          </p>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                showToast("success", "Saving settings & sending test email...");
                                await updateSettings(buildSettingsPayload(settings));
                                const res = await testEmail();
                                showToast(
                                  res.sent ? "success" : "error",
                                  res.sent
                                    ? "Test email sent successfully! Check your inbox."
                                    : `Email failed: ${
                                        res.error ||
                                        (isAdminUser
                                          ? "Please check your email configuration."
                                          : "Please check your recipient email address.")
                                      }`
                                );
                              } catch (err) {
                                showToast("error", err?.response?.data?.detail || "Failed to send test email.");
                              }
                            }}
                            className="inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer"
                          >
                            <Send size={14} /> Save &amp; Send Test Email
                          </button>
                        </div>
                      </div>

                      {/* Telegram Coming Soon Notice */}
                      <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-4 flex flex-wrap items-center justify-between gap-3 opacity-80">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                            <Lock size={15} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-800">
                              Telegram Bot Alerts
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Currently unavailable in Pakistan — Coming Soon (Work in Progress).
                            </p>
                          </div>
                        </div>
                        <span className="text-[10.5px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          Locked
                        </span>
                      </div>
                    </div>

                    {/* RIGHT COLUMN (5 COLS): WHATSAPP ALERTS & AI AGENT CONTROL CARD */}
                    <div className="xl:col-span-5 space-y-4 min-w-0">
                      <div
                        className={`bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-4 transition-all ${
                          isWaLocked
                            ? "border-2 border-dashed border-sky-200"
                            : "border border-slate-200/90"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isWaLocked ? "bg-sky-50 text-sky-600" : "bg-emerald-50 text-emerald-600"}`}>
                              {isWaLocked ? <Lock size={18} /> : <MessageCircle size={18} />}
                            </span>
                            <div>
                              <h2 className="text-base font-extrabold text-slate-900">
                                WhatsApp Alerts &amp; Control
                              </h2>
                              <p className="text-xs text-slate-500">
                                {isWaLocked
                                  ? "Service temporarily offline"
                                  : "AI Agent + Deterministic Fallback Bot"}
                              </p>
                            </div>
                          </div>

                          {isWaLocked ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                              <Lock size={11} /> Currently unavailable
                            </span>
                          ) : (
                            <span
                              className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full border ${
                                (settings.whatsapp_daily_used ?? 0) >=
                                (settings.whatsapp_daily_limit ?? 4)
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              Quota: {settings.whatsapp_daily_used ?? 0}/{settings.whatsapp_daily_limit ?? 4}
                            </span>
                          )}
                        </div>

                        {isWaLocked ? (
                          <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-3 flex items-start gap-2 text-xs font-semibold text-sky-900">
                            <Lock size={14} className="text-sky-600 shrink-0 mt-0.5" />
                            <span>
                              Currently unavailable — your saved WhatsApp number and ON/OFF toggle are safely preserved and will re-enable automatically once the service reconnects.
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">
                            Up to 4 auto-scan digests/day (resets at 12:00 AM). Direct WhatsApp chat commands &amp; scans stay instant.
                          </p>
                        )}

                        <div className={`space-y-4 ${isWaLocked ? "opacity-65" : ""}`}>
                          <div>
                            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                              Linked WhatsApp Number
                            </label>
                            <input
                              type="text"
                              disabled={isWaLocked}
                              placeholder="923001234567 or 03001234567"
                              value={settings.whatsapp_number || ""}
                              onChange={(e) => {
                                if (isWaLocked) return;
                                setSettings({ ...settings, whatsapp_number: e.target.value });
                              }}
                              className={`w-full rounded-xl px-3.5 py-2.5 text-sm outline-none ${
                                isWaLocked
                                  ? "border border-slate-200 text-slate-500 bg-slate-50 cursor-not-allowed"
                                  : "border border-slate-200 focus:border-[#5B4CE6] text-slate-900 bg-slate-50 focus:bg-white"
                              }`}
                            />
                          </div>

                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3">
                            <div>
                              <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                                Enable WhatsApp Job Digests &amp; Assistant
                              </p>
                              <p className="text-[11px] text-slate-500">
                                One combined digest per scan + live two-way control.
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              disabled={isWaLocked}
                              aria-checked={Boolean(settings.whatsapp_alerts_enabled)}
                              onClick={() => {
                                if (isWaLocked) return;
                                setSettings({
                                  ...settings,
                                  whatsapp_alerts_enabled: !settings.whatsapp_alerts_enabled,
                                });
                              }}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                                isWaLocked ? "cursor-not-allowed" : "cursor-pointer"
                              } ${
                                settings.whatsapp_alerts_enabled ? "bg-emerald-500" : "bg-slate-300"
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                  settings.whatsapp_alerts_enabled ? "translate-x-6" : "translate-x-1"
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Supported WhatsApp Controls Summary Card */}
                      <div className="rounded-2xl bg-gradient-to-br from-[#F5F3FF] via-white to-[#ECFDF5]/60 border border-[#DDD6FE] p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                            <Bot size={16} className="text-[#5B4CE6]" /> Supported WhatsApp Controls
                          </h3>
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-white border border-indigo-100 text-[#5B4CE6]">
                            AI + Fallback Bot
                          </span>
                        </div>
                        <ul className="space-y-2 text-xs text-slate-600">
                          <li className="flex items-start gap-2">
                            <CheckCircle size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                            <span><strong>Voice Notes (Urdu/English):</strong> Instant <code className="px-1 rounded bg-white border border-slate-200 text-[10.5px]">Heard</code> confirmation &amp; multi-action execution when AI Agent is active.</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <CheckCircle size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                            <span><strong>Ease Apply Control:</strong> Use <code className="px-1 rounded bg-white border border-slate-200 text-[10.5px]">/easeapply</code> (on/off, mode, cap, queue, approve, retry, clear).</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <CheckCircle size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                            <span><strong>Direct CV Upload &amp; ATS Check:</strong> Send any PDF or DOCX right in WhatsApp chat for instant ATS scoring.</span>
                          </li>
                          <li className="flex items-start gap-2">
                            <CheckCircle size={13} className="text-emerald-600 shrink-0 mt-0.5" />
                            <span><strong>A–Z Category &amp; Filter Status:</strong> Query IT/Non-IT filters, cities, sources, or run manual scans anytime.</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* PER-SECTION FLOATING ROYAL GREEN ANIMATED SAVE BUTTON */}
            {(() => {
              const isEmailTab = activeTab === "email" || activeTab === "whatsapp";
              const sectionDirty = isSectionDirty(activeTab);
              const saveBtnLabel = isEmailTab ? "Save Email & Alerts" : "Save AI & Sources";
              return (
                <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50">
                  <button
                    type="submit"
                    disabled={loading || savingSettings}
                    className="save-gradient-btn text-white px-5 sm:px-6 py-3 sm:py-3.5 rounded-2xl text-sm sm:text-base font-extrabold tracking-wide border border-emerald-300/40 cursor-pointer disabled:opacity-75 disabled:cursor-wait flex items-center gap-2.5 shadow-xl"
                  >
                    {(loading || savingSettings) ? (
                      <RefreshCw size={16} className="animate-spin shrink-0" />
                    ) : sectionDirty ? (
                      <span
                        className="w-2.5 h-2.5 rounded-full bg-amber-300 animate-pulse shrink-0 shadow-[0_0_8px_rgba(252,211,77,0.85)]"
                        title="Unsaved changes in this section"
                      />
                    ) : (
                      <CheckCircle size={16} className="text-emerald-200 shrink-0" />
                    )}
                    <span>
                      {savingSettings
                        ? "Validating & Saving..."
                        : loading
                        ? "Saving..."
                        : saveBtnLabel}
                    </span>
                  </button>
                </div>
              );
            })()}
          </form>
        )}

        {/* TAB 4: SCAN HISTORY (Redesigned Clean Light Workspace) */}
        {activeTab === "logs" && (
          <ScanHistoryWorkspace
            logs={logs}
            stats={stats}
            isAdminUser={isAdminUser}
            logsLoading={logsLoading}
            clearingLogs={clearingLogs}
            expandedLogRuns={expandedLogRuns}
            toggleLogRun={toggleLogRun}
            groupAgentLogs={groupAgentLogs}
            parseLogEntry={parseLogEntry}
            onRefreshLogs={handleRefreshLogs}
            onClearLogs={handleClearLogs}
          />
        )}

        {/* TAB 5: ACCOUNT & SECURITY SETTINGS */}
        {/* DEDICATED EASE APPLY SECTION */}
        {activeTab === "ease-apply" && (
          <EaseApplySection
            user={user}
            jobs={jobs}
            cvs={cvs}
            stats={stats}
            settings={settings}
            onGoToCVs={() => selectTab("cvs")}
            onGoToJobs={() => selectTab("jobs")}
            showToast={showToast}
          />
        )}

        {/* DEDICATED ANALYTICS SECTION (DIRECTLY BELOW EASE APPLY IN SIDEBAR) */}
        {activeTab === "analytics" && (
          <EaseApplyAnalytics
            jobs={jobs}
            cvs={cvs}
            stats={stats}
            onGoToCVs={() => selectTab("cvs")}
            onGoToJobs={() => selectTab("jobs")}
          />
        )}

        {/* DEDICATED INBOX SECTION (DIRECTLY BELOW ANALYTICS IN SIDEBAR) */}
        {activeTab === "inbox" && (
          <InboxWorkspace
            jobs={jobs}
            onNavigateTab={selectTab}
            onOpenJobModal={setSelectedJobModal}
            onUnreadCountChange={setInboxUnreadCount}
            showToast={showToast}
          />
        )}

        {/* DEDICATED DOWNLOAD APP SECTION (BELOW SCAN HISTORY, ABOVE ACCOUNT SETTINGS) */}
        {activeTab === "download-app" && <DownloadAppWorkspace />}

        {activeTab === "account" && (
          <AccountSettingsWorkspace
            user={user}
            isAdminUser={isAdminUser}
            settings={settings}
            stats={stats}
            jobs={jobs}
            cvs={cvs}
            logs={logs}
            initialSubTab={settingsSubTabIntent}
            openLiveChatSignal={openLiveChatSignal}
            waAvailability={waAvailability}
            profileAvatar={profileAvatar}
            avatarUrlInput={avatarUrlInput}
            setAvatarUrlInput={setAvatarUrlInput}
            onSaveAvatarUrl={handleSaveAvatarUrl}
            onAvatarFileUpload={handleAvatarFileUpload}
            onRemoveAvatar={handleRemoveAvatar}
            dashboardTheme={dashboardTheme}
            onChangeDashboardTheme={handleChangeDashboardTheme}
            defaultJobType={defaultJobType}
            onChangeDefaultJobType={handleChangeDefaultJobType}
            onPatchSettings={handlePatchSettings}
            onUpdateUserState={setUser}
            onNavigateTab={selectTab}
            onRefreshLogs={handleRefreshLogs}
            onLogout={handleLogout}
            onRegisterUnsavedGuard={(guardObj) => {
              externalUnsavedGuardRef.current = guardObj;
            }}
            showToast={showToast}
          />
        )}

        {/* TAB 6: DEDICATED ADMIN PORTAL */}
        {activeTab === "admin" && isAdminUser && (
          <div className="space-y-5 sm:space-y-6 max-w-6xl pb-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div>
                <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
                  <Shield size={26} className="text-amber-600 shrink-0" />
                  System Administrator Directory
                </h2>
                <p className="text-sm sm:text-base text-slate-500 mt-1">
                  Manage registered SaaS users, monitor platform activity, and control account access.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <span
                  title="Auto-refreshing user presence & telemetry every 12 seconds"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-extrabold"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live
                </span>
                <button
                  onClick={loadAdminPortal}
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-white border border-slate-300 hover:bg-slate-50 px-5 py-2.5 rounded-2xl text-sm md:text-base font-bold text-slate-900 shadow-sm shrink-0 cursor-pointer"
                >
                  <RefreshCw size={16} className={adminLoading ? "animate-spin" : ""} /> Refresh Data
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
              <StatCard
                label="Registered Users"
                value={adminStats.total_users || 0}
                highlight
                icon={<Users size={18} className="text-white" />}
              />
              <StatCard
                label="Active Users"
                value={adminStats.active_users || 0}
                icon={<UserCheck size={18} className="text-emerald-600" />}
              />
              <StatCard
                label="Suspended Users"
                value={adminStats.suspended_users || 0}
                icon={<Ban size={18} className="text-rose-600" />}
              />
              <StatCard
                label="Total CVs Stored"
                value={adminStats.total_cvs || 0}
                icon={<FileText size={18} className="text-indigo-600" />}
              />
              <StatCard
                label="Total Jobs Tracked"
                value={adminStats.total_jobs_tracked || 0}
                icon={<Briefcase size={18} className="text-sky-600" />}
              />
            </div>

            {(() => {
              const fmtAdminDt = (raw) => {
                if (!raw) return "—";
                const dt = parseSafeDate(raw);
                if (!dt) return String(raw);
                return `${SHORT_DATE_FMT.format(dt)} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
              };
              const fmtAutoScan = (enabled, secs) => {
                if (!enabled) return "Auto-Scan: Off";
                const hrs = Math.max(1, Math.round((Number(secs) || 7200) / 3600));
                return `Auto-Scan: ${hrs}h`;
              };
              const renderLiveStatusBadge = (uObj) => {
                const st = uObj.live_status || (uObj.is_active ? "Inactive" : "Off");
                if (st === "Working") {
                  return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Working
                    </span>
                  );
                }
                if (st === "Active") {
                  return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/35">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                      Active
                    </span>
                  );
                }
                if (st === "Off" || !uObj.is_active) {
                  return (
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-400/35">
                      Off / Suspended
                    </span>
                  );
                }
                return (
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    Inactive
                  </span>
                );
              };
              const toggleAdminExpand = (uid) =>
                setExpandedAdminUsers((prev) => ({ ...prev, [uid]: !prev[uid] }));

              const renderActivityDrawer = (uObj) => {
                const events = Array.isArray(uObj.activity_history) ? uObj.activity_history : [];
                return (
                  <div className="bg-[#0b1120] border-t border-slate-800 px-4 sm:px-6 py-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                        Activity History — {uObj.full_name}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>Registered: <strong className="text-slate-200">{fmtAdminDt(uObj.created_at)}</strong></span>
                        <span>•</span>
                        <span>Last Active: <strong className="text-slate-200">{fmtAdminDt(uObj.last_active_at)}</strong></span>
                        {uObj.last_run_at && (
                          <>
                            <span>•</span>
                            <span>Last Scan: <strong className="text-slate-200">{uObj.last_run_at}</strong></span>
                          </>
                        )}
                      </div>
                    </div>
                    {events.length === 0 ? (
                      <p className="text-xs text-slate-500">No activity events recorded yet for this user.</p>
                    ) : (
                      <div className="space-y-2">
                        {events.map((ev, idx) => (
                          <div
                            key={`${uObj.id}-ev-${idx}`}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                                  ev.type === "scan"
                                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                                    : ev.type === "cv"
                                    ? "bg-indigo-500/15 text-indigo-300 border-indigo-400/30"
                                    : ev.type === "registration"
                                    ? "bg-amber-500/15 text-amber-300 border-amber-400/30"
                                    : "bg-slate-800 text-slate-300 border-slate-700"
                                }`}
                              >
                                {ev.type}
                              </span>
                              <span className="text-slate-200 font-medium break-words">{ev.label}</span>
                            </div>
                            <span className="text-[11px] text-slate-400 font-mono shrink-0">
                              {ev.timestamp || "—"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              };

              return (
                <>
                  <div className="bg-[#111827] rounded-3xl border border-amber-500/30 shadow-sm overflow-hidden">
                    <div className="px-4 sm:px-6 py-4 bg-amber-500/10 border-b border-amber-500/25 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <Shield size={20} className="text-amber-400" />
                        <h3 className="text-base sm:text-lg font-extrabold text-amber-200">Admin Account</h3>
                      </div>
                      <span className="text-xs font-extrabold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-3 py-1 rounded-full">
                        {systemAdmins.length} System Admin
                      </span>
                    </div>

                    <div className="divide-y divide-slate-800">
                      {systemAdmins.map((adm) => {
                        const isOpen = Boolean(expandedAdminUsers[adm.id]);
                        return (
                          <div key={adm.id}>
                            <div className="px-4 sm:px-6 py-4 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
                              <div className="min-w-0 space-y-1">
                                <p className="text-base sm:text-lg font-extrabold text-slate-100 flex flex-wrap items-center gap-2">
                                  {adm.full_name}
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/35 uppercase">
                                    Admin
                                  </span>
                                  {renderLiveStatusBadge(adm)}
                                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                                    {fmtAutoScan(adm.auto_scan_enabled, adm.scan_interval_seconds)}
                                  </span>
                                </p>
                                <p className="text-xs sm:text-sm text-slate-400 break-all">{adm.email}</p>
                                <p className="text-[11px] text-slate-400">
                                  Registered: <strong className="text-slate-300">{fmtAdminDt(adm.created_at)}</strong> • Last Seen:{" "}
                                  <strong className="text-slate-300">{fmtAdminDt(adm.last_active_at)}</strong>
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-slate-300">
                                <span>
                                  Scans: <strong className="text-white">{adm.total_scans ?? 0}</strong>
                                </span>
                                <span>
                                  CVs: <strong className="text-white">{adm.cv_count}</strong>
                                </span>
                                <span>
                                  Jobs: <strong className="text-white">{adm.job_count}</strong>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleAdminExpand(adm.id)}
                                  className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 border border-indigo-400/35 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                                >
                                  <Activity size={14} />
                                  {isOpen ? "Hide Activity" : "Activity"}
                                </button>
                              </div>
                            </div>
                            {isOpen && renderActivityDrawer(adm)}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-[#111827] rounded-3xl border border-slate-800 shadow-sm overflow-hidden">
                    <div className="px-4 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <Users size={20} className="text-indigo-400" />
                        <h3 className="text-base sm:text-lg font-extrabold text-slate-100">
                          Users ({regularUsers.length})
                        </h3>
                      </div>
                      <span className="text-xs sm:text-sm text-slate-400">
                        Live telemetry, scan history, and account access controls
                      </span>
                    </div>

                    {regularUsers.length === 0 ? (
                      <div className="p-8 sm:p-10 text-center text-sm sm:text-base text-slate-400">
                        No regular user accounts registered yet. Users who register via "Register" will appear here.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-800">
                        {regularUsers.map((u) => {
                          const isOpen = Boolean(expandedAdminUsers[u.id]);
                          return (
                            <div key={u.id} className="transition">
                              <div className="p-4 sm:p-5 hover:bg-slate-800/40 transition flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                                <div className="space-y-1.5 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs text-slate-500">#{u.id}</span>
                                    <p className="font-extrabold text-slate-100 text-sm sm:text-base">
                                      {u.full_name}
                                    </p>
                                    {renderLiveStatusBadge(u)}
                                    {(u.is_admin_locked || u.is_temp_locked) && (
                                      <span
                                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                          u.is_admin_locked
                                            ? "bg-rose-500/15 text-rose-300 border-rose-400/40"
                                            : "bg-amber-500/15 text-amber-300 border-amber-400/40"
                                        }`}
                                      >
                                        <Lock size={11} />
                                        {u.is_admin_locked ? "Locked (Admin)" : "Locked (Temp)"}
                                      </span>
                                    )}
                                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                                      {fmtAutoScan(u.auto_scan_enabled, u.scan_interval_seconds)}
                                    </span>
                                  </div>
                                  <p className="text-xs sm:text-sm text-slate-400 break-all">{u.email}</p>
                                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-400 pt-0.5">
                                    <span>
                                      Created: <strong className="text-slate-200">{fmtAdminDt(u.created_at)}</strong>
                                    </span>
                                    <span>
                                      Last Active: <strong className="text-slate-200">{fmtAdminDt(u.last_active_at)}</strong>
                                    </span>
                                    <span>
                                      Scans: <strong className="text-slate-100">{u.total_scans ?? 0}</strong>
                                      {(u.recent_scans_24h || 0) > 0 && (
                                        <span className="ml-1 text-emerald-300">({u.recent_scans_24h} in 24h)</span>
                                      )}
                                    </span>
                                    <span>
                                      CVs: <strong className="text-slate-100">{u.cv_count ?? 0}</strong>
                                    </span>
                                    <span>
                                      Jobs: <strong className="text-slate-100">{u.job_count ?? 0}</strong>
                                    </span>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleAdminExpand(u.id)}
                                    className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 transition cursor-pointer"
                                  >
                                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    Activity
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleUser(u.id)}
                                    className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                                      u.is_active
                                        ? "border-amber-400/35 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                                        : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                    }`}
                                  >
                                    {u.is_active ? (
                                      <>
                                        <Ban size={14} /> Suspend
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck size={14} /> Activate
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u)}
                                    className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border border-rose-400/35 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 transition cursor-pointer"
                                    title="Delete User"
                                  >
                                    <Trash2 size={14} /> Delete
                                  </button>
                                </div>
                              </div>
                              {isOpen && renderActivityDrawer(u)}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* ADMIN LIVE SUPPORT CHAT PANEL */}
                  <AdminLiveChatPanel initialUserId={adminChatFocusUserId} />

                  {/* LOCKED ACCOUNTS / ACCOUNT UNLOCK SECTION */}
                  {(() => {
                    const lockedUsers = regularUsers.filter(
                      (u) =>
                        Boolean(u.is_admin_locked) ||
                        Boolean(u.is_temp_locked) ||
                        (u.locked_until && new Date(u.locked_until).getTime() > Date.now())
                    );
                    return (
                      <div className="bg-[#111827] rounded-3xl border border-rose-500/25 shadow-sm overflow-hidden">
                        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <Lock size={20} className="text-rose-400" />
                            <h3 className="text-base sm:text-lg font-extrabold text-slate-100">
                              Locked Accounts / Account Unlock ({lockedUsers.length})
                            </h3>
                          </div>
                          <span className="text-xs sm:text-sm text-slate-400">
                            Users locked by brute-force protection (temporary 30-min or admin lock)
                          </span>
                        </div>

                        {lockedUsers.length === 0 ? (
                          <div className="p-6 sm:p-8 text-center text-xs sm:text-sm text-slate-400">
                            No user accounts are currently locked.
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-800">
                            {lockedUsers.map((u) => {
                              const isUnlocking = unlockingUserId === u.id;
                              const isAdminLocked = Boolean(u.is_admin_locked);
                              return (
                                <div
                                  key={`locked-${u.id}`}
                                  className="p-4 sm:p-5 hover:bg-slate-800/40 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                                >
                                  <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-xs text-slate-500">#{u.id}</span>
                                      <p className="font-extrabold text-slate-100 text-sm sm:text-base">
                                        {u.full_name}
                                      </p>
                                      <span
                                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 border ${
                                          isAdminLocked
                                            ? "bg-rose-500/15 text-rose-300 border-rose-400/40"
                                            : "bg-amber-500/15 text-amber-300 border-amber-400/40"
                                        }`}
                                      >
                                        <Lock size={11} />
                                        {isAdminLocked ? "Admin Locked (4/4 Cycles)" : "Temporary 30m Lock"}
                                      </span>
                                    </div>
                                    <p className="text-xs sm:text-sm text-slate-400 break-all">{u.email}</p>
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-slate-400">
                                      <span>
                                        Lockout Cycles:{" "}
                                        <strong className="text-slate-200">{u.lockout_cycles ?? 0} / 4</strong>
                                      </span>
                                      {!isAdminLocked && u.locked_until && (
                                        <span>
                                          Locked Until:{" "}
                                          <strong className="text-amber-300">{fmtAdminDt(u.locked_until)}</strong>
                                        </span>
                                      )}
                                      {isAdminLocked && (
                                        <span className="text-rose-300">
                                          Requires administrator unlock before sign-in
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="shrink-0">
                                    <button
                                      type="button"
                                      disabled={isUnlocking}
                                      onClick={() => handleUnlockUser(u)}
                                      className="px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 transition cursor-pointer disabled:opacity-50"
                                    >
                                      <Unlock size={14} />
                                      {isUnlocking ? "Unlocking..." : "Unlock"}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </>
              );
            })()}
          </div>
        )}
        </main>

        {/* UNSAVED CHANGES CONFIRMATION MODAL (BEFORE LEAVING SECTION) */}
        {pendingNavTab && (
          <div className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900">
                    Unsaved Changes in{" "}
                    {activeTab === "email" || activeTab === "whatsapp"
                      ? "Email & WhatsApp Alerts"
                      : activeTab === "account"
                      ? externalUnsavedGuardRef.current?.sectionLabel || "Settings"
                      : "AI & Sources"}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                    You made changes that have not been saved yet. Would you like to save your new changes before switching sections, or discard them and keep your previous settings?
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingBeforeNav}
                  onClick={() => setPendingNavTab(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingBeforeNav}
                  onClick={() => {
                    const target = pendingNavTab;
                    if (activeTab === "account") {
                      externalUnsavedGuardRef.current?.discard?.();
                    } else if (savedSettingsSnapshot) {
                      setSettings(savedSettingsSnapshot);
                    }
                    setPendingNavTab(null);
                    commitTabSwitch(target);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold cursor-pointer"
                >
                  Discard Changes
                </button>
                <button
                  type="button"
                  disabled={savingBeforeNav}
                  onClick={async () => {
                    const target = pendingNavTab;
                    setSavingBeforeNav(true);
                    let ok = false;
                    if (activeTab === "account") {
                      ok = Boolean(await externalUnsavedGuardRef.current?.save?.());
                    } else {
                      ok = Boolean(await handleSaveSettings(null));
                    }
                    setSavingBeforeNav(false);
                    setPendingNavTab(null);
                    if (ok) {
                      commitTabSwitch(target);
                    }
                  }}
                  className="save-gradient-btn px-4 py-2 rounded-xl text-white text-xs font-extrabold border border-emerald-300/40 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  {savingBeforeNav && <RefreshCw size={13} className="animate-spin" />}
                  <span>{savingBeforeNav ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* JOB DESCRIPTION MODAL */}
      {selectedJobModal && (
        <div
          onClick={() => setSelectedJobModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 md:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl max-h-[92dvh] sm:max-h-[88vh] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
          >
            <div className="p-4 sm:p-6 md:p-7 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-start justify-between gap-3 sm:gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    {selectedJobModal.match_score}% Match ({selectedJobModal.best_cv_name || "Profile"})
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full bg-white/10 text-indigo-200">
                    {selectedJobModal.job_type}
                  </span>
                  <span className="text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full bg-white/10 text-slate-200">
                    {selectedJobModal.work_mode}
                  </span>
                  <span className="text-[11px] sm:text-xs font-extrabold uppercase px-2.5 py-1 rounded-full bg-indigo-500/30 text-indigo-200">
                    {selectedJobModal.source}
                  </span>
                </div>

                <h2 className="text-lg sm:text-2xl font-extrabold text-white leading-snug break-words">
                  {selectedJobModal.title}
                </h2>

                <div className="flex flex-wrap items-center gap-2.5 sm:gap-4 text-xs sm:text-sm text-slate-300 font-medium">
                  <span className="flex items-center gap-1.5">
                    <Building2 size={15} className="text-indigo-400 shrink-0" />
                    {selectedJobModal.company}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MapPin size={15} className="text-emerald-400 shrink-0" />
                    {selectedJobModal.location || "Remote"}
                  </span>
                  {selectedJobModal.is_fresher_friendly && (
                    <span className="text-amber-300 font-bold flex items-center gap-1">
                      <GraduationCap size={15} className="shrink-0" /> Fresher / Entry-Level Friendly
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedJobModal(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition shrink-0"
                title="Close Description"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-4 sm:p-6 md:p-7 overflow-y-auto space-y-4 flex-1 bg-slate-50/60">
              {selectedJobModal.match_reason && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-xs sm:text-sm">
                  <strong className="font-extrabold">AI Match Insight:</strong>{" "}
                  {selectedJobModal.match_reason}
                </div>
              )}

              {selectedJobModal.missing_skills && selectedJobModal.missing_skills.trim() && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm">
                  <strong className="font-extrabold text-amber-900">
                    Missing Skills / Gap to Bridge:
                  </strong>{" "}
                  {selectedJobModal.missing_skills}
                </div>
              )}

              <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3">
                  <FileText size={18} className="text-indigo-600 shrink-0" />
                  Full Job Description &amp; Requirements
                </h3>

                <div className="text-xs sm:text-sm md:text-base text-slate-700 leading-relaxed whitespace-pre-line break-words">
                  {selectedJobModal.description && selectedJobModal.description.trim()
                    ? selectedJobModal.description
                    : "Detailed description was not provided by this job source. Click 'Apply Direct' below to view the full posting on the employer's site."}
                </div>
              </div>

              {/* STAGE 4: AI COVER LETTER & APPLICATION PITCH GENERATOR */}
              <div className="bg-gradient-to-br from-purple-50 via-white to-indigo-50 p-4 sm:p-6 rounded-2xl border border-purple-200 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-100 pb-3">
                  <h3 className="text-sm sm:text-base font-extrabold text-purple-950 uppercase tracking-wider flex items-center gap-2">
                    <Sparkles size={18} className="text-purple-600 shrink-0" />
                    AI Cover Letter &amp; Application Pitch
                  </h3>
                  {generatedAppData?.cv_used && (
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-purple-100 text-purple-800">
                      Using CV: {generatedAppData.cv_used}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Select CV Profile
                    </label>
                    <select
                      value={selectedCvIdForApp}
                      onChange={(e) => setSelectedCvIdForApp(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      {cvs.length === 0 ? (
                        <option value="">General Profile (No CV uploaded)</option>
                      ) : (
                        cvs.map((cv) => (
                          <option key={cv.id} value={cv.id}>
                            {cv.name} ({cv.target_role})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Custom Focus Note (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Highlight SQL, Playwright, and fresher internship readiness"
                      value={customAppNote}
                      onChange={(e) => setCustomAppNote(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={generatingApp}
                  onClick={() => handleGenerateCoverLetter(selectedJobModal.id)}
                  className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white py-3 px-4 sm:px-5 rounded-xl text-xs sm:text-sm font-extrabold shadow-md transition disabled:opacity-60"
                >
                  <Sparkles size={16} className={generatingApp ? "animate-spin" : ""} />
                  {generatingApp
                    ? "Generating Tailored Cover Letter & Pitch..."
                    : generatedAppData
                    ? "Regenerate Cover Letter & Pitch"
                    : "Generate Tailored Cover Letter & Pitch"}
                </button>

                {generatedAppData && (
                  <div className="space-y-4 pt-2">
                    <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-indigo-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-indigo-800">
                          Short Application Pitch (LinkedIn / Portal Message)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedAppData.application_pitch || "");
                            showToast("success", "Application pitch copied to clipboard!");
                          }}
                          className="text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-1 rounded-lg transition"
                        >
                          Copy Pitch
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200 break-words">
                        {generatedAppData.application_pitch}
                      </p>
                    </div>

                    <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-purple-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-purple-800">
                          Tailored Cover Letter (Editable)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedAppData.cover_letter || "");
                            showToast("success", "Cover letter copied to clipboard!");
                          }}
                          className="text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-3 py-1 rounded-lg transition"
                        >
                          Copy Cover Letter
                        </button>
                      </div>
                      <textarea
                        rows={8}
                        value={generatedAppData.cover_letter || ""}
                        onChange={(e) =>
                          setGeneratedAppData({ ...generatedAppData, cover_letter: e.target.value })
                        }
                        className="w-full border border-slate-300 rounded-xl p-3 sm:p-3.5 text-xs sm:text-sm text-slate-800 leading-relaxed bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStatusChange(selectedJobModal.id, "saved")}
                  className={`flex-1 sm:flex-initial justify-center px-3.5 sm:px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 transition ${
                    selectedJobModal.status === "saved"
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Bookmark size={16} />
                  {selectedJobModal.status === "saved" ? "Saved" : "Save Job"}
                </button>

                <button
                  type="button"
                  onClick={() => handleStatusChange(selectedJobModal.id, "applied")}
                  className={`flex-1 sm:flex-initial justify-center px-3.5 sm:px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center gap-1.5 transition ${
                    selectedJobModal.status === "applied"
                      ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                      : "border-slate-300 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <CheckCircle size={16} />
                  {selectedJobModal.status === "applied" ? "Marked Applied" : "Mark Applied"}
                </button>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedJobModal(null)}
                  className="flex-1 sm:flex-initial justify-center px-4 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 transition"
                >
                  Close
                </button>
                <a
                  href={selectedJobModal.apply_url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-md"
                >
                  Apply Direct <ExternalLink size={16} />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 30-HOUR USAGE MILESTONE FEEDBACK MODAL (NON-ADMIN USERS ONLY) */}
      {!isAdminUser && feedbackModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#0f172a] border border-indigo-500/35 shadow-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-white">
                  How is JobHunter AI working for you?
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  You&apos;ve reached 30 hours with JobHunter AI. Share a quick rating to help us improve.
                </p>
              </div>
              <button
                type="button"
                disabled={feedbackSubmitting}
                onClick={async () => {
                  setFeedbackModalOpen(false);
                  try {
                    await submitFeedbackMilestone({ dismissed: true });
                  } catch {
                    // ignore
                  }
                }}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
                aria-label="Close feedback popup"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {["Very Bad", "Bad", "Good", "Very Good", "Excellent"].map((opt) => {
                const active = feedbackRating === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setFeedbackRating(opt)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      active
                        ? "bg-indigo-600 border-indigo-400 text-white shadow-md shadow-indigo-500/25"
                        : "bg-slate-900/90 border-slate-700 text-slate-300 hover:border-indigo-400/50"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Give your feedback (Optional)
              </label>
              <textarea
                rows={3}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="Tell us what you like or what we can improve..."
                className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={feedbackSubmitting}
                onClick={async () => {
                  setFeedbackModalOpen(false);
                  try {
                    await submitFeedbackMilestone({ dismissed: true });
                  } catch {
                    // ignore
                  }
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 transition cursor-pointer"
              >
                Maybe Later
              </button>
              <button
                type="button"
                disabled={!feedbackRating || feedbackSubmitting}
                onClick={async () => {
                  if (!feedbackRating || feedbackSubmitting) return;
                  setFeedbackSubmitting(true);
                  try {
                    await submitFeedbackMilestone({
                      rating: feedbackRating,
                      comment: feedbackComment.trim(),
                    });
                    setFeedbackModalOpen(false);
                    setFeedbackRating("");
                    setFeedbackComment("");
                    showToast("success", "Thank you! Your feedback has been submitted.");
                  } catch (err) {
                    showToast("error", err?.response?.data?.detail || "Could not submit feedback.");
                  } finally {
                    setFeedbackSubmitting(false);
                  }
                }}
                className="px-5 py-2.5 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition cursor-pointer"
              >
                {feedbackSubmitting ? "Submitting..." : "Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* One-Time WhatsApp Service Back-Online Notice (suppressed if user already has WhatsApp saved + enabled) */}
      {waBackOnlineNotice &&
        user &&
        !(Boolean((settings?.whatsapp_number || "").trim()) && Boolean(settings?.whatsapp_alerts_enabled)) && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md w-[calc(100%-2.5rem)] bg-white border border-emerald-300 shadow-2xl rounded-2xl p-4 flex items-start gap-3">
          <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
            <MessageCircle size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900">
              WhatsApp Service Is Available Again!
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              You can now enable WhatsApp Alerts &amp; the WhatsApp AI Agent in Email &amp; WhatsApp Settings.
            </p>
            <div className="flex items-center gap-2 mt-2.5">
              <button
                type="button"
                onClick={() => {
                  setWaBackOnlineNotice(false);
                  ackWhatsAppBackOnline().catch(() => {});
                  setActiveTab("email");
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 transition cursor-pointer"
              >
                Open Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setWaBackOnlineNotice(false);
                  ackWhatsAppBackOnline().catch(() => {});
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATS-Proof CV Checker Modal */}
      {atsModalData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => setAtsModalData(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-5 sm:p-7 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    ATS-Proof CV Report
                  </h3>
                  <span
                    className={`text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                      atsModalData.analysis_mode === "llm"
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                        : "bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    {atsModalData.analysis_mode === "llm" ? "AI Enhanced" : "Standard Fallback"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                  {atsModalData.cv_name} ({atsModalData.filename})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAtsModalData(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Close ATS report"
              >
                <X size={18} />
              </button>
            </div>

            {/* Score Summary Card */}
            <div
              className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                atsModalData.passed
                  ? "bg-emerald-50/80 border-emerald-200"
                  : "bg-amber-50/80 border-amber-200"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-3xl sm:text-4xl font-black text-slate-900">
                    {atsModalData.ats_score}
                    <span className="text-base font-bold text-slate-500">/100</span>
                  </span>
                  <span className="text-sm font-extrabold px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-800">
                    Grade {atsModalData.grade}
                  </span>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                      atsModalData.passed
                        ? "bg-emerald-600 text-white"
                        : "bg-amber-500 text-white"
                    }`}
                  >
                    {atsModalData.passed ? "ATS Pass" : "Needs Work"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {atsModalData.summary}
                </p>
              </div>
            </div>

            {/* Category Breakdown */}
            {atsModalData.categories && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Category Breakdown
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {Object.entries(atsModalData.categories).map(([key, cat]) => {
                    const pct = Math.min(100, Math.round(((cat.score || 0) / Math.max(1, cat.max || 1)) * 100));
                    const barColor =
                      cat.status === "strong"
                        ? "bg-emerald-500"
                        : cat.status === "fair"
                        ? "bg-sky-500"
                        : "bg-amber-500";
                    return (
                      <div
                        key={key}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                          <span>{cat.label}</span>
                          <span>
                            {cat.score}/{cat.max}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${barColor}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* AI-Tone & Missing Keywords */}
            {(atsModalData.ai_tone_note || (atsModalData.missing_role_keywords || []).length > 0) && (
              <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-2 text-xs sm:text-sm text-slate-700">
                {atsModalData.ai_tone_note && (
                  <p>
                    <strong className="text-slate-900">AI-Tone Check:</strong> {atsModalData.ai_tone_note}
                  </p>
                )}
                {(atsModalData.missing_role_keywords || []).length > 0 && (
                  <div>
                    <strong className="text-slate-900">Missing Role Keywords:</strong>{" "}
                    <span className="text-sky-800 font-semibold">
                      {atsModalData.missing_role_keywords.join(", ")}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Issues */}
            {(atsModalData.issues || []).length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
                  Issues Detected
                </h4>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc pl-5">
                  {atsModalData.issues.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Actionable Suggestions */}
            {(atsModalData.suggestions || []).length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Actionable Suggestions
                </h4>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc pl-5">
                  {atsModalData.suggestions.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAtsModalData(null)}
                className="px-5 py-2.5 rounded-xl text-xs font-extrabold text-white bg-indigo-600 hover:bg-indigo-500 transition cursor-pointer"
              >
                Close Report
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function StatCard({ label, value, highlight, icon, bgClass }) {
  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all min-w-0 ${
        highlight
          ? "bg-gradient-to-br from-indigo-600 to-violet-600 text-white border-indigo-600 shadow-indigo-600/20"
          : bgClass || "bg-white border-slate-200/90 hover:border-indigo-200"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className={`text-[11px] sm:text-xs md:text-sm font-extrabold truncate ${
            highlight ? "text-indigo-100" : "text-slate-700"
          }`}
        >
          {label}
        </p>
        {icon && (
          <div
            className={`p-1.5 sm:p-2 rounded-xl shrink-0 ${
              highlight ? "bg-white/15" : "bg-white/80"
            }`}
          >
            {icon}
          </div>
        )}
      </div>
      <p className="text-2xl sm:text-3xl font-extrabold mt-1.5 sm:mt-2 tracking-tight text-slate-900">
        {value}
      </p>
    </div>
  );
}