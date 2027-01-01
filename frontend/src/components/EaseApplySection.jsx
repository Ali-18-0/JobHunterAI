import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  ListChecks,
  Lock,
  Mail,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  Rocket,
  Send,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import {
  approveEaseApplyApp,
  clearEaseApplyApps,
  deleteEaseApplyApp,
  fetchEaseApply,
  queueEaseApplyJobs,
  retryEaseApplyApp,
  selectEaseApplyCV,
  updateEaseApplySettings,
} from "../api";
import {
  getChannelBadgeInfo,
  getEligibilityBadgeClasses,
  getJobApplyEligibility,
} from "../utils/easeApplyBadge";
import CompanyLogoAvatar from "./CompanyLogoAvatar";

const PAGE_SIZE = 6;
const AUTO_APPLY_LOCKED = true;

function formatRelativeTime(iso) {
  if (!iso) return "Just now";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Recently";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? "hr" : "hrs"} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return `${Math.floor(days / 30)} mo ago`;
}

function getStatusMeta(status) {
  switch (status) {
    case "sent":
      return {
        label: "Applied Successfully",
        dot: "bg-emerald-500",
        pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
        actionVerb: "Applied to",
      };
    case "pending_approval":
      return {
        label: "Pending Approval",
        dot: "bg-[#5B4CE6]",
        pill: "bg-amber-50 text-amber-800 border-amber-200",
        actionVerb: "Queued",
      };
    case "duplicate":
      return {
        label: "Duplicate",
        dot: "bg-slate-400",
        pill: "bg-slate-100 text-slate-600 border-slate-200",
        actionVerb: "Skipped duplicate",
      };
    case "removed_blocked":
      return {
        label: "Blocked Portal",
        dot: "bg-rose-500",
        pill: "bg-rose-50 text-rose-700 border-rose-200",
        actionVerb: "Blocked",
      };
    case "expired":
      return {
        label: "Expired (4/4)",
        dot: "bg-rose-500",
        pill: "bg-slate-100 text-slate-700 border-slate-300",
        actionVerb: "Auto-stopped",
      };
    case "needs_cv":
      return {
        label: "Needs CV",
        dot: "bg-amber-500",
        pill: "bg-amber-50 text-amber-900 border-amber-200",
        actionVerb: "Waiting CV for",
      };
    default:
      return {
        label: "Failed",
        dot: "bg-rose-500",
        pill: "bg-rose-50 text-rose-700 border-rose-200",
        actionVerb: "Failed attempt:",
      };
  }
}

