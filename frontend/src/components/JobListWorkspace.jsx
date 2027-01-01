import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  Bookmark,
  Briefcase,
  Building2,
  Check,
  CheckCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Lightbulb,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { fetchEaseApply, queueEaseApplyJobs } from "../api";
import {
  getEligibilityBadgeClasses,
  getJobApplyEligibility,
} from "../utils/easeApplyBadge";

const PAGE_SIZE = 8;

const COMPANY_PALETTES = [
  "bg-indigo-50 text-indigo-700 border-indigo-200",
  "bg-sky-50 text-sky-700 border-sky-200",
  "bg-emerald-50 text-emerald-700 border-emerald-200",
  "bg-violet-50 text-violet-700 border-violet-200",
  "bg-rose-50 text-rose-700 border-rose-200",
  "bg-amber-50 text-amber-800 border-amber-200",
  "bg-teal-50 text-teal-700 border-teal-200",
];

const AGGREGATOR_DOMAINS = new Set([
  "linkedin.com",
  "indeed.com",
  "glassdoor.com",
  "glassdoor.co.uk",
  "rozee.pk",
  "mustakbil.com",
  "remotive.com",
  "arbeitnow.com",
  "greenhouse.io",
  "boards.greenhouse.io",
  "lever.co",
  "jobs.lever.co",
  "workable.com",
  "apply.workable.com",
  "ashbyhq.com",
  "smartrecruiters.com",
  "myworkdayjobs.com",
  "bamboohr.com",
  "ziprecruiter.com",
  "monster.com",
  "simplyhired.com",
  "jooble.org",
  "bayt.com",
  "gulftalent.com",
  "naukri.com",
  "indeed.pk",
  "google.com",
  "bit.ly",
  "t.co",
  "tinyurl.com",
]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "icloud.com",
  "protonmail.com",
  "proton.me",
  "aol.com",
]);

const COMPANY_NOISE_WORDS = new Set([
  "pvt",
  "ltd",
  "limited",
  "inc",
  "llc",
  "corp",
  "corporation",
  "co",
  "company",
  "private",
  "the",
  "of",
  "and",
  "&",
]);

function getCompanyInitials(company) {
  const raw = String(company || "").trim();
  if (!raw) return "CO";

  const words = raw
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return "CO";

  // Multi-word company names: e.g. "Soliton Technologies Pvt Ltd" -> "ST"
  const meaningful = words.filter((w) => !COMPANY_NOISE_WORDS.has(w.toLowerCase()));
  const useWords = meaningful.length >= 2 ? meaningful : words;
  if (useWords.length >= 2) {
    return (useWords[0][0] + useWords[1][0]).toUpperCase();
  }

  // Single-word company name
  const single = useWords[0];
  // CamelCase split: e.g. "DevSinc" -> ["Dev", "Sinc"] -> "DS"
  const camelParts = single.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(" ").filter(Boolean);
  if (camelParts.length >= 2) {
    return (camelParts[0][0] + camelParts[1][0]).toUpperCase();
  }

  // Recognizable compound brand suffixes: e.g. "Kodifly" -> "KF", "Shopify" -> "SI" / "SF"
  const suffixMatch = single.match(
    /^([A-Za-z]{2,}?)(fly|labs?|tech|soft|ware|hub|box|dev|app|bit|sys|net|pay|cloud|sync|works|mind|byte|code|data|flow|link|wave|grid|nest|craft|forge|core|base|ify)$/i
  );
  if (suffixMatch && suffixMatch[1] && suffixMatch[2]) {
    return (suffixMatch[1][0] + suffixMatch[2][0]).toUpperCase();
  }

  return single.slice(0, 2).toUpperCase() || "CO";
}

function extractRootDomain(urlStr) {
  const raw = String(urlStr || "").trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return "";
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || !host.includes(".")) return "";
    // Check if host or its parent domain is a known job aggregator
    const parts = host.split(".");
    const baseDomain = parts.length >= 2 ? parts.slice(-2).join(".") : host;
    if (AGGREGATOR_DOMAINS.has(host) || AGGREGATOR_DOMAINS.has(baseDomain)) {
      return "";
    }
    // Strip common subdomains like careers., jobs., apply.
    const cleanHost = host.replace(/^(careers|jobs|apply|hiring|talent|work|join)\./, "");
    return cleanHost || baseDomain;
  } catch {
    return "";
  }
}

