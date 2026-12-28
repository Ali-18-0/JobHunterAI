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
} from "./api";
import { formatWebExecutionLog } from "./utils/executionLogFormatter";
import WebAmbientBackdrop from "./components/WebAmbientBackdrop";
import OnboardingWizard from "./components/OnboardingWizard";
import RecipientEmailsInput from "./components/RecipientEmailsInput";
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
  ChevronDown,
  ChevronRight,
  Menu,
  Lock,
  Unlock,
} from "lucide-react";

const VALID_TABS = [
  "admin",
  "dashboard",
  "cvs",
  "jobs",
  "ai",
  "email",
  "whatsapp",
  "logs",
  "account",
  "settings",
];

function normalizeTab(tabName) {
  if (tabName === "settings") return "ai";
  if (tabName === "whatsapp") return "email";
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

export default function App() {
  // --- Auth State ---
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authView, setAuthView] = useState("user-login");
  const [authForm, setAuthForm] = useState({
    full_name: "",
    email: "",
    password: "",
    confirm_password: "",
    new_password: "",
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");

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

  // Fetch public registration capacity status while on the Auth Portal
  useEffect(() => {
    if (user) return;
    let active = true;
    fetchRegistrationStatus()
      .then((data) => {
        if (active && data && typeof data.registered_count === "number") {
          setRegStatus({
            registered_count: data.registered_count,
            max_users: data.max_users || 30,
            is_full: Boolean(data.is_full),
          });
        }
      })
      .catch(() => {});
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
  const [targetRole, setTargetRole] = useState("Software Quality Assurance / IT");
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
          window.history.replaceState(null, "", `#tab=${restoredTab}`);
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

  const switchAuthView = (targetView) => {
    setAuthView(targetView);
    setOtpStep(false);
    setOtpCode("");
    setOtpMessage("");
    setAuthError("");
    setAuthSuccess("");
    setAuthForm({
      full_name: "",
      email: "",
      password: "",
      confirm_password: "",
      new_password: "",
    });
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
        setAuthView("user-login");
        setAuthForm((prev) => ({ ...prev, password: "", confirm_password: "" }));
        setAuthLoading(false);
        return;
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
        window.history.replaceState(null, "", `#tab=${defaultTab}`);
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

  const selectTab = (tabName) => {
    const nextTab = normalizeTab(tabName);
    setActiveTab(nextTab);
    setMobileMenuOpen(false);
    try {
      if (user) {
        localStorage.setItem(getSavedTabKey(user), nextTab);
      }
      window.history.replaceState(null, "", `#tab=${nextTab}`);
    } catch {
      // ignore storage/history errors
    }
  };

  const handleLogout = () => {
    sendAwayBeacon(activeTab);
    try {
      if (user) {
        localStorage.removeItem(getSavedTabKey(user));
      }
      localStorage.removeItem("jobhunter_active_tab");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {
      // ignore storage/history errors
    }
    sessionStorage.removeItem("jobhunter_token");
    setUser(null);
    setJobs([]);
    setCvs([]);
    setSettings(null);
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
    setAuthSuccess("");
    setAuthView("user-login");
    setActiveTab("dashboard");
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
      const [s, j, gj, c, cfg, lg, waAvail] = await Promise.all([
        fetchStats(),
        fetchJobs(jobParams),
        fetchGroupedJobs(jobParams).catch(() => null),
        fetchCVs(),
        fetchSettings(),
        fetchAgentLogs(),
        fetchWhatsAppAvailability().catch(() => ({ available: false, reason: "service_down" })),
      ]);
      setStats(s);
      setJobs(j);
      setGroupedJobsData(gj);
      setCvs(c);
      setSettings(normalizeSettingsState(cfg || {}));
      setLogs(lg);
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
    if (!cvFile || !cvName.trim()) {
      showToast("error", "Please enter a profile label and select a PDF or DOCX file.");
      return;
    }
    setUploading(true);
    setUploadStage("Uploading CV...");
    const stageTimer = setTimeout(() => {
      setUploadStage("Validating & extracting skills...");
    }, 650);
    try {
      const fd = new FormData();
      fd.append("name", cvName);
      fd.append("target_role", targetRole);
      fd.append("file", cvFile);
      const createdCv = await uploadCV(fd);
      setCvName("");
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

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settings || savingSettings) return;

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
      return;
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
      return;
    }

    if (settings.active_filter_block === "it") {
      const validIt = (settings.it_selected_options || []).filter((k) =>
        ACTIVE_IT_OPTION_KEYS.includes(k)
      );
      if (validIt.length !== 1) {
        showToast("error", "Select 1 active option in the IT & Computer Science block.");
        return;
      }
    } else {
      const lvlCount = (settings.non_it_role_levels || []).length;
      if (lvlCount < 1 || lvlCount > 2) {
        showToast("error", "Select 1 to 2 options in the Non-IT block.");
        return;
      }
      if (settings.non_it_selected_field === "Other" && !settings.non_it_custom_field?.trim()) {
        showToast("error", "Please enter your custom field name when 'Other' is selected.");
        return;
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
            return;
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
            return;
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
            return;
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

      const payload = buildSettingsPayload(settings);
      const updated = await updateSettings(payload);
      setSettings(normalizeSettingsState({ ...payload, ...updated }));
      await loadAll();
      showToast(
        "success",
        "Settings saved! Your filter block, city/Pakistan scope & AI fallback rules are updated."
      );
    } catch (err) {
      const detail = err?.response?.data?.detail || "Failed to save settings.";
      showToast("error", detail);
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

  // --- FULL-SCREEN MODERN SPLIT-SCREEN AUTH PORTAL ---
  if (!user) {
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

    return (
      <div className="jh-light min-h-[100dvh] w-full flex flex-col-reverse lg:flex-row-reverse items-stretch bg-transparent text-[#0F172A] relative overflow-x-clip">
        <WebAmbientBackdrop variant="tinted" />

        {/* RIGHT PANEL (DESKTOP) / BELOW-THE-FOLD SUMMARY (MOBILE) */}
        <div
          className={`relative z-10 lg:w-[44%] w-full flex flex-col justify-between gap-8 px-6 sm:px-10 md:px-12 pt-8 sm:pt-12 pb-8 text-[#0F172A] overflow-hidden border-t lg:border-t-0 lg:border-l border-white/60 backdrop-blur-md transition-colors duration-500 ${
            isAdminLogin ? "bg-amber-50/45" : "bg-white/45"
          }`}
        >
          <div className="space-y-8">
            <div className="hidden lg:flex items-center gap-3">
              <BrandLogoMark isAdmin={isAdminLogin} size="md" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                    JobHunter{" "}
                    <span className={isAdminLogin ? "text-amber-600" : "text-[#4F46E5]"}>AI</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${
                      isAdminLogin
                        ? "bg-amber-100 text-amber-800 border-amber-300"
                        : "bg-indigo-100 text-indigo-800 border-indigo-200"
                    }`}
                  >
                    {isAdminLogin ? "Admin" : "Workspace"}
                  </span>
                </div>
                <p className="text-xs text-[#475569] mt-0.5 font-medium">
                  Multi-source job discovery &amp; CV matching
                </p>
              </div>
            </div>

            <div className="my-2 lg:my-0 max-w-md space-y-5">
              <div className="space-y-2.5">
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#4F46E5]">
                  {isAdminLogin ? "Administrator Access" : "Automated Job Discovery"}
                </p>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug text-[#0F172A]">
                  {isAdminLogin ? (
                    <>
                      Platform oversight &amp;{" "}
                      <span className="text-amber-600">career tools in one place.</span>
                    </>
                  ) : (
                    <>
                      Match your CV against live roles{" "}
                      <span className="text-[#4F46E5]">on your schedule.</span>
                    </>
                  )}
                </h1>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {isAdminLogin
                    ? "Verify with 2FA OTP, manage registered users, and run personal job scans from a single workspace."
                    : "Upload your CV once, configure your preferred job sources and filters, and review ranked opportunities automatically."}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
                <div className="p-4 rounded-2xl bg-white/85 backdrop-blur-md border border-[#E2E8F0] shadow-xs">
                  <p className="text-sm font-extrabold text-[#0F172A] flex items-center gap-2">
                    <CheckCircle
                      size={16}
                      className={isAdminLogin ? "text-amber-600" : "text-emerald-600"}
                    />
                    {isAdminLogin ? "User Directory & Controls" : "Multi-Source Deduplication"}
                  </p>
                  <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                    {isAdminLogin
                      ? "Toggle account status, review workspace activity, and run your own scans."
                      : "Combines API and public job feeds while filtering duplicates and expired roles."}
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-white/85 backdrop-blur-md border border-[#E2E8F0] shadow-xs">
                  <p className="text-sm font-extrabold text-[#0F172A] flex items-center gap-2">
                    <CheckCircle
                      size={16}
                      className={isAdminLogin ? "text-amber-600" : "text-emerald-600"}
                    />
                    {isAdminLogin ? "2FA & Auto-Lock Security" : "Flexible Auto-Scan Timer"}
                  </p>
                  <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                    {isAdminLogin
                      ? "6-digit email OTP verification with automatic inactivity protection."
                      : "Choose Off, 5 hours, up to 1 day with manual scan anytime."}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-[#475569] border-t border-slate-300/60 pt-4 mt-2">
            <span>© 2026 JobHunter AI</span>
            <span>2FA &amp; Secure Workspace</span>
          </div>
        </div>

        {/* LEFT PANEL (DESKTOP) / ABOVE-THE-FOLD PRIMARY PANEL (MOBILE) */}
        <div className="relative z-10 lg:w-[56%] w-full flex flex-col justify-start px-4 sm:px-8 md:px-12 pt-5 sm:pt-8 lg:pt-10 pb-8 bg-transparent overflow-x-clip">
          <div className="w-full max-w-xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex lg:hidden items-center gap-2.5">
              <BrandLogoMark isAdmin={isAdminLogin} size="md" />
              <span className="text-lg font-extrabold tracking-tight text-[#0F172A]">
                JobHunter{" "}
                <span className={isAdminLogin ? "text-amber-600" : "text-[#4F46E5]"}>AI</span>
              </span>
            </div>

            <div className="relative inline-flex items-center p-1 rounded-xl bg-indigo-50/95 backdrop-blur-md border border-indigo-200/90 shadow-xs w-full sm:w-auto sm:ml-auto max-w-xs sm:max-w-none">
              <div
                style={{
                  transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
                  transform: isAdminLogin ? "translateX(100%)" : "translateX(0%)",
                }}
                className={`absolute top-1 left-1 bottom-1 w-[calc(50%-4px)] rounded-lg shadow-sm pointer-events-none ${
                  isAdminLogin ? "bg-amber-600" : "bg-[#4F46E5]"
                }`}
              />

              <button
                type="button"
                onClick={() => switchAuthView("user-login")}
                className={`relative z-10 flex-1 sm:flex-initial px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors duration-200 sm:min-w-[132px] cursor-pointer ${
                  !isAdminLogin ? "text-white" : "text-slate-600 hover:text-[#0F172A]"
                }`}
              >
                <ArrowLeft
                  size={14}
                  className={`transition-transform duration-200 shrink-0 ${
                    isAdminLogin ? "translate-x-0 opacity-100" : "-translate-x-0.5 opacity-75"
                  }`}
                />
                User Portal
              </button>

              <button
                type="button"
                onClick={() => switchAuthView("admin-login")}
                className={`relative z-10 flex-1 sm:flex-initial px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors duration-200 sm:min-w-[132px] cursor-pointer ${
                  isAdminLogin ? "text-white" : "text-slate-600 hover:text-amber-700"
                }`}
              >
                <Shield
                  size={14}
                  className={`shrink-0 ${isAdminLogin ? "text-amber-100" : "text-amber-600"}`}
                />
                Admin Login
              </button>
            </div>
          </div>

          <div className="w-full max-w-xl mx-auto mt-5 sm:mt-6 bg-[#FFFFFF] rounded-2xl sm:rounded-3xl border border-[#E2E8F0] shadow-[0_24px_60px_-15px_rgba(15,23,42,0.12)] p-5 sm:p-8 overflow-hidden">
            <div className="w-full overflow-hidden">
              <div
                style={{
                  transition: "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)",
                  transform: isAdminLogin ? "translateX(-50%)" : "translateX(0%)",
                }}
                className="w-[200%] flex items-start will-change-transform"
              >
                {/* SLIDE 1: STANDARD USER PORTAL */}
                <div
                  aria-hidden={isAdminLogin}
                  className={`w-1/2 transition-opacity duration-300 ${
                    isAdminLogin
                      ? "opacity-0 invisible h-0 overflow-hidden pointer-events-none select-none"
                      : "opacity-100 visible"
                  }`}
                >
                <div className="mb-4 sm:mb-5 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#0F172A]">
                    <Users size={15} className="text-[#4F46E5] shrink-0" />
                    <span>Only {regStatus.max_users || 30} users for now can register</span>
                  </div>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${
                      regStatus.registered_count === null
                        ? "bg-slate-100 text-slate-500 border-slate-200"
                        : regStatus.is_full
                        ? "bg-rose-100 text-rose-700 border-rose-200"
                        : "bg-[#DCFCE7] text-emerald-800 border-emerald-200"
                    }`}
                  >
                    {regStatus.registered_count !== null
                      ? `${regStatus.registered_count}/${regStatus.max_users} registered`
                      : "Loading..."}
                  </span>
                </div>

                <div className="mb-5 sm:mb-6">
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
                    {isRegister
                      ? "Create Your Account"
                      : isForgot
                      ? "Reset Password"
                      : "Welcome Back"}
                  </h2>
                  <p className="text-sm sm:text-base text-[#475569] mt-1.5">
                    {isRegister
                      ? "Set up your personal workspace to start tracking jobs."
                      : isForgot
                      ? "Enter your registered email to receive a 6-digit reset OTP."
                      : "Sign in to access your AI job dashboard and saved CVs."}
                  </p>
                </div>

                {!isForgot && (
                  <div className="relative grid grid-cols-2 bg-slate-100 border border-[#E2E8F0] p-1.5 rounded-2xl mb-5 sm:mb-6">
                    <div
                      style={{
                        transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
                        transform: isRegister ? "translateX(100%)" : "translateX(0%)",
                      }}
                      className="absolute top-1.5 left-1.5 bottom-1.5 w-[calc(50%-6px)] bg-white rounded-xl shadow-xs border border-slate-200/80 pointer-events-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView("user-login");
                        setOtpStep(false);
                        setOtpCode("");
                        setAuthError("");
                        setAuthSuccess("");
                      }}
                      className={`relative z-10 py-2.5 text-sm sm:text-base font-bold rounded-xl flex items-center justify-center gap-2 transition-colors duration-300 cursor-pointer ${
                        authView === "user-login"
                          ? "text-[#4F46E5]"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      <LogIn size={18} /> Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthView("user-register");
                        setOtpStep(false);
                        setOtpCode("");
                        setAuthError("");
                        setAuthSuccess("");
                      }}
                      className={`relative z-10 py-2.5 text-sm sm:text-base font-bold rounded-xl flex items-center justify-center gap-2 transition-colors duration-300 cursor-pointer ${
                        authView === "user-register"
                          ? "text-[#4F46E5]"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      <UserPlus size={18} /> Register
                    </button>
                  </div>
                )}

                {!isAdminLogin && authSuccess && (
                  <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm font-semibold flex items-start sm:items-center gap-2.5">
                    <CheckCircle size={18} className="shrink-0 mt-0.5 sm:mt-0" />
                    <span>{authSuccess}</span>
                  </div>
                )}

                {!isAdminLogin && authError && (
                  <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-start sm:items-center gap-2.5">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5 sm:mt-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {!isAdminLogin && (
                  <form onSubmit={handleAuthSubmit} className="space-y-4 sm:space-y-5">
                    {otpStep ? (
                      <div className="space-y-4 sm:space-y-5">
                        <div className="p-3.5 sm:p-4 rounded-2xl border text-xs sm:text-sm font-medium bg-indigo-50 border-indigo-200 text-indigo-950">
                          {otpMessage}
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-2">
                            {isRegister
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
                            className="w-full border-2 border-indigo-400 rounded-2xl px-4 py-3.5 sm:py-4 text-center text-xl sm:text-2xl font-extrabold tracking-[0.4em] sm:tracking-[0.5em] text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        {isForgot && (
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                              <label className="block text-sm font-bold text-slate-800">
                                Create New Password
                              </label>
                              <span className="text-[11px] sm:text-xs text-slate-500">
                                Click eye icon to show/hide
                              </span>
                            </div>
                            <HoldPasswordInput
                              placeholder="Create strong new password"
                              minLength={12}
                              value={authForm.new_password}
                              onChange={(e) =>
                                setAuthForm({ ...authForm, new_password: e.target.value })
                              }
                              className="w-full border border-slate-300 rounded-2xl pl-4 pr-12 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                          className="text-sm font-semibold text-slate-600 hover:text-slate-900 underline"
                        >
                          Back &amp; Edit Details
                        </button>
                      </div>
                    ) : (
                      <>
                        {isRegister && (
                          <div>
                            <label className="block text-sm font-bold text-slate-800 mb-2">
                              Full Name
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="e.g. Muhammad Ali"
                              value={authForm.full_name}
                              onChange={(e) =>
                                setAuthForm({ ...authForm, full_name: e.target.value })
                              }
                              className="w-full border border-slate-300 rounded-2xl px-4 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          </div>
                        )}

                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-2">
                            Email Address
                          </label>
                          <input
                            type="email"
                            required
                            placeholder="you@example.com"
                            value={authForm.email}
                            onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                            className="w-full border border-slate-300 rounded-2xl px-4 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        </div>

                        {!isForgot && (
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                              <label className="block text-sm font-bold text-slate-800">
                                {isRegister ? "Create Password" : "Password"}
                              </label>
                              <span className="text-[11px] sm:text-xs text-slate-500">
                                Click eye icon to show/hide
                              </span>
                            </div>
                            <HoldPasswordInput
                              placeholder={
                                isRegister ? "Create a strong password" : "Enter your password"
                              }
                              minLength={isRegister ? 12 : 6}
                              value={authForm.password}
                              onChange={(e) =>
                                setAuthForm({ ...authForm, password: e.target.value })
                              }
                              className="w-full border border-slate-300 rounded-2xl pl-4 pr-12 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />

                            {isRegister && (
                              <>
                                <PasswordStrengthChecklist password={authForm.password} />

                                <div className="mt-4">
                                  <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                                    <label className="block text-sm font-bold text-[#0F172A]">
                                      Confirm Password
                                    </label>
                                    <span className="text-[11px] sm:text-xs text-[#475569]">
                                      Click eye icon to show/hide
                                    </span>
                                  </div>
                                  <HoldPasswordInput
                                    placeholder="Enter your password again"
                                    minLength={12}
                                    value={authForm.confirm_password}
                                    onChange={(e) =>
                                      setAuthForm({
                                        ...authForm,
                                        confirm_password: e.target.value,
                                      })
                                    }
                                    className={`w-full rounded-2xl pl-4 pr-12 py-3 sm:py-3.5 text-sm sm:text-base text-[#0F172A] bg-white focus:outline-none transition ${
                                      registerPasswordsMismatch
                                        ? "border-2 border-[#DC2626] ring-2 ring-rose-500/15"
                                        : registerPasswordsMatch
                                        ? "border-2 border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                        : "border border-slate-300 focus:ring-2 focus:ring-[#4F46E5]"
                                    }`}
                                  />
                                  {registerPasswordsMismatch && (
                                    <p className="mt-1.5 text-xs font-bold text-[#DC2626] flex items-start gap-1.5">
                                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                      <span>
                                        Passwords do not match. Please ensure it matches the
                                        password entered above.
                                      </span>
                                    </p>
                                  )}
                                  {registerPasswordsMatch && (
                                    <p className="mt-1.5 text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                                      <CheckCircle size={14} className="shrink-0" />
                                      <span>Passwords match</span>
                                    </p>
                                  )}
                                </div>
                              </>
                            )}

                            {authView === "user-login" && (
                              <div className="flex justify-end mt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAuthView("forgot-password");
                                    setOtpStep(false);
                                    setOtpCode("");
                                    setAuthError("");
                                    setAuthSuccess("");
                                  }}
                                  className="text-sm font-bold text-indigo-600 hover:text-indigo-800"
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
                      <div className="space-y-3">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAccessRequestBox((prev) => !prev);
                            setAccessReqFeedback({ type: "", text: "" });
                          }}
                          className="w-full py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-bold transition flex items-center justify-center gap-2 bg-rose-950/70 hover:bg-rose-900/70 text-rose-200 border border-rose-500/45 cursor-pointer"
                        >
                          <Lock size={16} />
                          <span>{regStatus.max_users || 30} users limit reached</span>
                        </button>
                        <p className="text-xs sm:text-sm text-amber-200/90 text-center">
                          Limit reached — if you want to create your account, submit a note below.
                        </p>
                      </div>
                    ) : (
                      <button
                        type="submit"
                        disabled={isSubmitDisabled}
                        className={`w-full py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-bold transition shadow-lg flex items-center justify-center gap-2 ${
                          isSubmitDisabled
                            ? "bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed shadow-none"
                            : "bg-[#4F46E5] hover:bg-[#4338CA] text-white shadow-indigo-500/25 cursor-pointer"
                        }`}
                      >
                        {authLoading
                          ? "Verifying..."
                          : otpStep
                          ? isRegister
                            ? "Verify Email & Complete Registration"
                            : isForgot
                            ? "Verify Code & Reset Password"
                            : "Verify Code & Sign In"
                          : isRegister
                          ? "Create Account & Send Code"
                          : isForgot
                          ? "Send Password Reset Code"
                          : "Sign In to Workspace"}
                      </button>
                    )}

                    {isForgot && (
                      <div className="text-center pt-1">
                        <button
                          type="button"
                          onClick={() => switchAuthView("user-login")}
                          className="text-sm font-bold text-slate-600 hover:text-indigo-600 inline-flex items-center gap-1.5"
                        >
                          <ArrowLeft size={15} /> Back to Sign In
                        </button>
                      </div>
                    )}
                  </form>
                )}

                {!isAdminLogin && isRegister && !otpStep && regStatus.is_full && showAccessRequestBox && (
                  <form
                    onSubmit={handleSubmitAccessRequest}
                    className="mt-4 p-4 sm:p-5 rounded-2xl bg-slate-50 border border-[#E2E8F0] space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-[#0F172A]">
                        Request Account Access
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAccessRequestBox(false)}
                        className="text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Your name (optional)"
                        value={accessReqName}
                        onChange={(e) => setAccessReqName(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#0F172A] bg-white placeholder:text-slate-400 focus:outline-none focus:border-[#4F46E5]"
                      />
                      <input
                        type="email"
                        placeholder="Your email (optional)"
                        value={accessReqEmail}
                        onChange={(e) => setAccessReqEmail(e.target.value)}
                        className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#0F172A] bg-white placeholder:text-slate-400 focus:outline-none focus:border-[#4F46E5]"
                      />
                    </div>
                    <textarea
                      rows={3}
                      required
                      placeholder="Write a short note to the administrator requesting account access..."
                      value={accessReqNote}
                      onChange={(e) => setAccessReqNote(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-[#0F172A] bg-white placeholder:text-slate-400 focus:outline-none focus:border-[#4F46E5] resize-none"
                    />
                    {accessReqFeedback.text && (
                      <div
                        className={`p-3 rounded-xl text-xs font-semibold border ${
                          accessReqFeedback.type === "success"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-rose-50 border-rose-200 text-rose-700"
                        }`}
                      >
                        {accessReqFeedback.text}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={accessReqSending}
                      className="w-full py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-[#4F46E5] hover:bg-[#4338CA] text-white transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send size={14} />
                      {accessReqSending ? "Sending Note..." : "Send Note"}
                    </button>
                  </form>
                )}
              </div>

              {/* SLIDE 2: ADMINISTRATOR SIGN-IN PORTAL */}
              <div
                aria-hidden={!isAdminLogin}
                className={`w-1/2 transition-opacity duration-300 ${
                  isAdminLogin
                    ? "opacity-100 visible"
                    : "opacity-0 invisible h-0 overflow-hidden pointer-events-none select-none"
                }`}
              >
                <div className="mb-6 sm:mb-7">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider mb-3">
                    <Shield size={14} className="text-amber-600" />
                    Restricted Root Gateway
                  </div>
                  <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-slate-900 tracking-tight">
                    Administrator Sign In
                  </h2>
                  <p className="text-sm sm:text-base text-slate-500 mt-1.5 sm:mt-2">
                    Enter administrator credentials to receive your 2FA security code.
                  </p>
                </div>

                {isAdminLogin && authError && (
                  <div className="mb-5 p-3.5 sm:p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold flex items-start sm:items-center gap-2.5">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5 sm:mt-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {isAdminLogin && (
                  <form onSubmit={handleAuthSubmit} className="space-y-4 sm:space-y-5">
                    {otpStep ? (
                      <div className="space-y-4 sm:space-y-5">
                        <div className="p-3.5 sm:p-4 rounded-2xl border text-xs sm:text-sm font-medium bg-amber-50 border-amber-200 text-amber-900">
                          {otpMessage}
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-2">
                            6-Digit Admin 2FA Code
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            pattern="\d{6}"
                            placeholder="123456"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                            className="w-full border-2 border-amber-500 rounded-2xl px-4 py-3.5 sm:py-4 text-center text-xl sm:text-2xl font-extrabold tracking-[0.4em] sm:tracking-[0.5em] text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setOtpStep(false);
                            setOtpCode("");
                            setAuthError("");
                          }}
                          className="text-sm font-semibold text-slate-600 hover:text-slate-900 underline"
                        >
                          Back &amp; Re-enter Admin Credentials
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-sm font-bold text-slate-800 mb-2">
                            Administrator Email
                          </label>
                          <input
                            type="email"
                            required
                            placeholder="Enter your email"
                            value={authForm.email}
                            onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                            className="w-full border border-slate-300 rounded-2xl px-4 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                            <label className="block text-sm font-bold text-slate-800">
                              Administrator Password
                            </label>
                            <span className="text-[11px] sm:text-xs text-slate-500">
                              Click eye icon to show/hide
                            </span>
                          </div>
                          <HoldPasswordInput
                            placeholder="Enter administrator password"
                            minLength={6}
                            value={authForm.password}
                            onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                            className="w-full border border-slate-300 rounded-2xl pl-4 pr-12 py-3 sm:py-3.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                      </>
                    )}

                    <button
                      type="submit"
                      disabled={authLoading}
                      className={`w-full text-white py-3.5 sm:py-4 rounded-2xl text-sm sm:text-base font-bold transition shadow-lg flex items-center justify-center gap-2 ${
                        authLoading
                          ? "bg-slate-400 cursor-not-allowed opacity-70 shadow-none"
                          : "bg-amber-600 hover:bg-amber-700 shadow-amber-600/25"
                      }`}
                    >
                      <Shield size={18} />
                      {authLoading
                        ? "Verifying..."
                        : otpStep
                        ? "Verify 2FA & Enter Admin Portal"
                        : "Send 2FA Verification Code"}
                    </button>

                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        onClick={() => switchAuthView("user-login")}
                        className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-indigo-600 transition"
                      >
                        <ArrowLeft size={16} />
                        Slide Back to User Login
                      </button>
                    </div>
                  </form>
                )}
              </div>
              </div>
            </div>
          </div>

          <div className="mt-5 text-center text-xs text-[#475569] space-y-1">
            <div>Encrypted Multi-User Workspace - Isolated CVs &amp; Job Pipelines</div>
            {/* Optional future LinkedIn URL slot for creator credit */}
            <div className="text-[11px] font-medium tracking-wide text-slate-600">
              Created by <span className="text-[#0F172A] font-bold">Ali</span>
            </div>
          </div>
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
    { id: "cvs", label: "Upload CV", icon: Upload, badge: cvs.length },
    { id: "jobs", label: "Job List", icon: Search, badge: jobs.length },
    { id: "ai", label: "AI & Sources", icon: Cpu },
    { id: "email", label: "Email & WhatsApp Alerts", icon: Mail },
    { id: "logs", label: "Scan History", icon: Activity },
    { id: "account", label: "Account Settings", icon: UserCog },
  ];

  const activeNavMeta = navItems.find((item) => item.id === activeTab) || {
    label: "Dashboard",
  };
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

  return (
    <div className="jh-light min-h-[100dvh] flex bg-transparent text-slate-900 relative overflow-x-clip">
      <WebAmbientBackdrop variant={activeTab === "dashboard" ? "light" : "tinted"} />

      {/* DESKTOP LEFT SIDEBAR (CRISP OFF-WHITE — NO UPGRADE / GO PRO CARDS) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-0 h-[100dvh] bg-[#FCFDFF]/95 backdrop-blur-xl border-r border-slate-200/85 z-30 shadow-[4px_0_24px_rgba(15,23,42,0.04)]">
        <div className="h-16 px-5 flex items-center border-b border-slate-200/80">
          <button
            type="button"
            onClick={() => selectTab(isAdminUser ? "admin" : "dashboard")}
            className="flex items-center gap-2.5 cursor-pointer text-left"
          >
            <BrandLogoMark isAdmin={isAdminUser} size="sm" />
            <div className="leading-tight">
              <span className="text-base font-extrabold tracking-tight text-slate-900 block">
                JobHunter{" "}
                <span className={isAdminUser ? "text-amber-600" : "text-indigo-600"}>AI</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-500">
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
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  isActive
                    ? isAmber
                      ? "bg-amber-50 text-amber-800 border border-amber-200 shadow-xs"
                      : "bg-indigo-50 text-indigo-700 border border-indigo-200/90 shadow-xs"
                    : "text-slate-600 hover:bg-slate-100/85 hover:text-slate-900 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    size={17}
                    className={
                      isActive
                        ? isAmber
                          ? "text-amber-600 shrink-0"
                          : "text-indigo-600 shrink-0"
                        : "text-slate-400 shrink-0"
                    }
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === "number" && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      isActive
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-slate-200/80 space-y-2.5 bg-slate-50/70">
          <button
            type="button"
            onClick={() => selectTab("account")}
            className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white border border-slate-200/90 hover:border-indigo-300 transition cursor-pointer text-left"
          >
            <UserAvatar user={user} src={profileAvatar} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-900 truncate">{user.full_name}</p>
              <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/80 bg-white transition cursor-pointer"
          >
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* RIGHT CONTENT SHELL */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* TOP UTILITY BAR (DESKTOP + MOBILE) */}
        <header className="sticky top-0 z-20 w-full bg-white/85 backdrop-blur-md border-b border-slate-200/85">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            {/* LEFT: MOBILE BRAND OR DESKTOP SECTION TITLE */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => selectTab(isAdminUser ? "admin" : "dashboard")}
                className="flex lg:hidden items-center gap-2 shrink-0 cursor-pointer text-left"
              >
                <BrandLogoMark isAdmin={isAdminUser} size="sm" />
                <span className="text-base font-extrabold tracking-tight text-slate-900">
                  JobHunter{" "}
                  <span className={isAdminUser ? "text-amber-600" : "text-indigo-600"}>AI</span>
                </span>
              </button>
              <div className="hidden lg:flex items-center gap-2.5 min-w-0">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900 truncate">
                  {activeNavMeta.label}
                </h1>
                {isAdminUser && (
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                    Admin
                  </span>
                )}
              </div>
            </div>

            {/* RIGHT: COMPACT AUTO-SCAN TIMER + SCAN ACTIONS + MOBILE HAMBURGER */}
            <div className="flex items-center gap-2 shrink-0">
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

              {/* Primary Scan Action */}
              <button
                type="button"
                onClick={() => handleRunAgent(false)}
                disabled={agentRunning}
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-extrabold transition shadow-sm disabled:opacity-60 cursor-pointer"
              >
                <Play size={13} className={agentRunning ? "animate-spin" : ""} />
                <span>{agentRunning ? "Scanning..." : "Scan Jobs"}</span>
              </button>

              {/* Compact Mobile Timer Readout */}
              {isTimerLoaded && (
                <span
                  className={`lg:hidden font-mono text-[11px] font-bold px-2 py-1 rounded-lg border ${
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
                className="lg:hidden p-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu size={20} />
              </button>
            </div>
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

        {/* RESPONSIVE MOBILE SLIDE-OUT DRAWER (< lg) */}
        <aside
          className={`fixed inset-y-0 right-0 z-50 w-[300px] max-w-[85vw] h-[100dvh] bg-white text-slate-900 flex flex-col justify-between p-5 border-l border-slate-200 select-none shadow-2xl overflow-y-auto transition-transform duration-300 ease-out lg:hidden ${
            mobileMenuOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar user={user} src={profileAvatar} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                    {user.full_name}
                    {isAdminUser && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded font-extrabold uppercase shrink-0">
                        Admin
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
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
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition ${
                      isActive
                        ? isAmber
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon size={17} className="shrink-0" />
                      {item.label}
                    </span>
                    {typeof item.badge === "number" && (
                      <span className="text-xs font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-3 mt-6 pt-4 border-t border-slate-200">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Timer size={14} className="text-emerald-600" />
                  Auto-Scan Timer
                </span>
                <span className="font-mono text-emerald-700">
                  {isTimerLoaded ? (isAutoTimerEnabled ? formatCountdown(secondsLeft) : "OFF") : ""}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={timerIntervalDraft}
                  onChange={(e) => setTimerIntervalDraft(Number(e.target.value))}
                  className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800"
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
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white transition disabled:opacity-50"
                >
                  {savingTimer ? "..." : "Save"}
                </button>
              </div>
              {isAdminUser && (
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={forceRefreshScan}
                    onChange={(e) => setForceRefreshScan(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-emerald-600"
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
              className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 px-4 rounded-xl text-sm font-extrabold transition disabled:opacity-60"
            >
              <Play size={16} className={agentRunning ? "animate-spin" : ""} />
              {agentRunning ? "Scanning..." : "Scan Jobs Now"}
            </button>
          </div>
        </aside>

        {/* MAIN CONTENT CANVAS */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {/* SECTION 1: DASHBOARD OVERVIEW */}
          {activeTab === "dashboard" && (
            <div className="space-y-6">
              {/* Welcome & Live Scan Hero Card */}
              <div className="bg-[#FDFBF7]/95 backdrop-blur-md rounded-3xl border border-slate-200/90 shadow-sm p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  {isTimerLoaded && (
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DCFCE7] border border-emerald-300/80 text-emerald-800 text-xs font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      {isAutoTimerEnabled
                        ? `Auto-Scan Active • Next run in ${formatCountdown(secondsLeft)}`
                        : "Auto-Scan Off • Manual scan ready"}
                    </div>
                  )}
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
                    Welcome back, {user.full_name}
                  </h2>
                  <p className="text-sm text-slate-600 max-w-2xl">
                    Track your latest AI-matched jobs, keep your CV up to date, and manage Email or WhatsApp alerts from one clean workspace.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRunAgent(false)}
                    disabled={agentRunning}
                    className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-extrabold transition shadow-sm cursor-pointer disabled:opacity-60"
                  >
                    <Play size={15} className={agentRunning ? "animate-spin" : ""} />
                    {agentRunning ? "Scanning..." : "Run Job Scan"}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("jobs")}
                    className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 px-4 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer"
                  >
                    <Search size={15} className="text-indigo-600" />
                    Browse Jobs
                  </button>
                </div>
              </div>

              {/* 4 Pastel Overview Stat Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#E0F2FE] rounded-2xl border border-sky-200/90 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
                  <div className="flex items-center justify-between text-sky-900/80 text-xs font-extrabold uppercase tracking-wider">
                    <span>Matched Jobs</span>
                    <span className="p-2 rounded-xl bg-white/75 text-sky-700">
                      <Briefcase size={16} />
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold text-slate-900 mt-2">{jobs.length}</p>
                  <p className="text-xs font-medium text-sky-900/75 mt-1">Ready in your Job List feed</p>
                </div>

                <div className="bg-[#DCFCE7] rounded-2xl border border-emerald-200/90 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
                  <div className="flex items-center justify-between text-emerald-900/80 text-xs font-extrabold uppercase tracking-wider">
                    <span>Strong Matches</span>
                    <span className="p-2 rounded-xl bg-white/75 text-emerald-700">
                      <Award size={16} />
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold text-slate-900 mt-2">
                    {jobs.filter((j) => (j.match_score || 0) >= 80).length}
                  </p>
                  <p className="text-xs font-medium text-emerald-900/75 mt-1">80%+ CV alignment score</p>
                </div>

                <div className="bg-[#F3E8FF] rounded-2xl border border-purple-200/90 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
                  <div className="flex items-center justify-between text-purple-900/80 text-xs font-extrabold uppercase tracking-wider">
                    <span>Uploaded CVs</span>
                    <span className="p-2 rounded-xl bg-white/75 text-purple-700">
                      <FileText size={16} />
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold text-slate-900 mt-2">{cvs.length}</p>
                  <p className="text-xs font-medium text-purple-900/75 mt-1">Active resume profiles</p>
                </div>

                <div className="bg-[#FFEDD5] rounded-2xl border border-orange-200/90 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
                  <div className="flex items-center justify-between text-orange-900/80 text-xs font-extrabold uppercase tracking-wider">
                    <span>WhatsApp Quota</span>
                    <span className="p-2 rounded-xl bg-white/75 text-orange-700">
                      <MessageCircle size={16} />
                    </span>
                  </div>
                  <p className="text-3xl font-extrabold text-slate-900 mt-2">
                    {settings?.whatsapp_daily_used ?? 0} / {settings?.whatsapp_daily_limit ?? 4}
                  </p>
                  <p className="text-xs font-medium text-orange-900/75 mt-1">Resets daily at 12:00 AM</p>
                </div>
              </div>

              {/* 4 Pastel Feature Navigation Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    tab: "cvs",
                    title: "Upload CV",
                    desc: "Add or update your PDF/DOCX resume for sharper matching.",
                    icon: Upload,
                    cardBg: "bg-[#E0F7FA] border-cyan-200/90 hover:border-cyan-400",
                    iconBg: "bg-white/80 text-cyan-700 border-cyan-200",
                  },
                  {
                    tab: "jobs",
                    title: "Job List & Filters",
                    desc: "Choose IT or Non-IT roles, city, and explore matched listings.",
                    icon: Search,
                    cardBg: "bg-[#FEF9C3] border-yellow-200/90 hover:border-yellow-400",
                    iconBg: "bg-white/80 text-amber-700 border-yellow-200",
                  },
                  {
                    tab: "ai",
                    title: "AI & Sources",
                    desc: "Manage Groq/LLM provider, API keys, and API job sources.",
                    icon: Cpu,
                    cardBg: "bg-[#F5F3FF] border-violet-200/90 hover:border-violet-400",
                    iconBg: "bg-white/80 text-violet-700 border-violet-200",
                  },
                  {
                    tab: "email",
                    title: "Email & WhatsApp",
                    desc: "Set up instant job digest alerts and auto-scan schedule.",
                    icon: Mail,
                    cardBg: "bg-[#FCE7F3] border-pink-200/90 hover:border-pink-400",
                    iconBg: "bg-white/80 text-pink-700 border-pink-200",
                  },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.tab}
                      type="button"
                      onClick={() => selectTab(card.tab)}
                      className={`text-left rounded-2xl border p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer group ${card.cardBg}`}
                    >
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center mb-3 ${card.iconBg}`}
                      >
                        <Icon size={18} />
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900 transition">
                        {card.title}
                      </h3>
                      <p className="text-xs font-medium text-slate-700/85 mt-1 leading-relaxed">
                        {card.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Latest Top Matches Preview — Warm Ivory/Pearl Container */}
              <div className="bg-[#FDFBF7]/96 backdrop-blur-md rounded-3xl border border-stone-200/90 shadow-sm p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                      Latest Top Job Matches
                    </h3>
                    <p className="text-xs text-slate-600">
                      Highest-scoring opportunities from your recent scans.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectTab("jobs")}
                    className="text-xs font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 cursor-pointer"
                  >
                    View all {jobs.length} jobs <ChevronRight size={14} />
                  </button>
                </div>

                {topDashboardJobs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 p-8 text-center space-y-3">
                    <p className="text-sm font-bold text-slate-800">No job matches yet</p>
                    <p className="text-xs text-slate-600 max-w-md mx-auto">
                      Upload your CV and run a scan to see personalized job recommendations here.
                    </p>
                    <div className="flex justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => selectTab("cvs")}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Upload CV
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunAgent(false)}
                        disabled={agentRunning}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        Run First Scan
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {topDashboardJobs.map((job) => (
                      <div
                        key={job.id}
                        className="rounded-2xl border border-stone-200/90 bg-white hover:border-sky-300 hover:shadow-md p-4 transition flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-sm font-extrabold text-slate-900 line-clamp-1">
                              {job.title}
                            </h4>
                            <span className="shrink-0 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500 text-white shadow-xs">
                              {job.match_score || 0}% Match
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-slate-600">
                            {job.company || "Company"} • {job.location || "Pakistan"}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedJobModal(job)}
                            className="text-xs font-bold text-indigo-700 hover:text-indigo-900 cursor-pointer"
                          >
                            View Details
                          </button>
                          {job.url && (
                            <a
                              href={job.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-indigo-700"
                            >
                              Open Link <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* KPI SUMMARY CARDS — SHOWN ONLY ON MAIN JOB SEARCH VIEW */}
          {activeTab === "jobs" && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
              <StatCard
                label="Total Discovered"
                value={stats.total_jobs || 0}
                bgClass="bg-[#E0F2FE] border-sky-200/90"
                icon={<Briefcase size={18} className="text-sky-700" />}
              />
              <StatCard
                label="Strong Matches"
                value={stats.matched_jobs || 0}
                bgClass="bg-[#DCFCE7] border-emerald-200/90"
                icon={<TrendingUp size={18} className="text-emerald-700" />}
              />
              <StatCard
                label="Fresher / Intern"
                value={stats.fresher_friendly || 0}
                bgClass="bg-[#F3E8FF] border-purple-200/90"
                icon={<GraduationCap size={18} className="text-purple-700" />}
              />
              <StatCard
                label="Saved Jobs"
                value={stats.saved_jobs || 0}
                bgClass="bg-[#FEF9C3] border-yellow-200/90"
                icon={<Bookmark size={18} className="text-amber-700" />}
              />
              <StatCard
                label="Applied"
                value={stats.applied_jobs || 0}
                bgClass="bg-[#FCE7F3] border-pink-200/90"
                icon={<Award size={18} className="text-pink-700" />}
              />
              <StatCard
                label="Active CVs"
                value={stats.uploaded_cvs || 0}
                bgClass="bg-[#E0F7FA] border-cyan-200/90"
                icon={<FolderCheck size={18} className="text-cyan-700" />}
              />
            </div>
          )}

        {/* TAB 1: DISCOVERED JOBS */}
        {activeTab === "jobs" && (
          <div className="space-y-5 sm:space-y-6">
            <div className="bg-[#FDFBF7]/96 p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-sm flex flex-col xl:flex-row gap-3 sm:gap-3.5 xl:items-center justify-between">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1">
                <select
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500"
                >
                  <option value={0}>All Match Scores (0%+)</option>
                  <option value={35}>35%+ Match</option>
                  <option value={50}>50%+ Strong Match</option>
                  <option value={70}>70%+ Top Match</option>
                </select>

                <select
                  value={jobTypeFilter}
                  onChange={(e) => setJobTypeFilter(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Job Types</option>
                  <option value="Internship">Internship Only</option>
                  <option value="Trainee">Trainee / MTO Only</option>
                  <option value="Full-time">Full-time Only</option>
                </select>

                <select
                  value={workMode}
                  onChange={(e) => setWorkMode(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Work Modes</option>
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="On-site">On-site</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-900 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="">All Statuses</option>
                  <option value="new">New</option>
                  <option value="saved">Saved</option>
                  <option value="applied">Applied</option>
                </select>
              </div>

              {!isAdminUser && lastScanCacheNote && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
                  <span>{lastScanCacheNote}</span>
                  <button
                    type="button"
                    disabled={agentRunning || Date.now() < refreshNowCooldownUntil}
                    onClick={() => handleRunAgent(false, true)}
                    className="font-bold text-indigo-300 hover:text-indigo-200 disabled:opacity-45 cursor-pointer transition"
                  >
                    Refresh Now
                  </button>
                </div>
              )}

              {jobs.length > 0 && (
                <button
                  onClick={handleClearJobs}
                  className="w-full xl:w-auto flex items-center justify-center gap-2 text-sm text-rose-600 hover:bg-rose-50 border border-rose-200 px-4 py-2.5 rounded-xl font-bold transition shrink-0"
                >
                  <Trash2 size={16} /> Clear Job List
                </button>
              )}
            </div>

            {loading ? (
              <div className="bg-white p-10 sm:p-12 rounded-3xl border border-slate-200 text-center text-base sm:text-lg font-semibold text-slate-500">
                Loading opportunities...
              </div>
            ) : (
              <div className="space-y-6 sm:space-y-7">
                {groupedSourceSections.map((section) => {
                  const activeSub = sourceActiveSubtab[section.key] || "all";
                  const visibleJobs =
                    activeSub === "best"
                      ? section.best
                      : activeSub === "lowest"
                      ? section.lowest
                      : [...section.best, ...section.lowest];
                  return (
                    <section
                      key={section.key}
                      className="bg-[#FDFBF7]/96 rounded-3xl border border-stone-200/90 shadow-sm overflow-hidden"
                    >
                      <div className={`h-1.5 w-full bg-gradient-to-r ${section.accentBar}`} />
                      <div className="p-4 sm:p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold px-3 py-1 rounded-full border ${section.badgeClass}`}
                              >
                                <Layers size={14} />
                                {section.badgeText}
                              </span>
                              <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-full">
                                {section.totalCount} {section.totalCount === 1 ? "Job" : "Jobs"}
                              </span>
                              {!section.isEnabled && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                                  {section.key === "global_remote"
                                    ? "Currently Unavailable"
                                    : "Currently Disabled"}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 font-medium">{section.subtitle}</p>
                            {!section.isEnabled && section.key !== "global_remote" && (
                              <p className="text-xs font-semibold text-amber-800">
                                <button
                                  type="button"
                                  onClick={() => selectTab("ai")}
                                  className="underline hover:text-indigo-700 cursor-pointer transition"
                                >
                                  Enable from AI &amp; Source Section
                                </button>
                              </p>
                            )}
                          </div>

                          <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-xl shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSourceActiveSubtab((prev) => ({ ...prev, [section.key]: "all" }))
                              }
                              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                activeSub === "all"
                                  ? "bg-[#E0F2FE] text-sky-900 border border-sky-200"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              <span>All</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-white/80 text-sky-800 text-[10px]">
                                {section.totalCount}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSourceActiveSubtab((prev) => ({ ...prev, [section.key]: "best" }))
                              }
                              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                activeSub === "best"
                                  ? "bg-slate-800 text-emerald-300 border border-slate-700"
                                  : "text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              <span>Best</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px]">
                                {section.bestCount}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSourceActiveSubtab((prev) => ({ ...prev, [section.key]: "lowest" }))
                              }
                              className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                activeSub === "lowest"
                                  ? "bg-slate-800 text-amber-300 border border-slate-700"
                                  : "text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              <span>Lowest</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                                {section.lowestCount}
                              </span>
                            </button>
                          </div>
                        </div>

                        {visibleJobs.length === 0 ? (
                          <div className="p-6 rounded-2xl bg-gradient-to-br from-[#EBF7FF] to-[#ECFDF5] border border-dashed border-[#BAE6FD] text-center">
                            <p className="text-sm font-bold text-slate-800">
                              No{" "}
                              {activeSub === "best"
                                ? "best-matching"
                                : activeSub === "lowest"
                                ? "lowest-matching"
                                : ""}{" "}
                              jobs in {section.badgeText} yet.
                            </p>
                            <p className="text-xs text-slate-600 mt-1">
                              {section.totalCount > 0
                                ? `Switch to All (${section.totalCount}) or another tab above to view the listings in this source.`
                                : "Enable this source in AI & Sources and click Scan."}
                            </p>
                          </div>
                        ) : (
                          <ProgressiveJobList
                            key={`${section.key}-${activeSub}`}
                            jobs={visibleJobs}
                            renderJob={(job) => (
                              <div className="bg-gradient-to-br from-[#EBF7FF] via-[#F2FBF9] to-[#ECFDF5] p-4 sm:p-5 rounded-2xl border border-[#BAE6FD] hover:border-[#6EE7B7] shadow-xs hover:shadow-md transition-all flex flex-col lg:flex-row justify-between gap-4 sm:gap-5">
                                <div className="space-y-2.5 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                    <span
                                      className={`text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3 py-1 rounded-full border ${
                                        job.match_score >= 60
                                          ? "bg-emerald-500 text-white border-emerald-600 shadow-xs"
                                          : job.match_score >= 45
                                          ? "bg-amber-100 text-amber-900 border-amber-300"
                                          : "bg-white/90 text-slate-700 border-slate-300"
                                      }`}
                                    >
                                      {job.match_score}% Match ({job.best_cv_name || "General"})
                                    </span>

                                    <span
                                      className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full border ${
                                        job.job_type === "Internship" || job.job_type === "Trainee"
                                          ? "bg-purple-100 text-purple-800 border-purple-200"
                                          : "bg-sky-100 text-sky-900 border-sky-200"
                                      }`}
                                    >
                                      {job.job_type}
                                    </span>

                                    {(job.job_type === "Internship" || job.job_type === "Trainee") && (
                                      <span
                                        className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full border ${
                                          job.stipend_status === "Paid"
                                            ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                            : job.stipend_status === "Unpaid"
                                            ? "bg-rose-100 text-rose-800 border-rose-300"
                                            : "bg-white/90 text-slate-700 border-slate-300"
                                        }`}
                                      >
                                        {job.stipend_status}
                                      </span>
                                    )}

                                    <span className="text-[11px] sm:text-xs font-semibold bg-white/90 border border-sky-200 text-slate-700 px-2.5 sm:px-3 py-1 rounded-full">
                                      {job.work_mode}
                                    </span>

                                    {job.is_fresher_friendly && (
                                      <span className="text-[11px] sm:text-xs font-bold bg-amber-100 border border-amber-300 text-amber-900 px-2.5 sm:px-3 py-1 rounded-full flex items-center gap-1">
                                        <GraduationCap size={14} /> Fresher Friendly
                                      </span>
                                    )}

                                    {(() => {
                                      const postedLabel = getPostedDateLabel(job);
                                      const deadlineInfo = getDeadlineInfo(job);
                                      const applicantsLabel = getApplicantsLabel(job);
                                      return (
                                        <>
                                          {postedLabel && (
                                            <span className="text-[11px] sm:text-xs font-semibold bg-white/90 border border-slate-200 text-slate-700 px-2.5 sm:px-3 py-1 rounded-full inline-flex items-center gap-1">
                                              <Timer size={12} className="text-slate-500" />
                                              {postedLabel}
                                            </span>
                                          )}
                                          {deadlineInfo && (
                                            <span
                                              className={`text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 rounded-full border inline-flex items-center gap-1 ${
                                                deadlineInfo.expired
                                                  ? "bg-rose-100 text-rose-800 border-rose-300"
                                                  : deadlineInfo.urgent
                                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                                  : "bg-indigo-100 text-indigo-800 border-indigo-200"
                                              }`}
                                            >
                                              {deadlineInfo.label}
                                            </span>
                                          )}
                                          {applicantsLabel && (
                                            <span className="text-[11px] sm:text-xs font-semibold bg-teal-100 border border-teal-200 text-teal-900 px-2.5 sm:px-3 py-1 rounded-full inline-flex items-center gap-1">
                                              <Users size={12} className="text-teal-700" />
                                              {applicantsLabel}
                                            </span>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>

                                  <h3 className="text-base sm:text-xl font-extrabold text-slate-900 break-words">
                                    {job.title}
                                  </h3>
                                  <p className="text-sm sm:text-base text-slate-700 font-semibold break-words">
                                    {job.company} •{" "}
                                    <span className="text-slate-600 font-medium">
                                      {job.location || "Remote"}
                                    </span>
                                  </p>

                                  {job.match_reason && (
                                    <p className="text-xs sm:text-sm text-indigo-700 font-semibold">
                                      {job.match_reason}
                                    </p>
                                  )}

                                  {job.missing_skills && job.missing_skills.trim() && (
                                    <div className="inline-flex flex-wrap items-center gap-1.5 text-xs font-bold text-amber-900 bg-amber-100/90 border border-amber-300 px-3 py-1.5 rounded-xl max-w-full">
                                      <span className="uppercase tracking-wider text-amber-800">
                                        Skills Gap:
                                      </span>
                                      <span className="break-words">{job.missing_skills}</span>
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-col justify-between items-stretch lg:items-end gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-sky-200/80">
                                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex lg:flex-wrap lg:justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openJobModalWithReset(job, true)}
                                      className="flex items-center justify-center gap-1.5 bg-purple-100 hover:bg-purple-200/80 text-purple-900 border border-purple-300 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer"
                                    >
                                      <Sparkles size={15} /> AI Cover Letter
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => openJobModalWithReset(job, false)}
                                      className="flex items-center justify-center gap-1.5 bg-white/95 hover:bg-sky-50 text-slate-800 border border-sky-200 hover:border-sky-400 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer"
                                    >
                                      <FileText size={15} /> Open Description
                                    </button>

                                    <a
                                      href={job.apply_url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition shadow-sm"
                                    >
                                      Apply Direct <ExternalLink size={15} />
                                    </a>
                                  </div>

                                  <div className="flex gap-2 justify-end">
                                    <button
                                      type="button"
                                      onClick={() => handleStatusChange(job.id, "saved")}
                                      className={`flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl border text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                        job.status === "saved"
                                          ? "bg-amber-100 border-amber-400 text-amber-900"
                                          : "bg-white/90 border-slate-300 text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900"
                                      }`}
                                    >
                                      <Bookmark size={15} /> Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStatusChange(job.id, "applied")}
                                      className={`flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl border text-xs md:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                        job.status === "applied"
                                          ? "bg-emerald-100 border-emerald-400 text-emerald-900"
                                          : "bg-white/90 border-slate-300 text-slate-700 hover:bg-emerald-50 hover:border-emerald-300 hover:text-emerald-900"
                                      }`}
                                    >
                                      <CheckCircle size={15} /> Applied
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}
                          />
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CV MANAGEMENT */}
        {activeTab === "cvs" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
            <form
              onSubmit={handleUploadCV}
              className="bg-[#E0F7FA]/95 p-5 sm:p-7 rounded-3xl border border-cyan-200/90 shadow-sm space-y-4 sm:space-y-5 h-fit"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                    Upload Your CV / Resume
                  </h2>
                  {settings?.ai_enabled && (
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 flex items-center gap-1">
                      <Sparkles size={13} /> AI Parser Active
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Upload PDF or DOCX resumes. When AI LLM is enabled, it extracts semantic skills, experience level, summary &amp; smart job search queries automatically.
                </p>
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  CV Profile Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Software Quality Assurance CV"
                  value={cvName}
                  onChange={(e) => setCvName(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">Target Role</label>
                <input
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-800 mb-1.5">
                  Resume File (.PDF or .DOCX)
                </label>
                <input
                  ref={cvFileInputRef}
                  type="file"
                  accept=".pdf,.docx"
                  disabled={uploading}
                  onChange={(e) => setCvFile(e.target.files?.[0] || null)}
                  className="w-full text-xs sm:text-sm text-slate-400 file:mr-3 sm:file:mr-4 file:py-2 file:px-3.5 sm:file:py-2.5 sm:file:px-4 file:rounded-xl file:border-0 file:text-xs sm:file:text-sm file:font-bold file:bg-indigo-500/20 file:text-indigo-300 hover:file:bg-indigo-500/30 disabled:opacity-50"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={uploading}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-indigo-600/60 disabled:cursor-not-allowed text-white py-3.5 rounded-2xl text-sm sm:text-base font-extrabold transition shadow-md cursor-pointer"
              >
                {uploading ? (
                  <RefreshCw size={18} className="animate-spin" />
                ) : (
                  <Upload size={18} />
                )}
                {uploading
                  ? uploadStage || "Uploading CV..."
                  : "Upload & Extract Skills"}
              </button>

              {uploading && (
                <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-400/30 flex items-center gap-2.5 text-xs font-semibold text-indigo-200">
                  <RefreshCw size={14} className="animate-spin text-indigo-300 shrink-0" />
                  <span>{uploadStage || "Uploading CV..."}</span>
                </div>
              )}
            </form>

            <div ref={cvListRef} className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-100">
                  Your Uploaded CV Profiles
                </h2>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {cvs.length} {cvs.length === 1 ? "Profile" : "Profiles"}
                </span>
              </div>

              {uploading && (
                <div className="bg-[#111827] p-5 sm:p-6 rounded-2xl border border-indigo-500/35 space-y-3 animate-pulse">
                  <div className="flex items-center justify-between gap-3">
                    <div className="h-5 w-48 rounded-lg bg-slate-800" />
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                      {uploadStage || "Processing..."}
                    </span>
                  </div>
                  <div className="h-3.5 w-64 rounded bg-slate-800/80" />
                  <div className="h-12 w-full rounded-xl bg-slate-900 border border-slate-800" />
                </div>
              )}

              {cvs.length === 0 && !uploading ? (
                <div className="text-sm sm:text-base text-slate-400 bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-sm">
                  No CVs uploaded yet. Upload your first resume to begin matching.
                </div>
              ) : (
                cvs.map((cv) => (
                  <div
                    key={cv.id}
                    className={`bg-white p-5 sm:p-6 rounded-2xl border shadow-sm space-y-3 transition-all duration-500 ${
                      highlightedCvId === cv.id
                        ? "border-emerald-400/70 ring-2 ring-emerald-400/40"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row justify-between items-start gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 break-words">
                            {cv.name}
                          </h3>
                          {highlightedCvId === cv.id && (
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                              Just Added
                            </span>
                          )}
                          {cv.experience_level && (
                            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              {cv.experience_level}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-slate-500 font-medium break-words">
                          Role: <span className="text-slate-800">{cv.target_role}</span> • File:{" "}
                          {cv.filename}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                        <button
                          type="button"
                          onClick={() => handleAtsCheckCV(cv)}
                          disabled={atsCheckingId === cv.id}
                          className="inline-flex items-center gap-1.5 text-xs font-extrabold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-2 rounded-xl transition cursor-pointer"
                          title="Run ATS-Proof compatibility & readability check on this CV"
                        >
                          <ShieldCheck
                            size={14}
                            className={atsCheckingId === cv.id ? "animate-pulse" : ""}
                          />
                          {atsCheckingId === cv.id ? "Checking ATS..." : "ATS Check"}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleReanalyzeCV(cv.id)}
                          disabled={reanalyzingId === cv.id}
                          className="inline-flex items-center gap-1.5 text-xs font-extrabold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-xl transition"
                          title="Re-analyze this CV using your active AI LLM"
                        >
                          <Sparkles
                            size={14}
                            className={reanalyzingId === cv.id ? "animate-spin" : ""}
                          />
                          {reanalyzingId === cv.id ? "Analyzing..." : "Re-Analyze AI"}
                        </button>

                        <button
                          onClick={() => handleDeleteCV(cv.id)}
                          className="text-rose-500 hover:bg-rose-50 p-2 rounded-xl transition"
                          title="Delete CV"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>

                    {cv.ai_summary && (
                      <div className="text-xs sm:text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200/80 break-words">
                        <strong className="text-slate-900">AI Profile Summary:</strong>{" "}
                        {cv.ai_summary}
                      </div>
                    )}

                    <div className="text-xs sm:text-sm text-indigo-700 bg-indigo-50/70 p-3 rounded-xl border border-indigo-100 break-words">
                      <strong>Detected Skills:</strong> {cv.extracted_skills || "General"}
                    </div>

                    {cv.ai_search_queries && (
                      <div className="text-xs sm:text-sm text-indigo-100 bg-indigo-500/15 p-3 rounded-xl border border-indigo-400/30 break-words">
                        <strong className="text-indigo-300">
                          AI Smart Search Queries (Used Automatically in Scans):
                        </strong>{" "}
                        {cv.ai_search_queries}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* SECTIONS 4-6 SETTINGS FORM: AI SETTINGS & SOURCES, EMAIL ALERTS, WHATSAPP ALERTS */}
        {["ai", "email", "whatsapp", "settings"].includes(activeTab) && settings && (
          <form onSubmit={handleSaveSettings} className="max-w-4xl space-y-5 sm:space-y-6 pb-28 sm:pb-24">
            {(activeTab === "ai" || activeTab === "settings") && (
              <>
            <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 text-white p-5 sm:p-7 rounded-3xl border border-indigo-500/30 shadow-xl space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="p-2.5 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 shrink-0">
                    <Bot size={22} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-extrabold text-white flex flex-wrap items-center gap-2">
                      AI LLM Intelligence Engine
                      <span className="text-[10px] sm:text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                        Search + CV Match + Fallback
                      </span>
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                      {isAdminUser
                        ? "Enabling the LLM extracts cleaner job listings and improves CV matching."
                        : "Improves job matching and search quality. Turn on to use AI."}
                    </p>
                  </div>
                </div>

                <label className="inline-flex items-center justify-between sm:justify-start gap-2.5 bg-white/10 px-4 py-2.5 rounded-xl border border-white/15 cursor-pointer shrink-0">
                  <span className="text-sm font-bold text-white">Enable AI LLM</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings.ai_enabled)}
                    onChange={(e) => setSettings({ ...settings, ai_enabled: e.target.checked })}
                    className="w-5 h-5 accent-emerald-400"
                  />
                </label>
              </div>

              <div className="p-3.5 sm:p-4 rounded-2xl bg-indigo-500/15 border border-indigo-400/35 text-xs sm:text-sm text-indigo-100 leading-relaxed">
                <span className="font-extrabold text-amber-300">Tip:</span>{" "}
                {isAdminUser ? (
                  "Enabling the LLM helps extract cleaner, more accurate jobs. If you use Groq here, the same API key is automatically shared with the job sources below."
                ) : (
                  <>
                    Must be enabled for best job search &amp; convenience - we suggest{" "}
                    <a
                      href="https://console.groq.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline font-bold text-emerald-300 hover:text-emerald-200"
                    >
                      Groq
                    </a>{" "}
                    (free API).
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-indigo-200 mb-1.5">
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
                    className="w-full bg-slate-900/90 border border-white/15 rounded-xl px-4 py-3 text-sm sm:text-base font-bold text-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    <option value="groq">Groq Cloud API (console.groq.com)</option>
                    <option value="gemini">Google Gemini API (aistudio.google.com)</option>
                    <option value="openrouter">OpenRouter Free Models (openrouter.ai)</option>
                    <option value="nvidia">NVIDIA NIM API (build.nvidia.com)</option>
                    <option value="ollama">Ollama Local PC (100% Unlimited Free)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-indigo-200 mb-1.5">
                    AI Model
                  </label>
                  <select
                    value={settings.ai_model || AI_MODEL_OPTIONS[currentProvider]?.[0]?.value || "auto"}
                    onChange={(e) => setSettings({ ...settings, ai_model: e.target.value })}
                    className="w-full bg-slate-900/90 border border-white/15 rounded-xl px-4 py-3 text-sm sm:text-base font-bold text-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  >
                    {(AI_MODEL_OPTIONS[currentProvider] || []).map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-indigo-200 mb-1.5">
                  {currentProvider === "groq"
                    ? "Groq API Key (gsk_...)"
                    : currentProvider === "openrouter"
                    ? "OpenRouter API Key (sk-or-...)"
                    : currentProvider === "nvidia"
                    ? "NVIDIA NIM API Key (nvapi-...)"
                    : currentProvider === "ollama"
                    ? "Ollama Server URL (Optional - Default: http://localhost:11434)"
                    : "Google Gemini API Key (AIza...)"}
                </label>
                <input
                  type="text"
                  placeholder={
                    currentProvider === "groq"
                      ? "Paste your free Groq API Key here..."
                      : currentProvider === "openrouter"
                      ? "Paste your free OpenRouter API Key (sk-or-v1-...)..."
                      : currentProvider === "nvidia"
                      ? "Paste your free NVIDIA NIM API Key (nvapi-...)..."
                      : currentProvider === "ollama"
                      ? "http://localhost:11434 (Leave blank for default local Ollama)"
                      : "Paste your free Google Gemini API Key here..."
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
                  className="w-full bg-slate-900/90 border border-white/15 rounded-xl px-4 py-3 text-sm sm:text-base text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />

                {settings.ai_enabled && (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={llmKeyStatus.testing || savingSettings}
                        onClick={handleTestAndSaveLlm}
                        className="inline-flex items-center gap-2 bg-indigo-500 hover:bg-indigo-400 disabled:opacity-60 text-white font-extrabold px-4 py-2 rounded-xl text-xs sm:text-sm transition cursor-pointer shadow-sm"
                      >
                        {llmKeyStatus.testing ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <CheckCircle size={14} />
                        )}
                        {llmKeyStatus.testing ? "Testing..." : "Test & Save"}
                      </button>
                      {llmKeyStatus.message && (
                        <span className="text-xs font-bold text-emerald-300">
                          {llmKeyStatus.message}
                        </span>
                      )}
                      {llmKeyStatus.error && (
                        <span className="text-xs font-bold text-rose-300">
                          {llmKeyStatus.error}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5">
                      <p className="text-xs sm:text-sm text-indigo-100 font-medium">
                        Watch this video to get your Gemini API key. For other AI models, you can search on YouTube or online—many offer free tiers too.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowLlmGuideVideo((prev) => !prev)}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-slate-950 bg-emerald-400 hover:bg-emerald-300 px-3.5 py-2 sm:py-1.5 rounded-lg transition cursor-pointer shrink-0"
                      >
                        <Play size={13} />
                        {showLlmGuideVideo ? "Hide Video" : "Click Now"}
                      </button>
                    </div>
                    {showLlmGuideVideo && (
                      <div className="w-full aspect-video rounded-xl overflow-hidden border border-white/20 bg-black shadow-lg">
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
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-start sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">
                    Use LLM for Job Search Query &amp; Match Filtering
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Matches selected field/city/level against fetched jobs using the saved AI key, then feeds best matches to CV scoring. Falls back to normal filtering automatically if API/net is unavailable.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(settings.ai_search_filter_enabled)}
                  onChange={(e) =>
                    setSettings({ ...settings, ai_search_filter_enabled: e.target.checked })
                  }
                  className="w-5 h-5 accent-emerald-400 shrink-0 mt-1 sm:mt-0"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-300">
                  Tip: Click "Test AI Connection" to verify your provider immediately, then click "Save All Settings" below.
                </span>
                <button
                  type="button"
                  disabled={aiTesting}
                  onClick={handleTestAIConnection}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold px-5 py-2.5 rounded-xl text-sm transition shadow-lg shrink-0"
                >
                  <Sparkles size={16} />
                  {aiTesting ? "Testing LLM..." : "Test AI Connection"}
                </button>
              </div>
            </div>

            <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                  <Key size={20} className="text-indigo-600 shrink-0" />
                  1. Job Sources
                </h2>
                <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                  Required
                </span>
              </div>

              {/* SECTION A: API REQUIRED — MUST ENABLE FOR BEST RESULTS */}
              <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/40 border border-indigo-200/80 space-y-3.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Key size={16} className="text-indigo-600 shrink-0" />
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                      API Required — Must Enable for Best Results
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-600">
                    Enable these sources with your free-tier / free-trial API keys (no payment required; links provided below) to unlock maximum job results. Without them, you will get limited results.
                  </p>
                </div>

                {/* SOURCE 1: JSEARCH (BEST SELECTION) */}
                <div className="p-4 bg-white rounded-2xl border border-indigo-200/80 space-y-3">
                  <label className="flex items-start sm:items-center justify-between gap-3 cursor-pointer">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-900">
                          Source 1: JSearch Live Aggregator (RapidAPI)
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Best Selection
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          Expected: 0–20 jobs/scan
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {isAdminUser
                          ? "API Required: RapidAPI key needed."
                          : "Best results (free-tier RapidAPI key). ~200 scans/month."}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.enable_jsearch)}
                      onChange={(e) => setSettings({ ...settings, enable_jsearch: e.target.checked })}
                      className="w-5 h-5 accent-indigo-600 shrink-0 mt-1 sm:mt-0"
                    />
                  </label>

                  {settings.enable_jsearch && (
                    <div className="space-y-3 pt-1">
                      <input
                        type="text"
                        placeholder="Enter your API"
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
                        className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white"
                      />
                      <p className="text-xs font-semibold text-slate-500">
                        Only ~200 free JSearch RapidAPI scans/requests are allowed per month.
                      </p>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={jsearchKeyStatus.testing || savingSettings}
                          onClick={handleTestAndSaveJSearch}
                          className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-extrabold px-4 py-2 rounded-xl text-xs sm:text-sm transition cursor-pointer shadow-xs"
                        >
                          {jsearchKeyStatus.testing ? (
                            <RefreshCw size={14} className="animate-spin" />
                          ) : (
                            <CheckCircle size={14} />
                          )}
                          {jsearchKeyStatus.testing ? "Testing..." : "Test & Save"}
                        </button>
                        {jsearchKeyStatus.message && (
                          <span className="text-xs font-bold text-emerald-700">
                            {jsearchKeyStatus.message}
                          </span>
                        )}
                        {jsearchKeyStatus.error && (
                          <span className="text-xs font-bold text-rose-600">
                            {jsearchKeyStatus.error}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-indigo-50/70 border border-indigo-100 px-3.5 py-2.5">
                        <p className="text-xs sm:text-sm text-slate-700 font-medium">
                          Get your free key from{" "}
                          <a
                            href="https://rapidapi.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-indigo-700 underline hover:text-indigo-900"
                          >
                            RapidAPI
                          </a>{" "}
                          or watch the short guide.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowJsearchGuideVideo((prev) => !prev)}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-extrabold text-indigo-700 hover:text-indigo-900 bg-white hover:bg-indigo-100/70 border border-indigo-200 px-3 py-2 sm:py-1.5 rounded-lg transition cursor-pointer shrink-0"
                        >
                          <Play size={13} />
                          {showJsearchGuideVideo ? "Hide video" : "Watch video"}
                        </button>
                      </div>
                      {showJsearchGuideVideo && (
                        <div className="w-full aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black shadow-xs">
                          <iframe
                            src={toYouTubeEmbedUrl(JSEARCH_GUIDE_VIDEO_URL)}
                            title="How to get your RapidAPI key in 2 minutes"
                            className="w-full h-full"
                            loading="lazy"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* SOURCE 2: SEARCH API (TAVILY / SERPER) + GROQ */}
                {(() => {
                  const isLlmOnForS2 = Boolean(settings.ai_enabled);
                  const isGroqSelectedForS2 = currentProvider === "groq";
                  const isS2Unlocked = isLlmOnForS2 && isGroqSelectedForS2;
                  const isS2Active = isS2Unlocked && Boolean(settings.enable_ai_web_search);
                  const tavilyEmbedUrl = toYouTubeEmbedUrl(TAVILY_GUIDE_VIDEO_URL);
                  const s2LockMessage = !isLlmOnForS2
                    ? "Locked: Enable LLM above first."
                    : "Locked: Select Groq as the AI provider above to enable this source.";
                  return (
                    <div
                      aria-disabled={!isS2Unlocked}
                      className={`p-4 rounded-2xl border space-y-3 transition ${
                        isS2Unlocked
                          ? "bg-white border-violet-200/90"
                          : "bg-slate-100/80 border-2 border-dashed border-slate-300 opacity-70"
                      }`}
                    >
                      {!isS2Unlocked && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900 bg-amber-100 border border-amber-300 px-3 py-1 rounded-full">
                          <AlertTriangle size={13} />
                          {s2LockMessage}
                        </div>
                      )}
                      <label
                        className={`flex items-start sm:items-center justify-between gap-3 ${
                          isS2Unlocked ? "cursor-pointer" : "cursor-not-allowed select-none"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm sm:text-base font-bold ${
                                isS2Unlocked ? "text-slate-900" : "text-slate-600"
                              }`}
                            >
                              Source 2: Search API + Groq (Tavily / Serper)
                            </span>
                            <span
                              className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full border ${
                                isS2Unlocked
                                  ? "bg-violet-100 text-violet-800 border-violet-200"
                                  : "bg-slate-200 text-slate-600 border-slate-300"
                              }`}
                            >
                              {isS2Unlocked ? "Search API + Groq" : "Locked"}
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              Expected: 0–15 jobs/scan
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                            {isAdminUser
                              ? "API Required: Tavily API key needed (or Serper). Keep Groq enabled in the LLM section above — this source uses it for job extraction."
                              : isS2Unlocked
                              ? "Requires AI enabled + Tavily or Serper API key."
                              : "Locked: Turn on Groq AI first."}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          disabled={!isS2Unlocked}
                          checked={isS2Active}
                          onChange={(e) => {
                            if (!isS2Unlocked) return;
                            const nextChecked = e.target.checked;
                            setSettings({
                              ...settings,
                              enable_ai_web_search: nextChecked,
                            });
                            if (!nextChecked) {
                              setGeminiGroundingKeyStatus((prev) => ({ ...prev, error: "" }));
                            }
                          }}
                          className={`w-5 h-5 shrink-0 mt-1 sm:mt-0 ${
                            isS2Unlocked
                              ? "accent-violet-600 cursor-pointer"
                              : "accent-slate-400 cursor-not-allowed"
                          }`}
                        />
                      </label>

                      <div
                        className={`space-y-2.5 pt-1 border-t border-slate-200/80 transition ${
                          isS2Active ? "" : "opacity-60"
                        }`}
                      >
                        <label className="block text-xs font-bold text-slate-700">
                          Enter your Tavily (tvly-...) or Serper Search API key
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            disabled={!isS2Active}
                            placeholder="Enter your Tavily (tvly-...) or Serper Search API key"
                            value={settings.ai_web_search_api_key || ""}
                            onChange={(e) => {
                              setSettings({
                                ...settings,
                                ai_web_search_api_key: e.target.value,
                              });
                              setGeminiGroundingKeyStatus({
                                verified: false,
                                verifiedKey: "",
                                testing: false,
                                error: "",
                                message: "",
                              });
                            }}
                            className={`w-full sm:flex-1 border rounded-xl px-3.5 py-2.5 text-sm ${
                              !isS2Active
                                ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                : !(settings.ai_web_search_api_key || "").trim()
                                ? "bg-white border-rose-400 ring-1 ring-rose-300"
                                : "bg-white border-slate-300"
                            }`}
                          />
                          <button
                            type="button"
                            disabled={
                              !isS2Active ||
                              geminiGroundingKeyStatus.testing ||
                              savingSettings
                            }
                            onClick={handleTestGeminiGroundingKey}
                            className={`inline-flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold px-4 py-2.5 rounded-xl text-xs sm:text-sm transition shrink-0 shadow-sm ${
                              isS2Active ? "cursor-pointer" : "cursor-not-allowed"
                            }`}
                          >
                            {geminiGroundingKeyStatus.testing ? (
                              <RefreshCw size={14} className="animate-spin" />
                            ) : (
                              <CheckCircle size={14} />
                            )}
                            {geminiGroundingKeyStatus.testing ? "Testing..." : "Test"}
                          </button>
                        </div>

                        {isS2Active && !(settings.ai_web_search_api_key || "").trim() && (
                          <p className="text-xs font-bold text-rose-600">
                            Required: Enter your Tavily or Serper Search API key above before saving with Source 2 enabled.
                          </p>
                        )}
                        {geminiGroundingKeyStatus.message && (
                          <p className="text-xs font-bold text-emerald-700">
                            {geminiGroundingKeyStatus.message}
                          </p>
                        )}
                        {geminiGroundingKeyStatus.error && (
                          <p className="text-xs font-bold text-rose-600">
                            {geminiGroundingKeyStatus.error}
                          </p>
                        )}

                        <p className="text-xs text-slate-600 font-medium">
                          Keep Groq enabled in the LLM section above — this source uses it for job extraction.
                        </p>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-700 font-medium">
                              Get your key from{" "}
                              <a
                                href="https://tavily.com"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-violet-700 underline hover:text-violet-900"
                              >
                                Tavily
                              </a>{" "}
                              or view the quick guide.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowGeminiGroundingGuideVideo((prev) => !prev)}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-bold text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 px-3 py-1.5 rounded-lg transition cursor-pointer shrink-0"
                          >
                            <Play size={13} />
                            {showGeminiGroundingGuideVideo ? "Hide video" : "Watch video"}
                          </button>
                        </div>
                        {showGeminiGroundingGuideVideo && (
                          tavilyEmbedUrl ? (
                            <div className="w-full aspect-video rounded-xl overflow-hidden border border-slate-200 bg-black shadow-sm">
                              <iframe
                                src={tavilyEmbedUrl}
                                title="How to get your Tavily API key"
                                className="w-full h-full"
                                loading="lazy"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                allowFullScreen
                              />
                            </div>
                          ) : (
                            <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3.5 space-y-2 text-xs text-slate-700">
                              <p className="font-extrabold text-violet-900">
                                How to get your free Tavily API Key (<code className="font-mono">tvly-...</code>) in 1 minute:
                              </p>
                              <ol className="list-decimal list-inside space-y-1 text-slate-700">
                                <li>
                                  Go to{" "}
                                  <a
                                    href="https://app.tavily.com/home"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-bold text-violet-700 underline hover:text-violet-900"
                                  >
                                    app.tavily.com/home
                                  </a>{" "}
                                  and sign in with Google or GitHub (free tier — 1,000 searches/month).
                                </li>
                                <li>
                                  In the Tavily Dashboard, click <strong>API Keys</strong> and copy your key starting with <code className="font-mono bg-white px-1 rounded border border-violet-200">tvly-</code>.
                                </li>
                                <li>
                                  Paste it into the input box above, click <strong>Test</strong>, and hit <strong>Save All Settings</strong>.
                                </li>
                              </ol>
                            </div>
                          )
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* SOURCE 4: WEB SEARCH + ANY LLM (LOCKED UNLESS ANY LLM ENABLED) */}
                {(() => {
                  const isAnyLlmReady =
                    Boolean(settings.ai_enabled) &&
                    (currentProvider === "ollama" || Boolean((settings.ai_api_key || "").trim()));
                  return (
                    <div
                      aria-disabled={!isAnyLlmReady}
                      className={`p-4 rounded-2xl border space-y-3 transition ${
                        isAnyLlmReady
                          ? "bg-white border-emerald-200/90"
                          : "bg-slate-100/80 border-2 border-dashed border-slate-300 opacity-70"
                      }`}
                    >
                      {!isAnyLlmReady && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-900 bg-amber-100 border border-amber-300 px-3 py-1 rounded-full">
                          <AlertTriangle size={13} />
                          Must be LLM enabled to use this source
                        </div>
                      )}
                      <label
                        className={`flex items-start sm:items-center justify-between gap-3 ${
                          isAnyLlmReady ? "cursor-pointer" : "cursor-not-allowed select-none"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm sm:text-base font-bold ${
                                isAnyLlmReady ? "text-slate-900" : "text-slate-600"
                              }`}
                            >
                              Source 3: Web Search + LLM (Groq)
                            </span>
                            <span
                              className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full border ${
                                isAnyLlmReady
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                  : "bg-slate-200 text-slate-600 border-slate-300"
                              }`}
                            >
                              {isAnyLlmReady ? `${currentProvider.toUpperCase()} Ready` : "Locked"}
                            </span>
                            <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                              Expected: 4–25 jobs/scan
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                            {isAdminUser
                              ? "API Required: Web search with AI extraction. Works with your active LLM (Groq, Gemini, or Ollama)."
                              : isAnyLlmReady
                              ? "Uses your active AI for web search."
                              : "Locked: Turn on AI first."}
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          disabled={!isAnyLlmReady}
                          checked={isAnyLlmReady && Boolean(settings.enable_llm_web_search)}
                          onChange={(e) => {
                            if (!isAnyLlmReady) return;
                            setSettings({
                              ...settings,
                              enable_llm_web_search: e.target.checked,
                            });
                          }}
                          className={`w-5 h-5 shrink-0 mt-1 sm:mt-0 ${
                            isAnyLlmReady
                              ? "accent-emerald-600 cursor-pointer"
                              : "accent-slate-400 cursor-not-allowed"
                          }`}
                        />
                      </label>

                      {isAnyLlmReady && settings.enable_llm_web_search && (
                        <div className="pt-1">
                          <input
                            type="text"
                            placeholder="Optional Tavily (tvly-...) or Serper Search API Key — leave blank for free DuckDuckGo"
                            value={settings.web_search_api_key || ""}
                            onChange={(e) =>
                              setSettings({ ...settings, web_search_api_key: e.target.value })
                            }
                            className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm text-slate-900 bg-white"
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* SECTION B: NO API REQUIRED — JUST TOGGLE ON */}
              <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/40 border border-emerald-200/80 space-y-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    No API Required — Just Toggle On
                  </h3>
                </div>

                {/* SOURCE 2: LINKEDIN PUBLIC JOBS (SECOND BEST) */}
                <div className="p-4 bg-white rounded-2xl border border-slate-200">
                  <label className="flex items-start sm:items-center justify-between gap-3 cursor-pointer">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-900">
                          Source 4: LinkedIn Public Jobs (Pakistan &amp; Local)
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                          Second Best
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          Expected: 0–25 jobs/scan
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {isAdminUser
                          ? "No API Required — just toggle ON. Fetches public LinkedIn job listings. No API key needed."
                          : "No API key needed. Fetches public LinkedIn jobs."}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.enable_linkedin_public)}
                      onChange={(e) =>
                        setSettings({ ...settings, enable_linkedin_public: e.target.checked })
                      }
                      className="w-5 h-5 accent-indigo-600 shrink-0 mt-1 sm:mt-0"
                    />
                  </label>
                </div>

                {/* SOURCE 5: JOBSPY PUBLIC (INDEED & GLASSDOOR — ZERO-API, ZERO-AI) */}
                <div className="p-4 bg-white rounded-2xl border border-cyan-200/90 transition">
                  <label className="flex items-start sm:items-center justify-between gap-3 cursor-pointer">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-slate-900">
                          Source 5: JobSpy Public (Indeed &amp; Glassdoor)
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-cyan-100 text-cyan-800 border border-cyan-200">
                          Zero-API • Zero-AI
                        </span>
                        <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                          Expected: 0–40 jobs/scan
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                        {isAdminUser
                          ? "No API Required — just toggle ON. Fetches public jobs from Indeed and Glassdoor. No API key needed."
                          : "No API key needed. Fetches Indeed & Glassdoor jobs."}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.enable_jobspy_public)}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          enable_jobspy_public: e.target.checked,
                        })
                      }
                      className="w-5 h-5 accent-cyan-600 cursor-pointer shrink-0 mt-1 sm:mt-0"
                    />
                  </label>
                </div>
              </div>

              <p className="text-xs text-slate-500 italic px-1">
                {isAdminUser
                  ? "Ranges are approximate per scan and vary by field, city, and live market postings. Duplicates and expired deadlines are automatically filtered out."
                  : "Job counts vary by role and city. Duplicates are skipped automatically."}
              </p>

              {/* SEPARATE BLOCK: COMING SOON */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-100/70 border border-dashed border-slate-300 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles size={15} className="text-amber-600 shrink-0" />
                  <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-slate-600">
                    Coming Soon
                  </h3>
                </div>

                {/* SOURCE 6: GLOBAL REMOTE API (SHIFTED FROM SOURCE 5 — LOCKED / COMING SOON) */}
                <div
                  aria-disabled="true"
                  className="flex items-start sm:items-center justify-between gap-3 p-4 bg-slate-100/80 rounded-2xl border-2 border-dashed border-slate-300 opacity-65 pointer-events-none select-none"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-bold text-slate-600">
                        Source 6: Global Remote API (Remotive &amp; Arbeitnow)
                      </span>
                      <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                        Currently Unavailable
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                      Global remote jobs feed — coming soon.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled
                    checked={false}
                    readOnly
                    tabIndex={-1}
                    className="w-5 h-5 accent-slate-400 cursor-not-allowed shrink-0 mt-1 sm:mt-0"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: MUTUALLY EXCLUSIVE IT vs NON-IT FILTER BLOCKS */}
            <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5 sm:space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    2. Job Category Filters (Choose IT Block OR Non-IT Block)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                    Both blocks cannot be active at the same time. Selecting one automatically switches off the other.
                  </p>
                </div>
                <span className="text-xs font-bold uppercase px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                  Mutually Exclusive
                </span>
              </div>

              {/* BLOCK A: IT & COMPUTER SCIENCE */}
              <div
                className={`p-4 sm:p-5 rounded-2xl border-2 transition-all space-y-4 ${
                  activeBlock === "it"
                    ? "border-indigo-500 bg-indigo-50/40 shadow-sm"
                    : "border-slate-200 bg-slate-50/60 opacity-80"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeBlock === "it"}
                        onChange={() => switchFilterBlock("it")}
                        className="w-5 h-5 accent-indigo-600 shrink-0"
                      />
                      <span className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-slate-900">
                        <Cpu size={19} className="text-indigo-600 shrink-0" />
                        Block A: IT &amp; Computer Science
                      </span>
                    </label>
                    <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-[#F5F3FF] text-indigo-800 border border-indigo-200 shadow-xs">
                      <Bot size={13} className="text-indigo-600 shrink-0" />
                      AI LLM • Search + CV + Fallback
                    </span>
                  </div>
                  <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-100 text-indigo-800">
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
                            ? "bg-slate-100/90 border-slate-200 opacity-75 cursor-not-allowed select-none"
                            : checked
                            ? "bg-[#E0F2FE] border-sky-400 shadow-xs cursor-pointer"
                            : "bg-white border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 cursor-pointer"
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
                          className={`w-4 h-4 accent-indigo-600 mt-1 shrink-0 ${
                            isDisabled ? "cursor-not-allowed" : "cursor-pointer"
                          }`}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-extrabold ${
                                isDisabled ? "text-slate-500" : "text-slate-900"
                              }`}
                            >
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
                          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-1.5">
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
                            className={`w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 ${
                              isGlobalRemote
                                ? "bg-slate-100 cursor-not-allowed"
                                : "bg-white"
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
                            isGlobalRemote
                              ? "bg-slate-100 opacity-50 cursor-not-allowed"
                              : "bg-white cursor-pointer"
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
                            className={`w-4 h-4 accent-indigo-600 shrink-0 ${
                              isGlobalRemote ? "cursor-not-allowed" : ""
                            }`}
                          />
                          <span className="text-sm font-bold text-slate-800">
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
                    ? "border-emerald-500 bg-emerald-50/40 shadow-sm"
                    : "border-slate-200 bg-slate-50/60 opacity-80"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={activeBlock === "non_it"}
                        onChange={() => switchFilterBlock("non_it")}
                        className="w-5 h-5 accent-emerald-600 shrink-0"
                      />
                      <span className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-slate-900">
                        <Compass size={19} className="text-emerald-600 shrink-0" />
                        Block B: Non-IT Top Merit Fields (35 Fields + Other)
                      </span>
                    </label>
                    <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-[#DCFCE7] text-emerald-800 border border-emerald-200 shadow-xs">
                      <Bot size={13} className="text-emerald-600 shrink-0" />
                      AI LLM • Search + CV + Fallback
                    </span>
                  </div>
                  <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Min 1 / Max 2 Toggles ({nonItLevelsList.length}/2)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-1.5">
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
                      className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500"
                    >
                      {NON_IT_TOP_FIELDS.map((field) => (
                        <option key={field} value={field}>
                          {field}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-1.5">
                      City / Pakistan Scope (On-Site &amp; Remote Mix)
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
                      className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500"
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
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-1.5">
                      Custom Field Name (Since "Other" Is Selected)
                    </label>
                    <input
                      type="text"
                      placeholder="Type your custom field (e.g. Actuarial Science, Aviation Management, Textile Design)..."
                      value={settings.non_it_custom_field || ""}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          active_filter_block: "non_it",
                          non_it_custom_field: e.target.value,
                        })
                      }
                      className="w-full border-2 border-emerald-400 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <label
                    className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                      activeBlock === "non_it" && nonItLevelsList.includes("regular")
                        ? "bg-white border-emerald-400 shadow-xs"
                        : "bg-white/70 border-slate-200"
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
                      <div className="text-xs text-slate-500">
                        All general / full-time roles in selected field
                      </div>
                    </div>
                  </label>

                  <label
                    className={`p-3.5 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                      activeBlock === "non_it" &&
                      nonItLevelsList.includes("freshers_internships")
                        ? "bg-white border-emerald-400 shadow-xs"
                        : "bg-white/70 border-slate-200"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={
                        activeBlock === "non_it" &&
                        nonItLevelsList.includes("freshers_internships")
                      }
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
                      <div className="text-sm font-extrabold text-slate-900">
                        Freshers &amp; Internships
                      </div>
                      <div className="text-xs text-slate-500">
                        Paid &amp; unpaid internships and fresher/trainee roles
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* BLOCK C: WORLDWIDE APPLY — ANY FIELD & COUNTRY (LOCKED / COMING SOON) */}
              <div
                aria-disabled="true"
                className="p-4 sm:p-5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-100/85 opacity-80 pointer-events-none select-none space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <input
                        type="checkbox"
                        disabled
                        checked={false}
                        readOnly
                        tabIndex={-1}
                        className="w-5 h-5 accent-slate-400 cursor-not-allowed shrink-0"
                      />
                      <span className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-slate-700">
                        <Compass size={19} className="text-slate-500 shrink-0" />
                        Block C: Worldwide Apply — Any Field &amp; Country
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1 sm:ml-8">
                      Work in progress — apply to jobs in any country, city, and field.
                    </p>
                  </div>
                  <span className="text-xs font-extrabold uppercase tracking-wide px-3 py-1 rounded-full bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                    Coming Soon
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                      Select Country
                    </label>
                    <select
                      disabled
                      defaultValue=""
                      tabIndex={-1}
                      className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-400 bg-slate-50 cursor-not-allowed"
                    >
                      <option value="">Select Country</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                      Select City
                    </label>
                    <select
                      disabled
                      defaultValue=""
                      tabIndex={-1}
                      className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-400 bg-slate-50 cursor-not-allowed"
                    >
                      <option value="">Select City</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                      Select Field
                    </label>
                    <select
                      disabled
                      defaultValue=""
                      tabIndex={-1}
                      className="w-full border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-400 bg-slate-50 cursor-not-allowed"
                    >
                      <option value="">Select Field</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white/70 flex items-center gap-3 overflow-hidden">
                    <input
                      type="checkbox"
                      disabled
                      checked={false}
                      readOnly
                      tabIndex={-1}
                      className="w-4 h-4 accent-slate-400 cursor-not-allowed shrink-0"
                    />
                    <div className="blur-[2.5px] min-w-0">
                      <div className="text-sm font-extrabold text-slate-600 tracking-widest truncate">
                        ★★★★★★★★★★★★
                      </div>
                      <div className="text-xs text-slate-400 tracking-wider mt-0.5 truncate">
                        ••••••••••••••••••••••••••••
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white/70 flex items-center gap-3 overflow-hidden">
                    <input
                      type="checkbox"
                      disabled
                      checked={false}
                      readOnly
                      tabIndex={-1}
                      className="w-4 h-4 accent-slate-400 cursor-not-allowed shrink-0"
                    />
                    <div className="blur-[2.5px] min-w-0">
                      <div className="text-sm font-extrabold text-slate-600 tracking-widest truncate">
                        ★★★★★★★★★★★★
                      </div>
                      <div className="text-xs text-slate-400 tracking-wider mt-0.5 truncate">
                        ••••••••••••••••••••••••••••
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-1 flex items-center justify-end">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Coming Soon &bull; Work in Progress
                  </span>
                </div>
              </div>
            </div>
              </>
            )}

            {activeTab === "email" && (
              <>
            <div className="bg-[#FCE7F3]/85 p-5 sm:p-7 rounded-3xl border border-pink-200/90 shadow-sm space-y-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2.5">
                  <Mail size={20} className="text-indigo-600 shrink-0" />
                  {isAdminUser
                    ? "3. Multi-Email Job Digest Alerts (Gmail SMTP)"
                    : "Multi-Email Job Digest Alerts"}
                </h2>
                <input
                  type="checkbox"
                  checked={settings.email_enabled}
                  onChange={(e) => setSettings({ ...settings, email_enabled: e.target.checked })}
                  className="w-5 h-5 accent-indigo-600 shrink-0"
                />
              </div>

              {isAdminUser && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-800 mb-1.5">
                      Sender Gmail Address
                    </label>
                    <input
                      type="email"
                      placeholder="yourname@gmail.com"
                      value={settings.smtp_email}
                      onChange={(e) => setSettings({ ...settings, smtp_email: e.target.value })}
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-800 mb-1.5">
                      Google 16-Digit App Password
                    </label>
                    <input
                      type="password"
                      placeholder="xxxx xxxx xxxx xxxx"
                      value={settings.smtp_app_password}
                      onChange={(e) =>
                        setSettings({ ...settings, smtp_app_password: e.target.value })
                      }
                      className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white"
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
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-5 py-3 rounded-xl text-sm md:text-base font-bold transition cursor-pointer"
              >
                <Send size={16} /> Save &amp; Send Test Email
              </button>
            </div>

            <div className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  4. Telegram Bot Alerts &amp; Auto-Scan Schedule
                </h2>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-400/35">
                  Telegram Locked
                </span>
              </div>

              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 space-y-3 opacity-85">
                <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                  <Lock size={16} className="shrink-0" />
                  <span>Currently unavailable in Pakistan — Coming Soon (Work in Progress)</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <input
                    type="password"
                    disabled
                    placeholder="Telegram Bot Token (Disabled)"
                    value={settings.telegram_bot_token}
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-500 bg-slate-100 cursor-not-allowed opacity-60"
                  />
                  <input
                    type="text"
                    disabled
                    placeholder="Telegram Chat ID (Disabled)"
                    value={settings.telegram_chat_id}
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-500 bg-slate-100 cursor-not-allowed opacity-60"
                  />
                </div>
                <button
                  type="button"
                  disabled
                  className="w-full sm:w-auto flex items-center justify-center gap-2 bg-slate-700 text-slate-300 px-5 py-3 rounded-2xl text-sm font-bold cursor-not-allowed opacity-60"
                >
                  <Lock size={15} /> Telegram Unavailable
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5">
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
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base text-slate-900 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5">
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
                    className="w-full border border-slate-300 rounded-xl px-4 py-3 text-sm sm:text-base font-semibold text-slate-900 bg-white"
                  >
                    {INTERVAL_OPTIONS.map((opt) => (
                      <option key={opt.seconds} value={opt.seconds}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-slate-500 mt-1">
                    Select Off to pause background scans. Manual scans &amp; Email alerts remain unlimited.
                  </p>
                </div>
              </div>
            </div>
            {(() => {
              const isWaLocked = waAvailability.checked && !waAvailability.available;
              return (
                <div
                  className={`p-5 sm:p-7 rounded-3xl shadow-sm space-y-5 transition-all ${
                    isWaLocked
                      ? "bg-white/92 border-2 border-dashed border-sky-200"
                      : "bg-[#DCFCE7]/90 border border-emerald-200/90"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
                      {isWaLocked && <Lock size={18} className="text-sky-600 shrink-0" />}
                      WhatsApp Alerts
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      {isWaLocked ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                          <Lock size={12} /> Currently unavailable
                        </span>
                      ) : (
                        <>
                          <span
                            className={`text-xs font-extrabold px-2.5 py-1 rounded-full border ${
                              (settings.whatsapp_daily_used ?? 0) >=
                              (settings.whatsapp_daily_limit ?? 4)
                                ? "bg-rose-100 text-rose-800 border-rose-300"
                                : "bg-[#FFEDD5] text-orange-900 border-orange-300/80"
                            }`}
                          >
                            Daily Limit: {settings.whatsapp_daily_used ?? 0} /{" "}
                            {settings.whatsapp_daily_limit ?? 4}
                          </span>
                          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white/85 text-emerald-800 border border-emerald-200">
                            Job Digests
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {isWaLocked ? (
                    <div className="rounded-2xl border border-sky-200 bg-sky-50/80 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm font-semibold text-sky-900">
                      <Lock size={15} className="text-sky-600 shrink-0 mt-0.5" />
                      <span>
                        Currently unavailable — your saved WhatsApp number and alert setting are
                        preserved and will automatically re-enable once the service is back online.
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs font-medium text-emerald-950/75 -mt-2">
                      Up to 4 WhatsApp alerts per day (resets at 12:00 AM). Scans and Email are
                      unlimited.
                    </p>
                  )}

                  <div
                    className={`grid grid-cols-1 md:grid-cols-2 gap-4 items-center ${
                      isWaLocked ? "opacity-65" : ""
                    }`}
                  >
                    <div>
                      <label className="block text-sm font-bold text-slate-800 mb-1.5">
                        WhatsApp Number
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
                        className={`w-full rounded-xl px-4 py-3 text-sm sm:text-base placeholder:text-slate-400 focus:outline-none ${
                          isWaLocked
                            ? "border border-slate-200 text-slate-500 bg-slate-50 cursor-not-allowed"
                            : "border border-emerald-300/90 text-slate-900 bg-white focus:ring-2 focus:ring-emerald-500"
                        }`}
                      />
                    </div>

                    <div className="md:pt-6">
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
                        className={`flex items-center gap-3 text-left ${
                          isWaLocked ? "cursor-not-allowed" : "cursor-pointer group"
                        }`}
                      >
                        <span
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors border ${
                            settings.whatsapp_alerts_enabled
                              ? "bg-emerald-500 border-emerald-400"
                              : "bg-slate-400 border-slate-500"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                              settings.whatsapp_alerts_enabled ? "translate-x-6" : "translate-x-1"
                            }`}
                          />
                        </span>
                        <span className="text-sm sm:text-base font-bold text-slate-900 transition">
                          Enable WhatsApp Job Digests
                        </span>
                      </button>
                    </div>
                  </div>

                  {!isWaLocked && (
                    <p className="text-xs sm:text-sm text-emerald-950/75">
                      Receive one combined job digest per scan. Respects your selected auto-scan
                      timer; manual scans are not locked.
                    </p>
                  )}
                </div>
              );
            })()}
              </>
            )}

            {/* FLOATING SAVE ALL SETTINGS BUTTON */}
            <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50">
              <button
                type="submit"
                disabled={loading || savingSettings}
                className="save-gradient-btn text-white px-5 sm:px-6 py-3 sm:py-3.5 rounded-2xl text-sm sm:text-base font-semibold tracking-wide border border-white/25 cursor-pointer disabled:opacity-75 disabled:cursor-wait disabled:animate-pulse flex items-center gap-2 shadow-xl"
              >
                {(loading || savingSettings) && <RefreshCw size={16} className="animate-spin" />}
                <span>
                  {savingSettings
                    ? "Validating & Saving..."
                    : loading
                    ? "Saving Settings..."
                    : "Save All Settings"}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 4: AGENT LOGS */}
        {activeTab === "logs" && (
          <div className="bg-[#FDFBF7]/96 p-5 sm:p-7 rounded-3xl border border-stone-200/90 shadow-sm max-w-5xl">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  Your Personal Agent Execution History
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {isAdminUser
                    ? "Shows exact selected sources run and step-by-step priority fallback traces."
                    : "Summary of your recent job scans, sources checked, and matching results."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefreshLogs}
                  disabled={logsLoading}
                  className="flex-1 sm:flex-initial justify-center text-xs sm:text-sm text-indigo-600 hover:text-indigo-800 disabled:opacity-60 font-bold flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 px-3.5 sm:px-4 py-2 rounded-xl transition cursor-pointer"
                >
                  <RefreshCw size={16} className={logsLoading ? "animate-spin" : ""} />
                  {logsLoading ? "Refreshing..." : "Refresh Logs"}
                </button>
                <button
                  type="button"
                  onClick={handleClearLogs}
                  disabled={clearingLogs || logs.length === 0}
                  className="flex-1 sm:flex-initial justify-center text-xs sm:text-sm text-rose-600 hover:text-rose-800 disabled:opacity-50 font-bold flex items-center gap-1.5 bg-rose-50 hover:bg-rose-100 px-3.5 sm:px-4 py-2 rounded-xl transition cursor-pointer"
                >
                  <Trash2 size={16} />
                  {clearingLogs ? "Clearing..." : "Clear History"}
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {logs.length === 0 ? (
                <p className="text-sm sm:text-base text-slate-500 py-6">
                  No logs recorded yet. Click "Scan Jobs Now" to run your first discovery cycle.
                </p>
              ) : (
                groupAgentLogs(logs).map((group) => {
                  const isExpanded = Boolean(expandedLogRuns[group.key]);
                  const headerStyle = getLogLevelStyle(group.status);
                  const formattedRun = formatWebExecutionLog(group, { isAdmin: isAdminUser });
                  const badgeText = isAdminUser ? group.jobsBadgeText : formattedRun.jobsBadgeText;
                  const cardTitle = isAdminUser ? group.title : formattedRun.friendlyTitle;
                  return (
                    <div
                      key={group.key}
                      className={`rounded-2xl border overflow-hidden transition ${headerStyle.card}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleLogRun(group.key)}
                        className="w-full p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-left hover:bg-slate-800/60 transition cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                          <span className="mt-0.5 text-slate-400 shrink-0">
                            {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                              <span
                                className={`text-[10px] sm:text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${headerStyle.badge}`}
                              >
                                {headerStyle.label}
                              </span>
                              {badgeText && (
                                <span className="text-[10px] sm:text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700">
                                  {badgeText}
                                </span>
                              )}
                              {isAdminUser && (
                                <span className="text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800/90 text-slate-300 border border-slate-700/80">
                                  {group.steps.length} step{group.steps.length === 1 ? "" : "s"}
                                </span>
                              )}
                            </div>
                            <p className="text-xs sm:text-sm font-bold text-slate-100 break-words">
                              {cardTitle}
                            </p>
                            {!isAdminUser && formattedRun.collapsedSummary && (
                              <p className="text-xs text-slate-300 font-medium break-words">
                                {formattedRun.collapsedSummary}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-7 sm:pl-0">
                          <span className="text-slate-400 text-[11px] sm:text-xs font-semibold">
                            {group.timestamp}
                          </span>
                          <span className="text-xs font-bold text-indigo-300 bg-indigo-500/15 border border-indigo-400/35 px-3 py-1 rounded-lg">
                            {isExpanded ? "Collapse" : "Expand"}
                          </span>
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-800 bg-[#0b1120] px-3.5 sm:px-4 py-3 space-y-2.5">
                          {isAdminUser ? (
                            group.steps.map((step, sIdx) => {
                              const style = getLogLevelStyle(step.level);
                              const { sourceTag, text } = parseLogEntry(step.message);
                              return (
                                <div
                                  key={step.id}
                                  className="flex items-start gap-2.5 sm:gap-3 relative"
                                >
                                  <div className="flex flex-col items-center shrink-0 mt-1">
                                    <span
                                      className={`w-2.5 h-2.5 rounded-full ${
                                        step.level === "SUCCESS"
                                          ? "bg-emerald-500"
                                          : step.level === "ERROR"
                                          ? "bg-rose-500"
                                          : step.level === "WARNING"
                                          ? "bg-amber-500"
                                          : "bg-indigo-500"
                                      }`}
                                    />
                                    {sIdx < group.steps.length - 1 && (
                                      <span className="w-px h-full min-h-[18px] bg-slate-200 mt-1" />
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0 pb-1">
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                        <span
                                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${style.badge}`}
                                        >
                                          {style.label}
                                        </span>
                                        {sourceTag && (
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-50 text-slate-600 border border-slate-200">
                                            {sourceTag}
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] sm:text-[11px] text-slate-400 font-medium">
                                        {step.created_at}
                                      </span>
                                    </div>
                                    <p className="text-xs sm:text-sm text-slate-700 font-medium mt-1 break-words">
                                      {text}
                                    </p>
                                  </div>
                                </div>
                              );
                            })
                          ) : (
                            <ul className="space-y-2">
                              {formattedRun.expandedBullets.map((item, bIdx) => (
                                <li
                                  key={`${group.key}-b-${bIdx}`}
                                  className="flex items-start gap-2.5 text-xs sm:text-sm"
                                >
                                  <span
                                    className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                                      item.tone === "success"
                                        ? "bg-emerald-400"
                                        : item.tone === "warning"
                                        ? "bg-amber-400"
                                        : item.tone === "error"
                                        ? "bg-rose-400"
                                        : "bg-indigo-400"
                                    }`}
                                  />
                                  <span className="text-slate-300 leading-relaxed">
                                    <strong className="text-slate-100 font-bold">
                                      {item.label}:
                                    </strong>{" "}
                                    {item.text}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: ACCOUNT & SECURITY SETTINGS */}
        {activeTab === "account" && (
          <div className="max-w-4xl space-y-5 sm:space-y-6 pb-8">
            <div>
              <h2 className="text-2xl md:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
                <UserCog size={26} className="text-indigo-600 shrink-0" />
                Account &amp; Security Settings
              </h2>
              <p className="text-sm sm:text-base text-slate-500 mt-1">
                Manage your profile credentials, Two-Factor Authentication (2FA), and session access.
              </p>
            </div>

            <div className="bg-[#F3E8FF]/92 p-5 sm:p-6 rounded-3xl border border-purple-200/90 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <UserAvatar user={user} src={profileAvatar} size="lg" />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                      Signed In Account
                    </p>
                    <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-0.5 break-words">
                      {user.full_name}
                    </h3>
                    <p className="text-sm sm:text-base text-slate-600 break-all">{user.email}</p>
                  </div>
                </div>
                <span
                  className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase shrink-0 ${
                    isAdminUser
                      ? "bg-amber-100 text-amber-800"
                      : "bg-indigo-100 text-indigo-800"
                  }`}
                >
                  {isAdminUser ? "System Administrator" : "Standard User"}
                </span>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-400">
                  Profile Picture
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    placeholder="Enter profile picture URL (https://...)"
                    value={avatarUrlInput}
                    onChange={(e) => setAvatarUrlInput(e.target.value)}
                    className="flex-1 border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleSaveAvatarUrl}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer"
                    >
                      Save URL
                    </button>
                    <label className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-xs font-bold transition cursor-pointer">
                      <Upload size={14} />
                      Upload Photo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileUpload}
                        className="hidden"
                      />
                    </label>
                    {profileAvatar && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold transition cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {!isAdminUser && (
              <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 max-w-xl">
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
                    <ShieldCheck size={22} className="text-indigo-600 shrink-0" />
                    Two-Factor Authentication (2FA)
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                    Add an extra layer of security to your account. When enabled, a 6-digit verification code will be sent to{" "}
                    <strong className="break-all">{user.email}</strong> each time you sign in.
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`text-xs font-extrabold px-3 py-1.5 rounded-full ${
                      user.two_fa_enabled
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {user.two_fa_enabled ? "Enabled" : "Disabled"}
                  </span>
                  <button
                    type="button"
                    disabled={twoFaLoading}
                    onClick={handleToggle2FA}
                    className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white transition shadow-sm ${
                      user.two_fa_enabled
                        ? "bg-rose-600 hover:bg-rose-700"
                        : "bg-indigo-600 hover:bg-indigo-700"
                    }`}
                  >
                    {twoFaLoading
                      ? "Updating..."
                      : user.two_fa_enabled
                      ? "Disable 2FA"
                      : "Enable 2FA"}
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={handleChangePassword}
              className="bg-white p-5 sm:p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Change Account Password
                </h3>
                <span className="text-xs text-slate-400 font-medium">
                  Click eye icon to show/hide password
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5">
                    Current Password
                  </label>
                  <HoldPasswordInput
                    placeholder="Current password"
                    value={pwdForm.current_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl pl-3.5 pr-10 py-3 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5">
                    New Password
                  </label>
                  <HoldPasswordInput
                    placeholder="Create strong password"
                    minLength={12}
                    value={pwdForm.new_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl pl-3.5 pr-10 py-3 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5">
                    Confirm New Password
                  </label>
                  <HoldPasswordInput
                    placeholder="Re-enter password"
                    minLength={12}
                    value={pwdForm.confirm_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
                    className="w-full border border-slate-300 rounded-xl pl-3.5 pr-10 py-3 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <PasswordStrengthChecklist password={pwdForm.new_password} />

              {pwdForm.confirm_password.length > 0 && !settingsPwdMatch && (
                <p className="text-sm font-bold text-rose-600">
                  New password and confirm password do not match yet.
                </p>
              )}

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={
                    pwdLoading || !settingsPwdValid || !settingsPwdMatch || !pwdForm.current_password
                  }
                  className={`w-full sm:w-auto px-6 py-3.5 rounded-2xl text-sm sm:text-base font-extrabold text-white transition shadow-sm ${
                    pwdLoading || !settingsPwdValid || !settingsPwdMatch || !pwdForm.current_password
                      ? "bg-slate-400 cursor-not-allowed opacity-70"
                      : "bg-indigo-600 hover:bg-indigo-700"
                  }`}
                >
                  {pwdLoading ? "Updating Password..." : "Update Password"}
                </button>
              </div>
            </form>

            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-slate-500">End your active session on this browser.</p>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-rose-600 hover:bg-rose-700 text-white px-6 py-3 rounded-2xl text-sm sm:text-base font-extrabold transition shadow-md"
              >
                <LogOut size={18} />
                Sign Out
              </button>
            </div>
          </div>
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