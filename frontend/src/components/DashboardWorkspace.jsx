import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bookmark,
  Bot,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Lightbulb,
  Lock,
  MapPin,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  Target,
  Upload,
  Zap,
} from "lucide-react";
import { fetchEaseApply, queueEaseApplyJobs, uploadCV } from "../api";
import {
  getEligibilityBadgeClasses,
  getJobApplyEligibility,
} from "../utils/easeApplyBadge";
import CompanyLogoAvatar from "./CompanyLogoAvatar";

function formatRelativeTime(iso) {
  if (!iso) return "Recently";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Recently";
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  const hrs = Math.floor(diffMins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return `${Math.floor(days / 30)} mo ago`;
}

function MiniScoreRing({ score = 0 }) {
  const safe = Math.max(0, Math.min(100, Math.round(Number(score || 0))));
  const size = 84;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const off = c - (safe / 100) * c;
  return (
    <div className="relative w-[84px] h-[84px] flex items-center justify-center shrink-0">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF2FF" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#5B4CE6"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={off}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute text-xl font-black text-slate-900 tabular-nums">{safe}%</span>
    </div>
  );
}

const KNOWN_SKILLS = [
  "Python", "JavaScript", "TypeScript", "Java", "C++", "SQL", "React", "Next.js",
  "Node.js", "FastAPI", "Django", "Flask", "PostgreSQL", "MySQL", "MongoDB",
  "Docker", "AWS", "Git", "REST API", "Playwright", "Selenium", "Postman",
  "SQA", "Machine Learning", "Data Science", "Power BI", "Figma", "Tailwind",
  "Flutter", "React Native", "Linux", "Agile", "System Design", "DSA",
];

function computeJobMatchSnapshot(job, activeCv) {
  if (!job) return { matched: [], missing: [] };
  const cvTokens = new Set();
  if (activeCv) {
    String(activeCv.extracted_skills || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .forEach((s) => cvTokens.add(s));
    const spTools = activeCv?.structured_profile?.tools || [];
    spTools.forEach((t) => {
      const c = String(t || "").trim().toLowerCase();
      if (c) cvTokens.add(c);
    });
  }

  const hay = `${job.title || ""} ${job.description || ""} ${job.match_reason || ""}`.toLowerCase();
  const jobSkills = KNOWN_SKILLS.filter((sk) => {
    const esc = sk.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, "i").test(hay);
  });

  const explicitMissing = String(job.missing_skills || "")
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== "none" && s.toLowerCase() !== "n/a");
  const missingLow = new Set(explicitMissing.map((s) => s.toLowerCase()));

  const matched = [];
  const missing = [...explicitMissing];

  const hasSkill = (sk) => {
    const l = sk.toLowerCase();
    if (cvTokens.has(l)) return true;
    for (const t of cvTokens) {
      if (t.length >= 3 && (t.includes(l) || l.includes(t))) return true;
    }
    return false;
  };

  jobSkills.forEach((sk) => {
    const l = sk.toLowerCase();
    if (missingLow.has(l)) return;
    if (activeCv && cvTokens.size > 0) {
      if (hasSkill(sk)) matched.push(sk);
      else if (!missing.some((m) => m.toLowerCase() === l)) missing.push(sk);
    } else {
      matched.push(sk);
    }
  });

  return { matched, missing };
}