function extractEmailDomain(job) {
  const url = String(job?.apply_url || "").trim();
  const desc = String(job?.description || "");
  const mMailto = url.match(/^mailto:[^@\s]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/i);
  const mDesc = desc.match(/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
  const dom = (mMailto?.[1] || mDesc?.[1] || "").toLowerCase().replace(/^www\./, "");
  if (!dom || FREE_EMAIL_DOMAINS.has(dom) || AGGREGATOR_DOMAINS.has(dom)) return "";
  return dom;
}

function inferCompanyDomains(company) {
  const clean = String(company || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .trim();
  if (!clean) return [];
  const words = clean.split(/\s+/).filter((w) => w && !COMPANY_NOISE_WORDS.has(w));
  if (!words.length) return [];
  const slug = words.join("");
  const domains = [];
  if (slug.length >= 3 && slug.length <= 28) {
    domains.push(`${slug}.com`);
  }
  if (words.length >= 2 && words[0].length >= 4) {
    const firstOnly = `${words[0]}.com`;
    if (!domains.includes(firstOnly)) domains.push(firstOnly);
  }
  return domains;
}

function getCompanyLogoCandidates(job) {
  const urls = [];
  const addUnique = (u) => {
    const clean = String(u || "").trim();
    if (clean && /^https?:\/\//i.test(clean) && !urls.includes(clean)) {
      urls.push(clean);
    }
  };

  // 1. Explicit logo fields first
  addUnique(job?.company_logo);
  addUnique(job?.logo_url);
  addUnique(job?.employer_logo);

  // 2. Domain extraction from explicit website, direct apply URL, or hiring email
  const domains = [];
  const addDom = (d) => {
    if (d && !domains.includes(d)) domains.push(d);
  };
  addDom(extractRootDomain(job?.company_website));
  addDom(extractRootDomain(job?.employer_website));
  addDom(extractRootDomain(job?.company_url));
  addDom(extractRootDomain(job?.apply_url || job?.url));
  addDom(extractEmailDomain(job));

  // If no direct non-aggregator domain was found, try clean inferred company domain
  if (domains.length === 0) {
    inferCompanyDomains(job?.company).forEach(addDom);
  }

  for (const dom of domains.slice(0, 2)) {
    addUnique(`https://logo.clearbit.com/${dom}`);
    addUnique(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`);
  }

  return urls;
}

function CompanyLogoAvatar({ job, size = "md" }) {
  const candidates = useMemo(() => getCompanyLogoCandidates(job), [job]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [job?.id, job?.company, job?.company_logo, job?.logo_url, job?.employer_logo]);

  const sizeClasses =
    size === "lg"
      ? "w-12 h-12 sm:w-14 sm:h-14 rounded-2xl text-base"
      : "w-12 h-12 rounded-xl text-sm";

  const currentUrl = candidates[idx];
  const initials = getCompanyInitials(job?.company);
  const tone = getCompanyTone(job?.company);

  if (currentUrl) {
    const isGoogleFavicon = currentUrl.includes("google.com/s2/favicons");
    return (
      <div
        className={`${sizeClasses} border border-slate-200/90 bg-white flex items-center justify-center shrink-0 overflow-hidden p-1.5 shadow-2xs`}
      >
        <img
          src={currentUrl}
          alt={`${job?.company || "Company"} logo`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain"
          onError={() => setIdx((prev) => prev + 1)}
          onLoad={(e) => {
            const w = e.currentTarget.naturalWidth || 0;
            const h = e.currentTarget.naturalHeight || 0;
            // Reject broken 0px images or Google's default 16x16 generic globe placeholder
            if (w === 0 || h === 0 || (isGoogleFavicon && w <= 16 && h <= 16)) {
              setIdx((prev) => prev + 1);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} border font-black flex items-center justify-center shrink-0 select-none ${tone}`}
      aria-label={`${job?.company || "Company"} initials`}
    >
      {initials}
    </div>
  );
}

function getCompanyTone(company) {
  const str = String(company || "");
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % COMPANY_PALETTES.length;
  }
  return COMPANY_PALETTES[Math.abs(hash) % COMPANY_PALETTES.length];
}

function stripHtml(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractRequirements(job) {
  const clean = stripHtml(job?.description || "");
  const lines = clean
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*▪–\d.)\s]+/, "").trim())
    .filter((l) => l.length >= 18 && l.length <= 200);

  const reqKeywords = [
    "experience",
    "degree",
    "bachelor",
    "bs ",
    "bsc",
    "proficien",
    "strong",
    "knowledge",
    "skill",
    "familiar",
    "ability",
    "understanding",
    "hands-on",
    "pursuing",
    "must",
    "require",
    "communication",
    "team",
    "year",
  ];
  const matched = lines.filter((l) =>
    reqKeywords.some((k) => l.toLowerCase().includes(k))
  );
  if (matched.length >= 2) return matched.slice(0, 5);
  if (lines.length >= 2) return lines.slice(0, 4);

  const fallback = [];
  if (job?.job_type) fallback.push(`Role type: ${job.job_type} (${job.work_mode || "Flexible"}).`);
  if (job?.is_fresher_friendly) fallback.push("Open to fresh graduates, interns, and entry-level candidates.");
  if (job?.missing_skills) fallback.push(`Helpful skills to highlight: ${job.missing_skills}.`);
  return fallback.length
    ? fallback
    : ["Review the full posting via the application link for complete role requirements."];
}