export default function EaseApplySection({
  user,
  jobs = [],
  cvs: userCvs = [],
  stats = {},
  settings = null,
  onGoToCVs,
  onGoToJobs,
  showToast,
}) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAppId, setBusyAppId] = useState(null);
  const [queueingJobId, setQueueingJobId] = useState(null);
  const [dailyCapDraft, setDailyCapDraft] = useState("10");
  const [confirmClearScope, setConfirmClearScope] = useState(null);
  const [clearingScope, setClearingScope] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [activityFilter, setActivityFilter] = useState("all"); // "all" | "pending" | "sent" | "failed"
  const [page, setPage] = useState(1);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const data = await fetchEaseApply();
        setOverview(data);
        if (data?.settings?.daily_cap != null) {
          setDailyCapDraft(String(data.settings.daily_cap));
        }
      } catch (err) {
        showToast?.("error", err?.response?.data?.detail || "Failed to load Ease Apply settings.");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  // Reset pagination when activity filter changes
  useEffect(() => {
    setPage(1);
  }, [activityFilter]);

  const handlePatchSettings = async (patch) => {
    setSaving(true);
    try {
      const updated = await updateEaseApplySettings(patch);
      setOverview(updated);
      if (updated?.settings?.daily_cap != null) {
        setDailyCapDraft(String(updated.settings.daily_cap));
      }
      showToast?.("success", "Ease Apply settings saved.");
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Could not update Ease Apply settings.");
    } finally {
      setSaving(false);
    }
  };

  const handleSelectCV = async (cvId) => {
    setSaving(true);
    try {
      const updated = await selectEaseApplyCV(Number(cvId));
      setOverview(updated);
      showToast?.("success", "Selected CV for Ease Apply.");
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Could not select CV.");
    } finally {
      setSaving(false);
    }
  };

  const handleQueueJob = async (jobId) => {
    setQueueingJobId(jobId);
    try {
      const res = await queueEaseApplyJobs({ job_id: jobId });
      await loadOverview(true);
      const first = res?.applications?.[0];
      if (first?.status === "duplicate") {
        showToast?.("error", first.error_reason || "Duplicate application skipped.");
      } else if (first?.status === "sent") {
        showToast?.("success", `Application sent for "${first.title}"!`);
      } else {
        showToast?.("success", `Queued "${first?.title || "job"}" for approval.`);
      }
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Could not queue job.");
    } finally {
      setQueueingJobId(null);
    }
  };

  const handleApproveOrRetry = async (appId, kind) => {
    setBusyAppId(appId);
    try {
      const res =
        kind === "approve"
          ? await approveEaseApplyApp(appId)
          : await retryEaseApplyApp(appId);
      await loadOverview(true);
      if (res?.status === "sent") {
        showToast?.("success", `Application #${appId} sent via ${res.channel}!`);
      } else {
        showToast?.("error", res?.error_reason || `Application #${appId} status: ${res?.status}`);
      }
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || `Failed to ${kind} application #${appId}.`);
    } finally {
      setBusyAppId(null);
    }
  };

  const handleRemoveApp = async (appId) => {
    setBusyAppId(appId);
    try {
      await deleteEaseApplyApp(appId);
      await loadOverview(true);
      showToast?.("success", `Removed application #${appId} from queue.`);
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || `Failed to remove #${appId}.`);
    } finally {
      setBusyAppId(null);
    }
  };

  const handleConfirmClear = async () => {
    if (!confirmClearScope) return;
    setClearingScope(true);
    try {
      const res = await clearEaseApplyApps(confirmClearScope, true);
      setConfirmClearScope(null);
      await loadOverview(true);
      showToast?.(
        "success",
        `Cleared ${res?.deleted ?? 0} ${confirmClearScope === "all" ? "queue" : confirmClearScope} item(s).`
      );
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Failed to clear Ease Apply queue.");
    } finally {
      setClearingScope(false);
    }
  };

  const st = overview?.settings || {};
  const gate = overview?.cv_gate || {};
  const usage = overview?.usage || { sent_today: 0, daily_cap: 10, remaining_today: 10 };
  const channels = overview?.channels || {};
  const counts = overview?.counts || {};
  const apps = overview?.applications || [];
  const cvs = gate.cvs || [];
  const maxRetries = Number(overview?.max_retries || 4);

  const filteredApps = useMemo(() => {
    if (activityFilter === "pending") return apps.filter((a) => a.status === "pending_approval");
    if (activityFilter === "sent") return apps.filter((a) => a.status === "sent");
    if (activityFilter === "failed") {
      return apps.filter((a) =>
        ["failed", "expired", "needs_cv", "removed_blocked"].includes(a.status)
      );
    }
    return apps;
  }, [apps, activityFilter]);

  const totalFiltered = filteredApps.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const pagedApps = useMemo(
    () => filteredApps.slice(startIdx, startIdx + PAGE_SIZE),
    [filteredApps, startIdx]
  );

  // Derive target location & job type labels from existing user settings
  const targetLocationLabel = useMemo(() => {
    if (!settings) return "Overall Pakistan";
    const isIt = (settings.active_filter_block || "it") === "it";
    if (isIt) {
      const opts = Array.isArray(settings.it_selected_options) ? settings.it_selected_options : [];
      if (opts.includes("it_global_remote")) return "Global Remote";
      return settings.it_city || "Overall Pakistan";
    }
    return settings.non_it_city || "Overall Pakistan";
  }, [settings]);

  const jobTypesLabel = useMemo(() => {
    if (!settings) return "IT / Software, Internships";
    const isIt = (settings.active_filter_block || "it") === "it";
    if (isIt) {
      const opts = Array.isArray(settings.it_selected_options) ? settings.it_selected_options : [];
      if (opts.includes("it_internships_freshers")) return "IT Freshers & Internships";
      if (opts.includes("it_global_remote")) return "Global Remote IT";
      return "All IT / CS Roles";
    }
    return settings.non_it_effective_field || "Non-IT Roles";
  }, [settings]);

  if (AUTO_APPLY_LOCKED) {
    return (
      <div className="bg-white/90 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-5 sm:p-8 lg:p-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-[#0B4F35] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Zap size={22} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  Ease Apply / Auto Apply
                </h1>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                  <Lock size={12} />
                  Working in Process — Coming Soon
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Automated job applications are currently locked while we finalize reliability &amp; portal safety.
              </p>
            </div>
          </div>
        </div>

        <div className="max-w-2xl mx-auto rounded-3xl bg-slate-50 border border-slate-200 p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto shadow-xs">
            <Lock size={30} />
          </div>
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
              Currently Locked
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900">
              Working in Process — Coming Soon
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
              Auto Apply / Ease Apply is temporarily locked across all sections while we complete final improvements. In the meantime, you can discover matched jobs, run Deep ATS checks on your CV, and apply directly via job links.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left text-xs pt-2">
            {[
              { title: "CV Security Gate", sub: "Strict resume checks ready" },
              { title: "4-Retry Cap & Guards", sub: "Portal protection built-in" },
              { title: "Manual Apply Active", sub: "Direct job links work now" },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl bg-white border border-slate-200 p-3 space-y-0.5"
              >
                <p className="font-extrabold text-slate-900">{item.title}</p>
                <p className="text-[11px] text-slate-500">{item.sub}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onGoToJobs?.()}
              className="px-5 py-2.5 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer shadow-xs"
            >
              Browse Job List →
            </button>
            <button
              type="button"
              onClick={() => onGoToCVs?.()}
              className="px-5 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              Manage CVs &amp; ATS
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !overview) {
    return (
      <div className="bg-white/90 p-10 rounded-3xl border border-white/95 shadow-sm text-center text-sm font-bold text-slate-500">
        Loading Ease Apply workspace...
      </div>
    );
  }

  // STRICT CV GATE LOCK SCREEN (0 CVs uploaded)
  if (gate.locked_no_cv) {
    return (
      <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-6 sm:p-10 max-w-3xl mx-auto">
        <div className="bg-white p-7 sm:p-10 rounded-2xl border-2 border-amber-200 shadow-xs text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center">
            <Lock size={30} />
          </div>
          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Ease Apply Is Locked
            </h2>
            <p className="text-sm sm:text-base font-bold text-amber-900">
              You cannot access Ease Apply because no CV is uploaded. Please upload a CV first.
            </p>
            <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
              Upload at least one PDF, DOCX, or TXT resume to unlock auto-apply, email consent controls, and your approval queue.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onGoToCVs?.()}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-sm font-extrabold shadow-sm transition cursor-pointer"
          >
            <Upload size={16} /> Go to Upload CV
          </button>
        </div>
      </div>
    );
  }

  const totalAppsCount = apps.length;
  const sentCount = Number(counts.sent || 0);
  const pendingCount = Number(counts.pending_approval || 0);
  const failedAndExpired = Number(counts.failed || 0) + Number(counts.expired || 0);
  const blockedCount = Number(counts.removed_blocked || 0);
  const successPct =
    sentCount + failedAndExpired > 0
      ? Math.round((sentCount / (sentCount + failedAndExpired)) * 100)
      : 0;
  const estHoursSaved = ((sentCount * 9) / 60).toFixed(1);
  const topQueueableJobs = (jobs || []).slice(0, 6);

  const renderPagination = () => {
    if (totalPages <= 1) return null;
    const nums = [];
    const maxB = 5;
    let s = Math.max(1, safePage - 2);
    let e = Math.min(totalPages, s + maxB - 1);
    if (e - s + 1 < maxB) s = Math.max(1, e - maxB + 1);
    for (let i = s; i <= e; i += 1) nums.push(i);

    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 flex items-center justify-center text-slate-600 transition cursor-pointer"
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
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
          <ChevronRight size={14} />
        </button>
      </div>
    );
  };

  return (
    <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5 pb-10">
      {/* ================= HEADER BANNER ================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#5B4CE6] to-[#7C6DF0] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Play size={20} className="ml-0.5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Ease Apply
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Let JobHunter AI apply to matching jobs automatically with CV safety &amp; full WhatsApp control.
            </p>
          </div>
        </div>

        {/* Right: Master Ease Apply ON/OFF Pill + Refresh */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="inline-flex items-center gap-3 px-4 py-2 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] shadow-2xs">
            <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-slate-800">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  st.enabled ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                }`}
              />
              Ease Apply is {st.enabled ? "ON" : "OFF"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(st.enabled)}
              disabled={saving || gate.needs_cv_selection}
              onClick={() => handlePatchSettings({ enabled: !st.enabled })}
              title={
                gate.needs_cv_selection
                  ? "Select a CV below before enabling Ease Apply"
                  : "Toggle Ease Apply ON or OFF"
              }
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                st.enabled ? "bg-[#5B4CE6]" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform ${
                  st.enabled ? "translate-x-5.5" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => loadOverview(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* ================= 4 KPI CARDS ROW ================= */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Briefcase size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Total Applications</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {totalAppsCount}
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {usage.sent_today}/{usage.daily_cap} today
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Successful / Sent</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {sentCount}
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {successPct}% rate
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-violet-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Clock size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Pending Approval</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {pendingCount}
              </span>
              <span className="text-[10.5px] font-extrabold text-rose-600">
                {failedAndExpired} failed
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-sky-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Rocket size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Time Saved &amp; Cap</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {estHoursSaved} hrs
              </span>
              <span className="text-[10.5px] font-extrabold text-indigo-600">
                {usage.remaining_today} left
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-CV Picker Banner (required when 2+ CVs exist and none selected) */}
      {cvs.length > 1 && gate.needs_cv_selection && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-amber-700" />
              <h3 className="text-sm font-extrabold text-amber-950">
                Which CV should we use for Ease Apply?
              </h3>
            </div>
            <span className="text-[10.5px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950">
              Selection Required
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {cvs.map((cv) => (
              <button
                key={cv.id}
                type="button"
                disabled={saving}
                onClick={() => handleSelectCV(cv.id)}
                className="text-left p-3 rounded-xl bg-white hover:bg-indigo-50/70 border border-amber-200 hover:border-[#5B4CE6] transition cursor-pointer"
              >
                <p className="text-xs font-extrabold text-slate-900 truncate">{cv.name}</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{cv.filename}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Email Consent Quick Reminder if OFF */}
      {!st.use_user_email_enabled && (
        <div className="px-4 py-3 rounded-2xl bg-indigo-50/80 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-indigo-950">
            <Mail size={16} className="text-[#5B4CE6] shrink-0 mt-0.5" />
            <span>
              <strong>Email Consent is OFF:</strong> Authorize applying with{" "}
              <strong>{user?.email}</strong> before Ease Apply can submit email or ATS form applications.
            </span>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => handlePatchSettings({ use_user_email_enabled: true })}
            className="px-3.5 py-1.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold transition cursor-pointer shrink-0"
          >
            Enable Email Consent
          </button>
        </div>
      )}

      {/* ================= 2-COLUMN MAIN SPLIT ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (8 COLS): RECENT AUTO APPLY ACTIVITY & QUEUE + QUICK QUEUE */}
        <div className="xl:col-span-8 space-y-4 min-w-0">
          {/* Recent Auto Apply Activity Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                  <ListChecks size={16} />
                </span>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                    Recent Auto Apply Activity
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Max {maxRetries} retry attempts per job — blocked portals auto-stop safely.
                  </p>
                </div>
              </div>

              {/* Activity Filter Tabs */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
                {[
                  { id: "all", label: `All (${totalAppsCount})` },
                  { id: "pending", label: `Pending (${pendingCount})` },
                  { id: "sent", label: `Sent (${sentCount})` },
                  { id: "failed", label: `Issues (${failedAndExpired + blockedCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivityFilter(tab.id)}
                    className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      activityFilter === tab.id
                        ? "bg-white text-[#5B4CE6] shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Header Cleanup Controls */}
            {apps.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={clearingScope}
                  onClick={() => setConfirmClearScope("failed")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 size={12} /> Clear Failed
                </button>
                <button
                  type="button"
                  disabled={clearingScope}
                  onClick={() => setConfirmClearScope("blocked")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 size={12} /> Clear Blocked
                </button>
                <button
                  type="button"
                  disabled={clearingScope}
                  onClick={() => setConfirmClearScope("all")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold transition cursor-pointer"
                >
                  <Trash2 size={12} /> Clear Queue
                </button>
              </div>
            )}

            {/* Confirmation Prompt Bar */}
            {confirmClearScope && (
              <div className="p-3.5 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-bold text-amber-950">
                  {confirmClearScope === "all"
                    ? `Confirm clearing ALL ${apps.length} item(s) from your Ease Apply queue & audit log?`
                    : confirmClearScope === "failed"
                    ? "Confirm removing all failed, expired, and needs-CV items?"
                    : "Confirm removing all blocked portal (Indeed/LinkedIn) items?"}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={clearingScope}
                    onClick={() => setConfirmClearScope(null)}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearingScope}
                    onClick={handleConfirmClear}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {clearingScope ? "Clearing..." : "Confirm Clear"}
                  </button>
                </div>
              </div>
            )}

            {/* Timeline Activity Feed */}
            {pagedApps.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 space-y-1.5">
                <p className="text-sm font-bold text-slate-700">
                  {apps.length === 0
                    ? "No Ease Apply activity yet"
                    : "No items in this filter"}
                </p>
                <p className="text-xs text-slate-500">
                  Queue a matched job below, from Job List, or via WhatsApp (`/easeapply`).
                </p>
              </div>
            ) : (
              <div className="relative divide-y divide-slate-100">
                {pagedApps.map((a, idx) => {
                  const retries = Number(a.retry_count || 0);
                  const maxR = Number(a.max_retries || maxRetries);
                  const isBlockedRow =
                    a.channel === "blocked_portal" || a.status === "removed_blocked";
                  const isPending =
                    a.status === "pending_approval" && !isBlockedRow && !a.auto_removed;
                  const canRetry =
                    typeof a.can_retry === "boolean"
                      ? a.can_retry
                      : (a.status === "failed" || a.status === "needs_cv") &&
                        !isBlockedRow &&
                        !a.auto_removed &&
                        retries < maxR;
                  const stMeta = getStatusMeta(a.status);
                  const chInfo = getChannelBadgeInfo(a.channel);

                  return (
                    <div
                      key={a.id}
                      className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      {/* Left: Timeline dot + Logo + Text */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="hidden sm:flex flex-col items-center pt-3 shrink-0">
                          <span className={`w-2.5 h-2.5 rounded-full ${stMeta.dot}`} />
                          {idx < pagedApps.length - 1 && (
                            <span className="w-px h-8 bg-slate-200 mt-1.5" />
                          )}
                        </div>

                        <CompanyLogoAvatar
                          job={{ id: a.job_id || a.id, company: a.company, apply_url: a.normalized_url }}
                          size="sm"
                        />

                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs sm:text-sm text-slate-700 leading-snug break-words">
                            <span className="text-slate-500">{stMeta.actionVerb} </span>
                            <strong className="font-extrabold text-slate-900">{a.title}</strong>
                            <span className="text-slate-500"> at </span>
                            <span className="font-semibold text-slate-800">{a.company}</span>
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                            <span className="text-slate-400 font-medium">
                              #{a.id} • {formatRelativeTime(a.sent_at || a.created_at)}
                            </span>
                            <span className={`font-bold px-2 py-0.5 rounded-md border ${chInfo.cls}`}>
                              {chInfo.label}
                            </span>
                            <span
                              className={`font-bold px-2 py-0.5 rounded-md border tabular-nums ${
                                retries >= maxR
                                  ? "bg-rose-50 text-rose-800 border-rose-200"
                                  : "bg-slate-50 text-slate-600 border-slate-200"
                              }`}
                            >
                              Retries: {retries}/{maxR}
                            </span>
                            {a.auto_removed && (
                              <span className="font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                Auto-Removed
                              </span>
                            )}
                          </div>

                          {a.error_reason && (
                            <p className="text-[11px] text-rose-700 flex items-start gap-1 leading-snug">
                              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                              <span>{a.error_reason}</span>
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Right: Status Pill + Inline Actions */}
                      <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0 pl-0 sm:pl-6 md:pl-0">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full border ${stMeta.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dot}`} />
                          {stMeta.label}
                        </span>

                        <div className="flex items-center gap-1.5">
                          {isPending && (
                            <button
                              type="button"
                              disabled={busyAppId === a.id}
                              onClick={() => handleApproveOrRetry(a.id, "approve")}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                            >
                              <CheckCircle size={12} /> {busyAppId === a.id ? "..." : "Approve"}
                            </button>
                          )}
                          {canRetry && (
                            <button
                              type="button"
                              disabled={busyAppId === a.id}
                              onClick={() => handleApproveOrRetry(a.id, "retry")}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                            >
                              <RefreshCw size={12} /> {busyAppId === a.id ? "..." : "Retry"}
                            </button>
                          )}
                          {isBlockedRow && a.normalized_url?.startsWith("http") && (
                            <a
                              href={a.normalized_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                            >
                              Manual <ExternalLink size={11} />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={busyAppId === a.id}
                            onClick={() => handleRemoveApp(a.id)}
                            title="Remove from queue"
                            className="p-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination Footer */}
            {totalFiltered > 0 && (
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                {renderPagination()}
                <p className="text-xs font-semibold text-slate-500 tabular-nums">
                  Showing {startIdx + 1}–{Math.min(startIdx + PAGE_SIZE, totalFiltered)} of{" "}
                  {totalFiltered} {totalFiltered === 1 ? "application" : "applications"}
                </p>
              </div>
            )}
          </div>

          {/* Quick Queue from Matched Dashboard Jobs */}
          {topQueueableJobs.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Quick Queue from Matched Jobs
                </h3>
                <p className="text-[11px] text-slate-500">
                  Per-job eligibility is checked automatically. Blocked Indeed/LinkedIn jobs require manual apply.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {topQueueableJobs.map((j) => {
                  const elig = getJobApplyEligibility(j, cvs.length);
                  const isBlocked = elig.channel === "blocked_portal" || !elig.can_auto_queue;
                  const externalUrl = j.apply_url || j.url;
                  return (
                    <div
                      key={j.id}
                      className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <CompanyLogoAvatar job={j} size="sm" />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{j.title}</p>
                          <p className="text-[10.5px] text-slate-500 truncate">
                            {j.company} • {Math.round(j.match_score || 0)}% match
                          </p>
                          <span
                            title={elig.detail}
                            className={`inline-flex items-center text-[9.5px] font-bold px-1.5 py-0.5 rounded border ${getEligibilityBadgeClasses(
                              elig.code
                            )}`}
                          >
                            {elig.badge}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {isBlocked ? (
                          externalUrl ? (
                            <a
                              href={externalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-200/80 hover:bg-slate-200 text-slate-700 text-[11px] font-bold"
                            >
                              Manual <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-200 text-slate-500 text-[11px] font-bold">
                              <Lock size={11} /> Blocked
                            </span>
                          )
                        ) : (
                          <button
                            type="button"
                            disabled={queueingJobId === j.id || gate.needs_cv_selection}
                            onClick={() => handleQueueJob(j.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                          >
                            <Send size={11} /> {queueingJobId === j.id ? "..." : "Queue"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (4 COLS): AUTO APPLY SETTINGS + STATUS CARD */}
        <div className="xl:col-span-4 space-y-4 min-w-0">
          {/* Auto Apply Settings Summary + Manage Drawer */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Settings size={16} className="text-[#5B4CE6]" /> Auto Apply Settings
              </h2>
              <button
                type="button"
                onClick={() => setManageOpen((v) => !v)}
                className="text-xs font-extrabold text-[#5B4CE6] hover:underline cursor-pointer"
              >
                {manageOpen ? "Done ✓" : "Manage →"}
              </button>
            </div>

            {/* Clean Summary Key-Value Rows matching reference screenshot */}
            <div className="divide-y divide-slate-100 text-xs">
              {[
                {
                  icon: MapPin,
                  label: "Target Locations",
                  value: targetLocationLabel,
                },
                {
                  icon: Briefcase,
                  label: "Job Types",
                  value: jobTypesLabel,
                },
                {
                  icon: FileText,
                  label: "Selected CV",
                  value: gate.selected_cv?.name || "Selection Required",
                  tone: gate.selected_cv ? "text-slate-900" : "text-amber-700",
                },
                {
                  icon: Mail,
                  label: "User Email Consent",
                  value: st.use_user_email_enabled ? "ON (Authorized)" : "OFF (Required)",
                  tone: st.use_user_email_enabled ? "text-emerald-700" : "text-amber-700",
                },
                {
                  icon: Sliders,
                  label: "Apply Mode",
                  value: st.mode === "auto" ? "Auto-Apply" : "Approval First",
                },
                {
                  icon: Zap,
                  label: "Daily Cap",
                  value: `${usage.sent_today} / ${usage.daily_cap} per day`,
                },
                {
                  icon: Globe,
                  label: "Playwright Fallback",
                  value:
                    channels?.http_form?.status === "playwright_ready"
                      ? "Active (Server + User)"
                      : st.playwright_fallback_enabled
                      ? "User ON (Server OFF)"
                      : "HTTP Only",
                },
                {
                  icon: Lock,
                  label: "Indeed & LinkedIn",
                  value: "Coming Soon",
                  tone: "text-amber-700",
                },
              ].map((row) => {
                const IconComp = row.icon;
                return (
                  <div key={row.label} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-slate-600 font-semibold min-w-0">
                      <span className="w-6 h-6 rounded-full bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                        <IconComp size={12} />
                      </span>
                      <span className="truncate">{row.label}</span>
                    </span>
                    <span
                      className={`font-extrabold text-right truncate max-w-[155px] ${
                        row.tone || "text-slate-900"
                      }`}
                      title={row.value}
                    >
                      {row.value}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Expandable Inline Manage Controls Drawer */}
            {manageOpen && (
              <div className="pt-3 border-t border-indigo-100 space-y-3.5">
                {/* CV Selector (when 2+ CVs) */}
                {cvs.length > 1 && (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Selected CV for Ease Apply
                    </label>
                    <select
                      value={st.selected_cv_id || ""}
                      disabled={saving}
                      onChange={(e) => e.target.value && handleSelectCV(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-900 outline-none focus:border-[#5B4CE6]"
                    >
                      <option value="">— Select CV —</option>
                      {cvs.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.filename})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* User Email Consent Switch */}
                <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-slate-900">
                      Use my email address to apply
                    </p>
                    <p className="text-[10.5px] text-slate-600 leading-snug">
                      Authorizes applying with <strong>{user?.email}</strong> &amp; selected CV.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={Boolean(st.use_user_email_enabled)}
                    onChange={(e) =>
                      handlePatchSettings({ use_user_email_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-600 mt-0.5 shrink-0"
                  />
                </label>

                {/* Mode Switch */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Application Mode
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handlePatchSettings({ mode: "approval" })}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        st.mode !== "auto"
                          ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Approval First
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handlePatchSettings({ mode: "auto" })}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        st.mode === "auto"
                          ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Auto-Apply
                    </button>
                  </div>
                </div>

                {/* Daily Cap */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Daily Apply Cap (1–100)
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={dailyCapDraft}
                      onChange={(e) => setDailyCapDraft(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handlePatchSettings({ daily_cap: Number(dailyCapDraft) || 10 })
                      }
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
                    >
                      Save Cap
                    </button>
                  </div>
                </div>

                {/* Playwright Fallback Toggle */}
                <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-slate-900">
                      Headless Playwright Fallback
                    </p>
                    <p className="text-[10.5px] text-slate-500 leading-snug">
                      Server env:{" "}
                      <strong>
                        {channels?.http_form?.playwright_env_enabled ? "Enabled" : "Disabled"}
                      </strong>
                      . Public ATS forms only (never bypasses login/CAPTCHA).
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={Boolean(st.playwright_fallback_enabled)}
                    onChange={(e) =>
                      handlePatchSettings({ playwright_fallback_enabled: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#5B4CE6] mt-0.5 shrink-0"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Bottom Status Hero Card (matches reference screenshot bottom-right lavender card) */}
          <div className="rounded-2xl bg-gradient-to-br from-[#EDE9FE] via-[#F5F3FF] to-[#E0E7FF] border border-[#DDD6FE] p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative w-16 h-16 rounded-2xl bg-white border border-indigo-100 shadow-xs flex items-center justify-center shrink-0">
                <Bot size={32} className="text-[#5B4CE6]" />
                <span
                  className={`absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full border-2 border-white flex items-center justify-center text-white ${
                    st.enabled ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                >
                  {st.enabled ? <CheckCircle2 size={13} /> : <Pause size={11} />}
                </span>
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-base font-extrabold text-slate-900">
                  {st.enabled ? "Ease Apply Active!" : "Ease Apply Paused"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {st.enabled
                    ? "Sit back and relax. JobHunter AI will queue & submit matching jobs safely under your settings."
                    : "Turn Ease Apply ON to start submitting matched applications using your selected CV."}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={saving || (!st.enabled && gate.needs_cv_selection)}
              onClick={() => handlePatchSettings({ enabled: !st.enabled })}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              {st.enabled ? <Pause size={15} /> : <Play size={15} />}
              {st.enabled ? "Pause Ease Apply" : "Resume Ease Apply"}
            </button>

            <p className="text-[10.5px] text-center text-indigo-800/80 font-semibold flex items-center justify-center gap-1">
              <Sparkles size={11} /> Synced live with WhatsApp (`/easeapply`) &amp; Mobile App
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