export default function DashboardWorkspace({
  user,
  stats = {},
  jobs = [],
  cvs = [],
  logs = [],
  isTimerLoaded = false,
  isAutoTimerEnabled = false,
  secondsLeft = 0,
  formatCountdown,
  agentRunning = false,
  onRunAgent,
  onNavigateTab,
  onReloadAll,
  onSelectJobModal,
  showToast,
}) {
  const [easeOverview, setEaseOverview] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [quickUploading, setQuickUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [queueingJobId, setQueueingJobId] = useState(null);
  const fileInputRef = useRef(null);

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
  }, [cvs.length, jobs.length]);

  const activeCv = useMemo(
    () => cvs.find((c) => c.is_active) || cvs[0] || null,
    [cvs]
  );

  const recommendedJobs = useMemo(() => (jobs || []).slice(0, 4), [jobs]);

  useEffect(() => {
    if (!recommendedJobs.length) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !recommendedJobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(recommendedJobs[0].id);
    }
  }, [recommendedJobs, selectedJobId]);

  const selectedJob = useMemo(() => {
    if (!recommendedJobs.length) return null;
    return recommendedJobs.find((j) => j.id === selectedJobId) || recommendedJobs[0];
  }, [recommendedJobs, selectedJobId]);

  // Real KPI calculations with safe zero fallbacks
  const totalJobsCount = Number(stats?.total_jobs ?? jobs.length ?? 0);
  const eaCounts = easeOverview?.counts || {};
  const eaSent = Number(eaCounts.sent || 0);
  const eaPending = Number(eaCounts.pending_approval || 0);
  const eaFailed = Number(eaCounts.failed || 0) + Number(eaCounts.expired || 0);
  const appliedCount = Math.max(Number(stats?.applied_jobs || 0), eaSent);
  const appliedOrQueued = appliedCount + eaPending;

  const avgMatchScore = useMemo(() => {
    if (!jobs.length) return 0;
    const sum = jobs.reduce((acc, j) => acc + Number(j?.match_score || 0), 0);
    return Math.round(sum / jobs.length);
  }, [jobs]);

  const strongMatchesCount = useMemo(
    () => jobs.filter((j) => Number(j?.match_score || 0) >= 75).length,
    [jobs]
  );

  const savedCount = Number(
    stats?.saved_jobs ?? jobs.filter((j) => j.status === "saved").length ?? 0
  );

  const successRate = useMemo(() => {
    const denom = eaSent + eaFailed;
    if (denom > 0) return Math.round((eaSent / denom) * 100);
    if (jobs.length > 0) return Math.round((strongMatchesCount / jobs.length) * 100);
    return 0;
  }, [eaSent, eaFailed, jobs.length, strongMatchesCount]);

  // Build 7-day trend points from real jobs + logs + ease apply timestamps
  const analyticsSeries = useMemo(() => {
    const today = new Date();
    const days = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(today);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
      days.push({ key, label, count: 0 });
    }
    const map = Object.fromEntries(days.map((d) => [d.key, d]));

    const bump = (iso) => {
      if (!iso) return;
      const k = String(iso).slice(0, 10);
      if (map[k]) map[k].count += 1;
    };

    (jobs || []).forEach((j) => bump(j.created_at || j.posted_at));
    (logs || []).forEach((l) => bump(l.created_at));
    (easeOverview?.applications || []).forEach((a) => bump(a.sent_at || a.created_at));

    const totalActivity = days.reduce((s, d) => s + d.count, 0);
    const maxVal = Math.max(4, ...days.map((d) => d.count));
    return { days, totalActivity, maxVal };
  }, [jobs, logs, easeOverview]);

  // Combined recent activity timeline from Ease Apply audit history + Agent Logs
  const recentActivity = useMemo(() => {
    const items = [];
    (easeOverview?.applications || []).slice(0, 4).forEach((app) => {
      items.push({
        id: `ea-${app.id}`,
        icon: app.status === "sent" ? "check" : app.status === "pending_approval" ? "send" : "warn",
        text:
          app.status === "sent"
            ? `Applied to "${app.title}" at ${app.company}`
            : app.status === "pending_approval"
            ? `Queued "${app.title}" for approval`
            : `Ease Apply ${app.status.replace("_", " ")}: ${app.title}`,
        time: formatRelativeTime(app.sent_at || app.created_at),
        ts: Date.parse(app.sent_at || app.created_at || "") || 0,
      });
    });

    (logs || []).slice(0, 6).forEach((lg, i) => {
      const msg = String(lg?.message || "").trim();
      if (!msg) return;
      const low = msg.toLowerCase();
      items.push({
        id: `log-${lg.id || i}`,
        icon: low.includes("cv") ? "cv" : low.includes("match") || low.includes("saved") ? "star" : "job",
        text: msg.length > 74 ? `${msg.slice(0, 72)}…` : msg,
        time: formatRelativeTime(lg.created_at),
        ts: Date.parse(lg.created_at || "") || 0,
      });
    });

    if (items.length === 0 && activeCv) {
      items.push({
        id: `cv-init-${activeCv.id}`,
        icon: "cv",
        text: `CV "${activeCv.name}" active (${activeCv?.structured_profile?.ats_score || 0}% ATS readiness)`,
        time: formatRelativeTime(activeCv.created_at),
        ts: Date.parse(activeCv.created_at || "") || 0,
      });
    }

    return items.sort((a, b) => b.ts - a.ts).slice(0, 5);
  }, [easeOverview, logs, activeCv]);

  // Skills & Skill Insights from active CV
  const cvSkills = useMemo(() => {
    if (!activeCv) return [];
    return String(activeCv.extracted_skills || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }, [activeCv]);

  const skillBars = useMemo(() => {
    const cov = activeCv?.structured_profile?.skill_coverage;
    if (Array.isArray(cov) && cov.length > 0) {
      return cov.slice(0, 6).map((it) => ({
        name: it.name,
        score: Math.max(10, Math.min(100, Math.round(Number(it.score || 75)))),
      }));
    }
    return cvSkills.slice(0, 6).map((sk, idx) => ({
      name: sk,
      score: Math.max(66, 95 - idx * 4),
    }));
  }, [activeCv, cvSkills]);

  const cvScore = Number(activeCv?.structured_profile?.ats_score || avgMatchScore || 0);
  const topSkillTip =
    activeCv?.structured_profile?.gaps_missing_keywords?.[0] ||
    (activeCv
      ? `Add quantified project metrics in ${activeCv.target_role || "your target role"} to boost your match rate!`
      : "Upload your PDF, DOCX, or TXT CV to unlock personalized skill insights.");

  const cvGate = easeOverview?.cv_gate || {
    locked_no_cv: cvs.length === 0,
    needs_cv_selection: cvs.length > 1 && !easeOverview?.settings?.selected_cv_id,
  };

  // Quick CV Upload directly from Dashboard Resume Analyzer card
  const handleQuickUploadFile = async (file) => {
    if (!file) return;
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx", "txt"].includes(ext)) {
      showToast?.("error", "Only PDF, DOCX, and TXT files are supported.");
      return;
    }
    setQuickUploading(true);
    try {
      const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "My Resume";
      const fd = new FormData();
      fd.append("name", baseName.slice(0, 80));
      fd.append("target_role", activeCv?.target_role || "Software Engineering / IT");
      fd.append("file", file);
      await uploadCV(fd);
      await onReloadAll?.();
      showToast?.("success", `Uploaded "${file.name}" & extracted skills!`);
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Failed to upload CV.");
    } finally {
      setQuickUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleQuickQueue = async (job, e) => {
    if (e) e.stopPropagation();
    showToast?.("error", "Auto Apply is currently locked — Working in Process, Coming Soon.");
  };

  const selectedMatchSnap = useMemo(
    () => computeJobMatchSnapshot(selectedJob, activeCv),
    [selectedJob, activeCv]
  );

  // SVG sparkline coordinates (viewBox 260 x 110)
  const sparkCoords = useMemo(() => {
    const pts = analyticsSeries.days;
    const maxV = analyticsSeries.maxVal;
    const w = 250;
    const h = 84;
    const padX = 8;
    const padY = 12;
    const step = pts.length > 1 ? (w - padX * 2) / (pts.length - 1) : 0;
    return pts.map((d, i) => {
      const x = padX + i * step;
      const ratio = maxV > 0 ? d.count / maxV : 0;
      const y = h - padY - ratio * (h - padY * 2);
      return { ...d, x, y };
    });
  }, [analyticsSeries]);

  const sparkLinePath = sparkCoords
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const sparkAreaPath =
    sparkCoords.length > 0
      ? `${sparkLinePath} L ${sparkCoords[sparkCoords.length - 1].x.toFixed(1)} 90 L ${sparkCoords[0].x.toFixed(1)} 90 Z`
      : "";

  const displayName = (user?.full_name || "there").trim();

  return (
    <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
      {/* ================= ROW 1: WELCOME BANNER + SMART JOB MATCHING CTA ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
        <div className="xl:col-span-6 space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isTimerLoaded && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {isAutoTimerEnabled && typeof formatCountdown === "function"
                  ? `Auto-Scan Active • ${formatCountdown(secondsLeft)}`
                  : "Auto-Scan Off • Ready"}
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2 flex-wrap">
            <span aria-hidden="true">👋</span>
            <span>Welcome back, {displayName}!</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Let&apos;s find your next great opportunity with AI-powered matching.
          </p>
        </div>

        <div className="xl:col-span-6">
          <div className="rounded-2xl bg-gradient-to-r from-[#EEF2FF] via-[#F5F3FF] to-[#EEF2FF] border border-[#DDD6FE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shrink-0 shadow-xs">
                <Bot size={22} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-900">Smart Job Matching</p>
                <p className="text-xs text-slate-600 leading-snug">
                  Upload your CV and get personalized job recommendations.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateTab?.("cvs")}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
              >
                Upload CV <ArrowRight size={14} />
              </button>
              <button
                type="button"
                onClick={() => onRunAgent?.(false)}
                disabled={agentRunning}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
                title="Run an instant job scan now"
              >
                <Play size={13} className={agentRunning ? "animate-spin" : ""} />
                {agentRunning ? "Scanning" : "Scan"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ================= ROW 2: KPI ROW + MIDDLE CARDS (LEFT 9 COLS) + ANALYTICS OVERVIEW (RIGHT 3 COLS) ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT 9 COLUMNS */}
        <div className="xl:col-span-9 flex flex-col gap-4 min-w-0">
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <button
              type="button"
              onClick={() => onNavigateTab?.("jobs")}
              className="text-left bg-white rounded-2xl border border-slate-200/90 hover:border-indigo-300 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3 transition cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                <Briefcase size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-500 truncate">Total Jobs</p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                    {totalJobsCount}
                  </span>
                  <span className="text-[10.5px] font-extrabold text-emerald-600 truncate">
                    {strongMatchesCount} top
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab?.("ease-apply")}
              className="text-left bg-white rounded-2xl border border-slate-200/90 hover:border-emerald-300 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3 transition cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-500 truncate">Applied / Queued</p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                    {appliedOrQueued}
                  </span>
                  <span className="text-[10.5px] font-extrabold text-emerald-600 truncate">
                    {eaPending} pending
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab?.("cvs")}
              className="text-left bg-white rounded-2xl border border-slate-200/90 hover:border-indigo-300 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3 transition cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-violet-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                <Star size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-500 truncate">Match Score Avg</p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                    {avgMatchScore}%
                  </span>
                  <span className="text-[10.5px] font-extrabold text-indigo-600 truncate">
                    {cvs.length} CV{cvs.length === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab?.("jobs")}
              className="text-left bg-white rounded-2xl border border-slate-200/90 hover:border-indigo-300 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3 transition cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <Bookmark size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-500 truncate">Saved / Active</p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                    {savedCount}
                  </span>
                  <span className="text-[10.5px] font-extrabold text-sky-600 truncate">
                    {eaSent} sent
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Middle 2-Column Split: Resume Analyzer (5 cols) + Recommended Jobs (7 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch flex-1">
            {/* Resume Analyzer Card */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Sparkles size={16} className="text-[#5B4CE6]" /> Resume Analyzer
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("cvs")}
                  className="text-[11px] font-bold text-[#5B4CE6] hover:underline cursor-pointer"
                >
                  Open Studio →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch flex-1">
                {/* Left Dropzone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handleQuickUploadFile(f);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-4 flex flex-col items-center justify-center text-center gap-2 transition ${
                    dragActive
                      ? "border-[#5B4CE6] bg-indigo-50/70"
                      : "border-indigo-200/90 bg-[#F8FAFF]"
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt"
                    disabled={quickUploading}
                    onChange={(e) => handleQuickUploadFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <div className="w-10 h-10 rounded-full bg-indigo-50 text-[#5B4CE6] flex items-center justify-center">
                    {quickUploading ? (
                      <RefreshCw size={18} className="animate-spin" />
                    ) : (
                      <Upload size={18} />
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-slate-900">Upload Your CV</p>
                    <p className="text-[10.5px] text-slate-500 mt-0.5">PDF, DOCX, TXT (Max 5MB)</p>
                  </div>
                  <button
                    type="button"
                    disabled={quickUploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-2 px-3 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer"
                  >
                    {quickUploading ? "Uploading..." : "Choose File"}
                  </button>
                </div>

                {/* Right Skills + Circular Score */}
                <div className="flex flex-col justify-between gap-3 min-w-0">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-extrabold text-slate-700">Your Skills</p>
                    {cvSkills.length === 0 ? (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2 font-semibold">
                        Upload a CV to unlock AI matching &amp; Ease Apply.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {cvSkills.slice(0, 6).map((sk) => (
                          <span
                            key={sk}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#4338CA] border border-[#E0E7FF]"
                          >
                            {sk}
                          </span>
                        ))}
                        {cvSkills.length > 6 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 text-slate-400">
                            +{cvSkills.length - 6}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-100">
                    <p className="text-[11px] font-extrabold text-slate-700">Overall Match Score</p>
                    <div className="flex items-center gap-2.5">
                      <MiniScoreRing score={activeCv ? cvScore : 0} />
                      <div className="min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-0.5 rounded-full border ${
                            !activeCv
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : cvScore >= 80
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-indigo-50 text-[#5B4CE6] border-indigo-200"
                          }`}
                        >
                          <CheckCircle2 size={11} />
                          {!activeCv
                            ? "CV Needed"
                            : cvScore >= 80
                            ? "Excellent Match"
                            : "Good Profile"}
                        </span>
                        <p className="text-[10px] text-slate-400 truncate mt-1">
                          {activeCv ? activeCv.name : "0 CVs uploaded"}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Recommended Jobs Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Briefcase size={16} className="text-[#5B4CE6]" /> Recommended Jobs
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigateTab?.("jobs")}
                  className="text-xs font-bold text-[#5B4CE6] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  View All <ArrowRight size={13} />
                </button>
              </div>

              {recommendedJobs.length === 0 ? (
                <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 flex flex-col items-center justify-center text-center gap-2">
                  <p className="text-sm font-bold text-slate-700">No job matches yet</p>
                  <p className="text-xs text-slate-500 max-w-xs">
                    Upload your CV and click Scan to populate personalized job matches.
                  </p>
                  <button
                    type="button"
                    onClick={() => onRunAgent?.(false)}
                    disabled={agentRunning}
                    className="mt-1 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {agentRunning ? "Scanning..." : "Run First Scan"}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recommendedJobs.map((job) => {
                    const isPicked = selectedJob?.id === job.id;
                    const elig = getJobApplyEligibility(job, cvs.length);
                    const isBlocked = elig.channel === "blocked_portal";
                    const score = Math.round(Number(job.match_score || 0));
                    const externalUrl = (job.apply_url || job.url || "").trim();

                    return (
                      <div
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedJobId(job.id);
                          }
                        }}
                        className={`py-2.5 px-2 -mx-2 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition cursor-pointer ${
                          isPicked ? "bg-[#F5F3FF]/80" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <CompanyLogoAvatar job={job} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                              {job.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              <span className="font-semibold text-slate-700">{job.company || "Company"}</span>
                              {" • "}
                              {job.location || "Remote"} • {job.job_type || "Full-time"}
                            </p>
                            <span
                              title={elig.detail}
                              className={`mt-1 inline-flex items-center text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${getEligibilityBadgeClasses(
                                elig.code
                              )}`}
                            >
                              {elig.badge}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-13 sm:pl-0">
                          <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                            {score}% Match
                          </span>
                          {isBlocked ? (
                            externalUrl ? (
                              <a
                                href={externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                                title="Manual apply link (Indeed/LinkedIn auto-apply is Coming Soon)"
                              >
                                Manual <ExternalLink size={11} />
                              </a>
                            ) : (
                              <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-[11px] font-bold">
                                Blocked
                              </span>
                            )
                          ) : externalUrl ? (
                            <a
                              href={externalUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="px-3.5 py-1.5 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-bold transition"
                            >
                              Apply
                            </a>
                          ) : (
                            <span className="px-2.5 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-bold">
                              Auto Apply Soon
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT 3 COLUMNS: ANALYTICS OVERVIEW TREND CARD */}
        <div className="xl:col-span-3 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <BarChart3 size={16} className="text-[#5B4CE6]" /> Analytics Overview
            </h2>
            <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
              Last 7 Days
            </span>
          </div>

          {/* Trend Sparkline Card */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-400">Job &amp; Scan Activity</span>
              <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full bg-[#5B4CE6] text-white tabular-nums">
                • {analyticsSeries.totalActivity} Activity
              </span>
            </div>

            <div className="rounded-xl bg-[#FAF9FF] border border-indigo-100/80 p-2.5">
              <svg viewBox="0 0 250 96" className="w-full h-28 overflow-visible">
                <defs>
                  <linearGradient id="jhDashArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5B4CE6" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#5B4CE6" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Horizontal faint grid lines */}
                <line x1="8" y1="18" x2="242" y2="18" stroke="#E2E8F0" strokeDasharray="3 3" strokeWidth="1" />
                <line x1="8" y1="52" x2="242" y2="52" stroke="#E2E8F0" strokeDasharray="3 3" strokeWidth="1" />
                <line x1="8" y1="86" x2="242" y2="86" stroke="#E2E8F0" strokeWidth="1" />
                {sparkAreaPath && <path d={sparkAreaPath} fill="url(#jhDashArea)" />}
                {sparkLinePath && (
                  <path
                    d={sparkLinePath}
                    fill="none"
                    stroke="#5B4CE6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {sparkCoords.map((pt, i) => (
                  <circle
                    key={pt.key}
                    cx={pt.x}
                    cy={pt.y}
                    r={i === sparkCoords.length - 1 ? 4 : 2.5}
                    fill={i === sparkCoords.length - 1 ? "#5B4CE6" : "#FFFFFF"}
                    stroke="#5B4CE6"
                    strokeWidth="2"
                  />
                ))}
              </svg>
              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 px-1 pt-1">
                <span>{analyticsSeries.days[0]?.label}</span>
                <span>{analyticsSeries.days[3]?.label}</span>
                <span>{analyticsSeries.days[6]?.label}</span>
              </div>
            </div>
          </div>

          {/* Bottom 2 Mini Stat Tiles (Auto Applied + Success Rate) */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#F5F3FF]/80 border border-[#E0E7FF] p-3 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-600">
                <Send size={12} className="text-[#5B4CE6]" /> Auto Applied
              </div>
              <p className="text-xl font-black text-slate-900 tabular-nums">{eaSent}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/75 border border-emerald-200/80 p-3 text-center space-y-1">
              <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-600">
                <CheckCircle2 size={12} className="text-emerald-600" /> Success Rate
              </div>
              <p className="text-xl font-black text-slate-900 tabular-nums">{successRate}%</p>
            </div>
          </div>
        </div>
      </div>

      {/* ================= ROW 3: RECENT ACTIVITY + JOB MATCH DETAILS + SKILL INSIGHTS ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. Recent Activity Timeline */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Clock size={16} className="text-[#5B4CE6]" /> Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab?.("logs")}
              className="text-xs font-bold text-[#5B4CE6] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              View All <ArrowRight size={12} />
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 italic py-6">
              No scan or Ease Apply activity logged yet.
            </div>
          ) : (
            <div className="space-y-3">
              {recentActivity.map((item) => (
                <div key={item.id} className="flex items-start gap-3">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      item.icon === "check"
                        ? "bg-emerald-50 text-emerald-600"
                        : item.icon === "star"
                        ? "bg-amber-50 text-amber-500"
                        : item.icon === "warn"
                        ? "bg-rose-50 text-rose-500"
                        : item.icon === "cv"
                        ? "bg-indigo-50 text-[#5B4CE6]"
                        : "bg-sky-50 text-sky-600"
                    }`}
                  >
                    {item.icon === "check" ? (
                      <CheckCircle2 size={14} />
                    ) : item.icon === "star" ? (
                      <Star size={14} />
                    ) : item.icon === "warn" ? (
                      <AlertTriangle size={14} />
                    ) : item.icon === "cv" ? (
                      <FileText size={14} />
                    ) : (
                      <Briefcase size={14} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-800 leading-snug break-words">
                      {item.text}
                    </p>
                    <p className="text-[10.5px] text-slate-400 mt-0.5">{item.time}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Job Match Details Card */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Target size={16} className="text-[#5B4CE6]" /> Job Match Details
              </h2>
              {selectedJob && (
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                  {Math.round(Number(selectedJob.match_score || 0))}% Match
                </span>
              )}
            </div>

            {!selectedJob ? (
              <p className="text-xs text-slate-400 italic py-6 text-center">
                Run a job scan to inspect detailed skill matching here.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <CompanyLogoAvatar job={selectedJob} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {selectedJob.title}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 truncate">
                      {selectedJob.company || "Company"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {selectedJob.location && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700">
                      <MapPin size={11} className="text-slate-400" /> {selectedJob.location}
                    </span>
                  )}
                  {selectedJob.job_type && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700">
                      <Briefcase size={11} className="text-slate-400" /> {selectedJob.job_type}
                    </span>
                  )}
                  {selectedJob.work_mode && (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-700">
                      <Building2 size={11} className="text-slate-400" /> {selectedJob.work_mode}
                    </span>
                  )}
                </div>

                {/* Key Skills Matched */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1">
                    <CheckCircle2 size={12} className="text-[#5B4CE6]" /> Key Skills Matched
                  </p>
                  {selectedMatchSnap.matched.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedMatchSnap.matched.slice(0, 5).map((sk) => (
                        <span
                          key={sk}
                          className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-[#F5F3FF] text-[#4338CA] border border-[#E0E7FF]"
                        >
                          {sk}
                        </span>
                      ))}
                      {selectedMatchSnap.matched.length > 5 && (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          +{selectedMatchSnap.matched.length - 5} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      {selectedJob.match_reason || "Matched based on role & target track."}
                    </p>
                  )}
                </div>

                {/* Missing Skills / Gaps */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold text-amber-900 flex items-center gap-1">
                    <AlertTriangle size={12} className="text-amber-500" /> Missing Skills
                  </p>
                  {selectedMatchSnap.missing.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedMatchSnap.missing.slice(0, 5).map((ms) => (
                        <span
                          key={ms}
                          className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          {ms}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] font-semibold text-emerald-700">
                      No missing skills detected for this role.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (selectedJob && onSelectJobModal) {
                  onNavigateTab?.("jobs");
                } else {
                  onNavigateTab?.("jobs");
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              View Full Details <ArrowRight size={14} />
            </button>
          </div>
        </div>

        {/* 3. Skill Insights Card */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Lightbulb size={16} className="text-[#5B4CE6]" /> Skill Insights
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab?.("cvs")}
                className="text-xs font-bold text-[#5B4CE6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                View Details <ArrowRight size={12} />
              </button>
            </div>

            {skillBars.length === 0 ? (
              <div className="py-5 text-center space-y-2">
                <Lock size={22} className="mx-auto text-slate-300" />
                <p className="text-xs text-slate-500">
                  No CV skills analyzed yet. Upload a CV to view skill strength bars.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {skillBars.map((sk) => (
                  <div key={sk.name} className="grid grid-cols-12 items-center gap-2">
                    <span
                      className="col-span-5 text-xs font-semibold text-slate-700 truncate"
                      title={sk.name}
                    >
                      {sk.name}
                    </span>
                    <div className="col-span-5">
                      <div className="h-2 w-full rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#7C6DF0] transition-all duration-700"
                          style={{ width: `${sk.score}%` }}
                        />
                      </div>
                    </div>
                    <span className="col-span-2 text-right text-xs font-extrabold text-slate-700 tabular-nums">
                      {sk.score}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Concise Improvement Tip Callout */}
          <div className="rounded-xl bg-[#F5F3FF] border border-[#E0E7FF] p-3 flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shrink-0 mt-0.5">
              <Zap size={13} />
            </span>
            <p className="text-[11.5px] font-semibold text-[#4338CA] leading-snug">
              <strong>Tip:</strong> {topSkillTip}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