const KNOWN_SKILLS = [
  "Python", "JavaScript", "TypeScript", "Java", "C++", "C#", "SQL",
  "React", "Next.js", "Node.js", "FastAPI", "Django", "Flask", "Laravel",
  "PostgreSQL", "MySQL", "MongoDB", "Redis", "Docker", "Kubernetes",
  "AWS", "Azure", "GCP", "Git", "REST API", "GraphQL", "Playwright",
  "Selenium", "Postman", "SQA", "QA", "Machine Learning", "AI", "NLP",
  "Data Science", "Power BI", "Excel", "Figma", "Tailwind", "Flutter",
  "React Native", "Linux", "Agile", "Scrum", "System Design", "DSA",
  "Problem Solving", "Communication",
];

function extractKeySkills(job) {
  const hay = `${job?.title || ""} ${job?.description || ""} ${job?.match_reason || ""} ${job?.missing_skills || ""}`.toLowerCase();
  const found = [];
  for (const sk of KNOWN_SKILLS) {
    const escaped = sk.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i");
    if (re.test(hay)) found.push(sk);
  }
  if (job?.missing_skills) {
    String(job.missing_skills)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => {
        if (!found.some((f) => f.toLowerCase() === s.toLowerCase())) {
          found.push(s);
        }
      });
  }
  return found.slice(0, 10);
}

function getPostedAge(job, getPostedDateLabel) {
  if (typeof getPostedDateLabel === "function") {
    const lbl = getPostedDateLabel(job);
    if (lbl) return lbl;
  }
  const raw = job?.posted_at || job?.created_at;
  if (!raw) return "Recently";
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) return String(raw).slice(0, 18);
  const diffHours = Math.max(0, Math.floor((Date.now() - ts) / 3600000));
  if (diffHours < 1) return "Just now";
  if (diffHours < 24) return `${diffHours}h ago`;
  const days = Math.floor(diffHours / 24);
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function getJobTimestamp(job) {
  const ts = Date.parse(job?.posted_at || job?.created_at || "");
  return Number.isFinite(ts) ? ts : Number(job?.id || 0);
}

function getSourceShortLabel(source) {
  const s = String(source || "").toLowerCase();
  if (s === "jsearch") return "JSearch";
  if (s === "ai_web_search") return "Search API";
  if (s === "llm_web_search") return "LLM Web";
  if (s === "linkedin" || s === "linkedin_public") return "LinkedIn";
  if (s === "jobspy_public") return "Indeed / JobSpy";
  if (s === "remotive" || s === "arbeitnow" || s === "global_remote") return "Global Remote";
  return source || "Job Board";
}

function matchesSourceKey(job, sourceKey) {
  if (!sourceKey || sourceKey === "all") return true;
  const s = String(job?.source || "").toLowerCase();
  if (sourceKey === "linkedin_public") return s === "linkedin" || s === "linkedin_public";
  if (sourceKey === "global_remote") return s === "remotive" || s === "arbeitnow" || s === "global_remote";
  return s === sourceKey;
}

export default function JobListWorkspace({
  jobs = [],
  cvs = [],
  groupedSourceSections = [],
  loading = false,
  minScore,
  setMinScore,
  jobTypeFilter,
  setJobTypeFilter,
  workMode,
  setWorkMode,
  statusFilter,
  setStatusFilter,
  isAdminUser = false,
  lastScanCacheNote = "",
  agentRunning = false,
  refreshNowCooldownUntil = 0,
  onRunAgent,
  onClearJobs,
  onStatusChange,
  onOpenAICoverLetter,
  onNavigateTab,
  getPostedDateLabel,
  getDeadlineInfo,
  showToast,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stipendFilter, setStipendFilter] = useState("");
  const [sortBy, setSortBy] = useState("relevant"); // "relevant" | "highest" | "newest"
  const [page, setPage] = useState(1);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Reset skills expansion whenever a different job is selected
  useEffect(() => {
    setShowAllSkills(false);
  }, [selectedJobId]);

  // Read-only Ease Apply gate info so we respect 0-CV lock & multi-CV selection
  const [easeOverview, setEaseOverview] = useState(null);
  const [queueingJobId, setQueueingJobId] = useState(null);

  useEffect(() => {
    let mounted = true;
    fetchEaseApply()
      .then((ov) => {
        if (mounted) setEaseOverview(ov);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [cvs.length]);

  // Dynamic filter dropdown options from discovered jobs
  const cityOptions = useMemo(() => {
    const set = new Set();
    jobs.forEach((j) => {
      const loc = String(j?.location || "").trim();
      if (loc) {
        const primary = loc.split(",")[0].trim();
        if (primary && primary.length <= 32) set.add(primary);
      }
    });
    return Array.from(set).sort().slice(0, 20);
  }, [jobs]);

  const categoryOptions = useMemo(() => {
    const set = new Set();
    jobs.forEach((j) => {
      const c = String(j?.category || "").trim();
      if (c) set.add(c);
    });
    return Array.from(set).sort().slice(0, 20);
  }, [jobs]);

  // Filtered & sorted jobs list
  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (jobs || []).filter((j) => {
      if (!matchesSourceKey(j, sourceFilter)) return false;
      if (cityFilter) {
        const loc = String(j?.location || "").toLowerCase();
        if (!loc.includes(cityFilter.toLowerCase())) return false;
      }
      if (categoryFilter) {
        const cat = String(j?.category || "").toLowerCase();
        if (cat !== categoryFilter.toLowerCase()) return false;
      }
      if (stipendFilter) {
        const st = String(j?.stipend_status || "").toLowerCase();
        if (st !== stipendFilter.toLowerCase()) return false;
      }
      if (!q) return true;
      const hay = [
        j?.title,
        j?.company,
        j?.location,
        j?.work_mode,
        j?.job_type,
        j?.category,
        j?.source,
        j?.description,
        j?.match_reason,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    if (sortBy === "highest") {
      return [...list].sort(
        (a, b) => Number(b?.match_score || 0) - Number(a?.match_score || 0)
      );
    }
    if (sortBy === "newest") {
      return [...list].sort((a, b) => getJobTimestamp(b) - getJobTimestamp(a));
    }
    // "relevant": keep backend hybrid relevance rank order
    return list;
  }, [jobs, searchQuery, sourceFilter, cityFilter, categoryFilter, stipendFilter, sortBy]);

  // Reset pagination when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, sourceFilter, cityFilter, categoryFilter, stipendFilter, sortBy, minScore, jobTypeFilter, workMode, statusFilter]);

  const totalJobs = filteredJobs.length;
  const totalPages = Math.max(1, Math.ceil(totalJobs / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pageJobs = useMemo(
    () => filteredJobs.slice(startIdx, startIdx + PAGE_SIZE),
    [filteredJobs, startIdx]
  );

  // Auto-select first visible job on load / filter change if current selection isn't in filtered list
  useEffect(() => {
    if (!filteredJobs.length) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !filteredJobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(pageJobs[0]?.id ?? filteredJobs[0]?.id ?? null);
    }
  }, [filteredJobs, pageJobs, selectedJobId]);

  const selectedJob = useMemo(() => {
    if (!filteredJobs.length) return null;
    return filteredJobs.find((j) => j.id === selectedJobId) || pageJobs[0] || filteredJobs[0];
  }, [filteredJobs, pageJobs, selectedJobId]);

  const cvGate = easeOverview?.cv_gate || {
    locked_no_cv: cvs.length === 0,
    needs_cv_selection: cvs.length > 1 && !easeOverview?.settings?.selected_cv_id,
  };

  const handleQueueEaseApply = async (job, e) => {
    if (e) e.stopPropagation();
    showToast?.("error", "Auto Apply is currently locked — Working in Process, Coming Soon.");
  };

  const handleSelectJob = (job, openMobile = false) => {
    setSelectedJobId(job.id);
    if (openMobile && typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileDrawerOpen(true);
    }
  };

  const activeSourceMeta = groupedSourceSections.find((s) => s.key === sourceFilter);

  const renderPaginationButtons = () => {
    if (totalPages <= 1) return null;
    const nums = [];
    const maxButtons = 5;
    let start = Math.max(1, safePage - 2);
    let end = Math.min(totalPages, start + maxButtons - 1);
    if (end - start + 1 < maxButtons) {
      start = Math.max(1, end - maxButtons + 1);
    }
    for (let i = start; i <= end; i += 1) nums.push(i);

    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-600 transition cursor-pointer"
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
        </button>
        {nums.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setPage(n)}
            className={`w-8 h-8 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              n === safePage
                ? "bg-[#5B4CE6] text-white shadow-xs"
                : "border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
            }`}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-600 transition cursor-pointer"
          aria-label="Next page"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    );
  };

  const renderDetailPanel = (job, isModal = false) => {
    if (!job) {
      return (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-8 text-center space-y-2">
          <Briefcase size={28} className="mx-auto text-slate-300" />
          <p className="text-sm font-bold text-slate-700">Select a job to inspect details</p>
          <p className="text-xs text-slate-400">
            Click any opportunity on the left to view requirements, skills, and CV match breakdown.
          </p>
        </div>
      );
    }

    const elig = getJobApplyEligibility(job, cvs.length);
    const isBlocked = elig.channel === "blocked_portal";
    const score = Math.round(Number(job.match_score || 0));
    const descriptionText = stripHtml(job.description || "");
    const requirements = extractRequirements(job);
    const keySkills = extractKeySkills(job);
    const deadlineInfo = typeof getDeadlineInfo === "function" ? getDeadlineInfo(job) : null;
    const postedAge = getPostedAge(job, getPostedDateLabel);
    const externalUrl = (job.apply_url || job.url || "").trim();

    return (
      <div
        className={`bg-white ${
          isModal ? "rounded-t-3xl sm:rounded-3xl" : "rounded-2xl border border-slate-200/90 shadow-[0_2px_12px_rgba(15,23,42,0.05)]"
        } p-5 sm:p-6 space-y-5`}
      >
        {/* Detail Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            <CompanyLogoAvatar job={job} size="lg" />
            <div className="min-w-0 space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug break-words">
                {job.title}
              </h2>
              <p className="text-xs sm:text-sm font-semibold text-slate-600 flex items-center gap-1.5 flex-wrap">
                <span>{job.company || "Company"}</span>
                <CheckCircle2 size={14} className="text-[#5B4CE6] shrink-0" />
                <span className="text-slate-300">•</span>
                <span className="text-xs font-medium text-slate-400">{postedAge}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
              {score}% Match
            </span>
            {isModal && (
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Close job details"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {/* Meta Chips + Ease Apply Eligibility Badge */}
        <div className="flex flex-wrap items-center gap-1.5">
          {job.location && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
              <MapPin size={12} className="text-slate-400" /> {job.location}
            </span>
          )}
          {job.job_type && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
              <Briefcase size={12} className="text-slate-400" /> {job.job_type}
            </span>
          )}
          {job.work_mode && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
              <Building2 size={12} className="text-slate-400" /> {job.work_mode}
            </span>
          )}
          {job.stipend_status && job.stipend_status !== "Not specified" && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
              {job.stipend_status}
            </span>
          )}
          {deadlineInfo && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                deadlineInfo.expired
                  ? "bg-rose-50 text-rose-700 border-rose-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              <Clock size={11} /> {deadlineInfo.label}
            </span>
          )}
          <span
            title={elig.detail}
            className={`inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-lg border ${getEligibilityBadgeClasses(
              elig.code
            )}`}
          >
            {elig.badge}
          </span>
        </div>

        {/* Job Description */}
        <div className="space-y-1.5">
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <FileText size={15} className="text-[#5B4CE6]" /> Job Description
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line max-h-44 overflow-y-auto pr-1">
            {descriptionText || "Open the job posting link below to read the full job description from the employer."}
          </p>
        </div>

        {/* Requirements */}
        <div className="space-y-2">
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Star size={15} className="text-[#5B4CE6]" /> Requirements
          </h3>
          <ul className="space-y-2">
            {requirements.map((req, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-slate-600 leading-snug">
                <span className="w-4 h-4 rounded-full bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Check size={10} strokeWidth={3} />
                </span>
                <span>{req}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Key Skills (Interactive +N more / Show less toggle) */}
        <div className="space-y-2">
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Zap size={15} className="text-[#5B4CE6]" /> Key Skills
            {keySkills.length > 0 && (
              <span className="text-[11px] font-bold text-slate-400">({keySkills.length})</span>
            )}
          </h3>
          {keySkills.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No explicit skill keywords detected.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {(showAllSkills ? keySkills : keySkills.slice(0, 6)).map((sk) => (
                <span
                  key={sk}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-[#F5F3FF] text-[#4338CA] border border-[#E0E7FF]"
                >
                  {sk}
                </span>
              ))}
              {keySkills.length > 6 && (
                <button
                  type="button"
                  aria-expanded={showAllSkills}
                  onClick={() => setShowAllSkills((prev) => !prev)}
                  className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-[#4338CA] border border-slate-200 hover:border-indigo-200 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#5B4CE6]/30"
                >
                  {showAllSkills ? "Show less" : `+${keySkills.length - 6} more`}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Match vs. Missing Breakdown + Why This Job */}
        {(() => {
          const refCv =
            cvs.find((c) => job.best_cv_name && c.name === job.best_cv_name) ||
            cvs.find((c) => c.is_active) ||
            cvs[0] ||
            null;

          const cvSkillTokens = new Set();
          if (refCv) {
            String(refCv.extracted_skills || "")
              .split(",")
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean)
              .forEach((s) => cvSkillTokens.add(s));
            const spTools = refCv?.structured_profile?.tools || [];
            spTools.forEach((t) => {
              const clean = String(t || "").trim().toLowerCase();
              if (clean) cvSkillTokens.add(clean);
            });
            const spCats = refCv?.structured_profile?.skills_by_category || {};
            Object.values(spCats).forEach((arr) => {
              if (Array.isArray(arr)) {
                arr.forEach((item) => {
                  const clean = String(item || "").trim().toLowerCase();
                  if (clean) cvSkillTokens.add(clean);
                });
              }
            });
          }

          const explicitMissing = String(job.missing_skills || "")
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter((s) => s && s.toLowerCase() !== "none" && s.toLowerCase() !== "n/a");
          const explicitMissingLower = new Set(explicitMissing.map((s) => s.toLowerCase()));

          const matchedSkills = [];
          const missingSkills = [...explicitMissing];

          const hasCvSkill = (sk) => {
            const low = sk.toLowerCase();
            if (cvSkillTokens.has(low)) return true;
            for (const tok of cvSkillTokens) {
              if (tok.length >= 3 && (tok.includes(low) || low.includes(tok))) return true;
            }
            return false;
          };

          keySkills.forEach((sk) => {
            const low = sk.toLowerCase();
            if (explicitMissingLower.has(low)) return;
            if (refCv && cvSkillTokens.size > 0) {
              if (hasCvSkill(sk)) {
                matchedSkills.push(sk);
              } else if (!missingSkills.some((m) => m.toLowerCase() === low)) {
                missingSkills.push(sk);
              }
            } else {
              matchedSkills.push(sk);
            }
          });

          const totalCount = matchedSkills.length + missingSkills.length;
          const rawPct =
            score > 0
              ? score
              : totalCount > 0
              ? Math.round((matchedSkills.length / totalCount) * 100)
              : 0;
          const matchedPct = Math.max(0, Math.min(100, rawPct));
          const missingPct = Math.max(0, Math.min(100, 100 - matchedPct));

          return (
            <div className="rounded-2xl bg-[#F5F3FF]/85 border border-[#E0E7FF] p-4 space-y-3.5">
              {/* Header + Matched vs Missing Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shrink-0">
                    <Lightbulb size={15} />
                  </div>
                  <div>
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                      Why this job? &amp; Match Gap
                    </p>
                    {refCv && (
                      <p className="text-[10.5px] font-semibold text-slate-500">
                        Compared against CV: <strong className="text-slate-700">{refCv.name}</strong>
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold tabular-nums">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {matchedPct}% Matched
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200">
                    {missingPct}% Missing
                  </span>
                </div>
              </div>

              {/* Dual-Tone Matched vs Missing Progress Bar */}
              <div className="h-2 w-full rounded-full bg-amber-200/80 overflow-hidden flex">
                <div
                  className="h-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${matchedPct}%` }}
                />
              </div>

              {/* CV Match Explanation */}
              <p className="text-xs text-slate-600 leading-relaxed">
                {job.match_reason ||
                  `Your CV aligns with ${matchedPct}% of this role's requirements${
                    job.best_cv_name ? ` (${job.best_cv_name})` : ""
                  }.`}
              </p>

              {/* Two Concise Lists: Matched vs Missing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
                {/* Matched Skills / Requirements */}
                <div className="rounded-xl bg-white/90 border border-emerald-200/80 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-emerald-800 flex items-center gap-1">
                    <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                    Matched Skills / Requirements
                  </p>
                  {matchedSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {matchedSkills.slice(0, 8).map((sk) => (
                        <span
                          key={sk}
                          className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/70"
                        >
                          {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 leading-snug">
                      {refCv
                        ? `Aligned on ${job.job_type || "role"} / ${job.work_mode || "location"} profile criteria.`
                        : "Upload a CV to see exact matched skills against this job."}
                    </p>
                  )}
                </div>

                {/* Missing / Gaps to Improve */}
                <div className="rounded-xl bg-white/90 border border-amber-200/90 p-3 space-y-2">
                  <p className="text-[11px] font-extrabold text-amber-900 flex items-center gap-1">
                    <Sparkles size={13} className="text-amber-600 shrink-0" />
                    Missing / Gaps to Improve
                  </p>
                  {missingSkills.length > 0 ? (
                    <>
                      <div className="flex flex-wrap gap-1">
                        {missingSkills.slice(0, 8).map((ms) => (
                          <span
                            key={ms}
                            className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200"
                          >
                            {ms}
                          </span>
                        ))}
                      </div>
                      <p className="text-[10.5px] text-amber-800/90 leading-snug">
                        Working on these will make you a stronger fit for this role.
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] font-semibold text-emerald-700 leading-snug">
                      No missing skills detected — your CV covers the key keywords for this role.
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Primary Action Controls (Auto Apply Currently Locked — Working in Process, Coming Soon) */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold cursor-not-allowed"
          >
            <Lock size={14} /> Auto Apply Locked — Working in Process, Coming Soon
          </button>
          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-sm font-extrabold shadow-sm transition"
            >
              <ExternalLink size={16} /> Apply Now (Manual Link)
            </a>
          )}

          {/* Secondary Utility Actions: AI Cover Letter, Save, Applied */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onOpenAICoverLetter?.(job)}
              className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 border border-purple-200 text-purple-800 text-xs font-bold transition cursor-pointer"
            >
              <Sparkles size={13} /> Cover Letter
            </button>
            <button
              type="button"
              onClick={() => onStatusChange?.(job.id, "saved")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                job.status === "saved"
                  ? "bg-amber-100 border-amber-300 text-amber-900"
                  : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              <Bookmark size={13} /> {job.status === "saved" ? "Saved" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => onStatusChange?.(job.id, "applied")}
              className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                job.status === "applied"
                  ? "bg-emerald-100 border-emerald-300 text-emerald-900"
                  : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              <CheckCircle size={13} /> {job.status === "applied" ? "Applied" : "Mark Applied"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
      {/* ================= HEADER BAR ================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Briefcase size={22} />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Job Opportunities
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Discover and apply to the best jobs, matched with your skills.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab?.("email")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
          >
            <Bell size={15} /> Set Job Alerts
          </button>
          {jobs.length > 0 && (
            <button
              type="button"
              onClick={onClearJobs}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-600 text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              <Trash2 size={14} /> Clear List
            </button>
          )}
        </div>
      </div>

      {/* Non-admin scan cache info banner if present */}
      {!isAdminUser && lastScanCacheNote && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-indigo-50/80 border border-indigo-200/80 text-xs text-indigo-900">
          <span className="font-medium">{lastScanCacheNote}</span>
          <button
            type="button"
            disabled={agentRunning || Date.now() < refreshNowCooldownUntil}
            onClick={() => onRunAgent?.(false, true)}
            className="inline-flex items-center gap-1 font-extrabold text-[#5B4CE6] hover:underline disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw size={12} className={agentRunning ? "animate-spin" : ""} /> Refresh Now
          </button>
        </div>
      )}

      {/* ================= SEARCH & QUICK FILTER STRIP ================= */}
      <div className="space-y-3">
        {/* Search Bar */}
        <div className="relative">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search for jobs (e.g. Python, SQA, React, Karachi, company...)"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-50/90 focus:bg-white border border-slate-200 focus:border-[#5B4CE6] focus:ring-2 focus:ring-[#5B4CE6]/20 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {/* Filter Pills + Dropdowns + Sort Selector */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 xl:pb-0 sm:flex-wrap -mx-1 px-1">
            {/* Source Filter Dropdown styled like "All Jobs v" pill */}
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border outline-none cursor-pointer transition ${
                sourceFilter === "all"
                  ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                  : "bg-indigo-50 text-[#4338CA] border-indigo-300"
              }`}
            >
              <option value="all" className="bg-white text-slate-900">
                All Jobs ({jobs.length})
              </option>
              {groupedSourceSections.map((sec) => (
                <option key={sec.key} value={sec.key} className="bg-white text-slate-900">
                  {sec.badgeText} ({sec.totalCount})
                  {!sec.isEnabled
                    ? sec.key === "global_remote"
                      ? " — Unavailable"
                      : " — Disabled"
                    : ""}
                </option>
              ))}
            </select>

            {/* Quick Role/Work-Mode Toggle Chips matching reference */}
            <button
              type="button"
              onClick={() =>
                setJobTypeFilter(jobTypeFilter === "Internship" ? "" : "Internship")
              }
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                jobTypeFilter === "Internship"
                  ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              Internship
            </button>

            <button
              type="button"
              onClick={() =>
                setJobTypeFilter(jobTypeFilter === "Full-time" ? "" : "Full-time")
              }
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                jobTypeFilter === "Full-time"
                  ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              Full-time
            </button>

            <button
              type="button"
              onClick={() => setWorkMode(workMode === "Remote" ? "" : "Remote")}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                workMode === "Remote"
                  ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
              }`}
            >
              Remote
            </button>

            {/* City / Location Selector */}
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
            >
              <option value="">All Cities</option>
              {cityOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {/* Category / Track Selector */}
            {categoryOptions.length > 0 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
              >
                <option value="">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            {/* Match Score Selector */}
            <select
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
            >
              <option value={0}>Match: Any</option>
              <option value={35}>35%+ Match</option>
              <option value={50}>50%+ Strong</option>
              <option value={70}>70%+ Top</option>
            </select>

            {/* Stipend / Status Selectors */}
            <select
              value={stipendFilter}
              onChange={(e) => setStipendFilter(e.target.value)}
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
            >
              <option value="">Stipend: Any</option>
              <option value="Paid">Paid</option>
              <option value="Unpaid">Unpaid</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
            >
              <option value="">Status: Any</option>
              <option value="new">New</option>
              <option value="saved">Saved</option>
              <option value="applied">Applied</option>
            </select>
          </div>

          {/* Sort Selector */}
          <div className="flex items-center justify-end shrink-0">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 outline-none cursor-pointer"
            >
              <option value="relevant">Sort: Most Relevant</option>
              <option value="highest">Sort: Highest Match</option>
              <option value="newest">Sort: Newest</option>
            </select>
          </div>
        </div>

        {/* Disabled source hint if user selected a disabled source */}
        {activeSourceMeta && !activeSourceMeta.isEnabled && (
          <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              {activeSourceMeta.badgeText} is{" "}
              {activeSourceMeta.key === "global_remote"
                ? "Currently Unavailable"
                : "Currently Disabled"}
              .
            </span>
            {activeSourceMeta.key !== "global_remote" && (
              <button
                type="button"
                onClick={() => onNavigateTab?.("ai")}
                className="underline font-extrabold text-[#5B4CE6] cursor-pointer"
              >
                Enable from AI &amp; Sources
              </button>
            )}
          </div>
        )}
      </div>

      {/* ================= SPLIT-VIEW JOB BOARD ================= */}
      {loading ? (
        <div className="bg-white p-12 rounded-2xl border border-slate-200 text-center text-sm font-bold text-slate-500">
          Loading job opportunities...
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-2">
          <Briefcase size={30} className="mx-auto text-slate-300" />
          <p className="text-base font-extrabold text-slate-800">No matching jobs found</p>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            Try clearing a filter pill or click <strong>Scan Jobs</strong> to discover fresh openings.
          </p>
          {(searchQuery || sourceFilter !== "all" || cityFilter || categoryFilter || stipendFilter || jobTypeFilter || workMode || statusFilter || minScore > 0) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSourceFilter("all");
                setCityFilter("");
                setCategoryFilter("");
                setStipendFilter("");
                setJobTypeFilter("");
                setWorkMode("");
                setStatusFilter("");
                setMinScore(0);
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT COLUMN: JOB CARDS LIST + PAGINATION */}
          <div className="lg:col-span-7 space-y-2.5 min-w-0">
            {pageJobs.map((job) => {
              const isSelected = selectedJob?.id === job.id;
              const score = Math.round(Number(job.match_score || 0));
              const postedAge = getPostedAge(job, getPostedDateLabel);
              const elig = getJobApplyEligibility(job, cvs.length);
              const isBlocked = elig.channel === "blocked_portal";
              const externalUrl = (job.apply_url || job.url || "").trim();

              return (
                <div
                  key={job.id}
                  onClick={() => handleSelectJob(job, true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSelectJob(job, true);
                    }
                  }}
                  className={`rounded-2xl border p-4 transition cursor-pointer ${
                    isSelected
                      ? "bg-[#F5F3FF]/80 border-[#5B4CE6] ring-1 ring-[#5B4CE6]/25 shadow-xs"
                      : "bg-white border-slate-200/90 hover:border-indigo-300 hover:shadow-xs"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Left: Company Logo/Initials + Title/Meta */}
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <CompanyLogoAvatar job={job} size="md" />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-snug break-words">
                            {job.title}
                          </h3>
                          {score >= 75 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-100 text-[#4338CA]">
                              Top Match ✨
                            </span>
                          )}
                          {job.status === "applied" && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Applied
                            </span>
                          )}
                          {job.status === "saved" && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              Saved
                            </span>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm font-semibold text-slate-600 truncate">
                          {job.company || "Company"}
                        </p>

                        <p className="text-[11px] sm:text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin size={11} className="text-slate-400" />
                            {job.location || "Remote"}
                          </span>
                          <span>•</span>
                          <span>{job.job_type || "Full-time"}</span>
                          <span>•</span>
                          <span>{job.work_mode || "On-site"}</span>
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span
                            title={elig.detail}
                            className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border ${getEligibilityBadgeClasses(
                              elig.code
                            )}`}
                          >
                            {elig.badge}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {getSourceShortLabel(job.source)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Match Score + Posted Age + Apply / Queue Action */}
                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                      <div className="flex sm:flex-col items-center sm:items-end gap-1.5 sm:gap-0.5">
                        <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                          {score}% Match
                        </span>
                        <span className="text-[11px] font-medium text-slate-400">{postedAge}</span>
                      </div>

                      {isBlocked ? (
                        externalUrl ? (
                          <a
                            href={externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition shrink-0"
                            title="Indeed/LinkedIn auto-apply is Coming Soon — opens manual apply link"
                          >
                            Manual Link <ExternalLink size={12} />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 text-slate-400 text-xs font-bold">
                            <Lock size={12} /> Blocked
                          </span>
                        )
                      ) : cvs.length > 0 && !cvGate.locked_no_cv && elig.can_auto_queue ? (
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          title="Auto Apply is locked — Working in Process, Coming Soon"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold cursor-not-allowed shrink-0"
                        >
                          <Lock size={12} /> Coming Soon
                        </button>
                      ) : externalUrl ? (
                        <a
                          href={externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold shadow-xs transition shrink-0"
                        >
                          Apply Now
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Pagination Bar */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3 px-1">
              {renderPaginationButtons()}
              <p className="text-xs font-semibold text-slate-500 tabular-nums">
                Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, totalJobs)} of {totalJobs}{" "}
                {totalJobs === 1 ? "job" : "jobs"}
              </p>
            </div>
          </div>

          {/* RIGHT COLUMN: STICKY SELECTED JOB DETAIL PANEL (Desktop lg+) */}
          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-4 min-w-0">
            {renderDetailPanel(selectedJob, false)}
          </div>
        </div>
      )}

      {/* MOBILE / TABLET SLIDE-OVER DETAIL DRAWER (< lg) */}
      {mobileDrawerOpen && selectedJob && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {renderDetailPanel(selectedJob, true)}
          </div>
        </div>
      )}
    </div>
  );
}
