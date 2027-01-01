import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { formatWebExecutionLog } from "../utils/executionLogFormatter";

function extractJobsCountFromGroup(group, formattedRun) {
  const badge = String(formattedRun?.jobsBadgeText || group?.jobsBadgeText || "");
  const m = badge.match(/(\d+)/);
  if (m) return Number(m[1]);
  const title = String(group?.title || "");
  const m2 = title.match(/(\d+)\s*(?:new|job|match|saved)/i);
  return m2 ? Number(m2[1]) : 0;
}

function classifyTriggerType(group) {
  const blob = `${group?.title || ""} ${(group?.steps || []).map((s) => s.message).join(" ")}`.toLowerCase();
  if (blob.includes("scheduled") || blob.includes("auto-scan") || blob.includes("interval") || blob.includes("cron")) {
    return "scheduled";
  }
  return "manual";
}

function extractSourceChips(group, parseLogEntry) {
  const set = new Set();
  (group?.steps || []).forEach((s) => {
    const parsed = parseLogEntry ? parseLogEntry(s.message) : { sourceTag: s.source_tag || "" };
    const tag = String(parsed?.sourceTag || s.source_tag || "").trim();
    if (tag && tag.length <= 36) set.add(tag);
  });
  return Array.from(set).slice(0, 4);
}

export default function ScanHistoryWorkspace({
  logs = [],
  stats = {},
  isAdminUser = false,
  logsLoading = false,
  clearingLogs = false,
  expandedLogRuns = {},
  toggleLogRun,
  groupAgentLogs,
  parseLogEntry,
  onRefreshLogs,
  onClearLogs,
}) {
  const [filterStatus, setFilterStatus] = useState("all"); // "all" | "success" | "failed" | "manual" | "scheduled"
  const [searchQuery, setSearchQuery] = useState("");
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const groupedRuns = useMemo(() => {
    if (!Array.isArray(logs) || logs.length === 0 || typeof groupAgentLogs !== "function") return [];
    return groupAgentLogs(logs).map((group) => {
      const formattedRun = formatWebExecutionLog(group, { isAdmin: isAdminUser });
      const st = String(group.status || "INFO").toUpperCase();
      const isFailed = st === "ERROR";
      const isSuccess = st === "SUCCESS" || st === "INFO";
      const trigger = classifyTriggerType(group);
      const jobsFound = extractJobsCountFromGroup(group, formattedRun);
      const sourceChips = extractSourceChips(group, parseLogEntry);
      return {
        group,
        formattedRun,
        st,
        isFailed,
        isSuccess,
        trigger,
        jobsFound,
        sourceChips,
      };
    });
  }, [logs, groupAgentLogs, parseLogEntry, isAdminUser]);

  const kpis = useMemo(() => {
    const totalScans = groupedRuns.length;
    const successfulScans = groupedRuns.filter((r) => !r.isFailed).length;
    const sumJobs = groupedRuns.reduce((acc, r) => acc + r.jobsFound, 0);
    const jobsDiscovered = Math.max(sumJobs, Number(stats?.total_jobs || 0));
    const lastScanTime = groupedRuns[0]?.group?.timestamp || "Never";
    const successRate = totalScans > 0 ? Math.round((successfulScans / totalScans) * 100) : 0;
    return { totalScans, successfulScans, jobsDiscovered, lastScanTime, successRate };
  }, [groupedRuns, stats]);

  const visibleRuns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupedRuns.filter((r) => {
      if (filterStatus === "success" && r.isFailed) return false;
      if (filterStatus === "failed" && !r.isFailed) return false;
      if (filterStatus === "manual" && r.trigger !== "manual") return false;
      if (filterStatus === "scheduled" && r.trigger !== "scheduled") return false;
      if (!q) return true;
      const hay = [
        r.group.title,
        r.formattedRun?.friendlyTitle,
        r.formattedRun?.collapsedSummary,
        r.sourceChips.join(" "),
        ...(r.group.steps || []).map((s) => s.message),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [groupedRuns, filterStatus, searchQuery]);

  const getLightStatusStyle = (st) => {
    if (st === "SUCCESS") {
      return {
        pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dot: "bg-emerald-500",
        label: "Success",
      };
    }
    if (st === "ERROR") {
      return {
        pill: "bg-rose-50 text-rose-700 border-rose-200",
        dot: "bg-rose-500",
        label: "Failed",
      };
    }
    if (st === "WARNING") {
      return {
        pill: "bg-amber-50 text-amber-800 border-amber-200",
        dot: "bg-amber-500",
        label: "Warning",
      };
    }
    return {
      pill: "bg-indigo-50 text-[#5B4CE6] border-indigo-200",
      dot: "bg-[#5B4CE6]",
      label: "Completed",
    };
  };

  return (
    <div className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5 pb-10">
      {/* TOP HEADER */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Activity size={21} />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Scan History
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {isAdminUser
                ? "Inspect exact source runs, step-by-step fallback traces, and match counts."
                : "Timeline of your recent job scans, checked sources, and matching results."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefreshLogs}
            disabled={logsLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={14} className={logsLoading ? "animate-spin text-[#5B4CE6]" : "text-[#5B4CE6]"} />
            {logsLoading ? "Refreshing..." : "Refresh Logs"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            disabled={clearingLogs || logs.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
          >
            <Trash2 size={14} />
            {clearingLogs ? "Clearing..." : "Clear History"}
          </button>
        </div>
      </div>

      {/* CONFIRM CLEAR BAR */}
      {confirmClearOpen && (
        <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-bold text-amber-950">
            Confirm clearing all {groupedRuns.length} scan history run(s)? Your discovered jobs will stay untouched.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="px-3.5 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={clearingLogs}
              onClick={async () => {
                setConfirmClearOpen(false);
                await onClearLogs?.();
              }}
              className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Confirm Clear
            </button>
          </div>
        </div>
      )}

      {/* 4 KPI CARDS STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Activity size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Total Scans</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {kpis.totalScans}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Successful Scans</p>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {kpis.successfulScans}
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {kpis.successRate}%
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Briefcase size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Jobs Discovered</p>
            <p className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {kpis.jobsDiscovered}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-violet-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Clock size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Last Scan Time</p>
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate mt-1">
              {kpis.lastScanTime}
            </p>
          </div>
        </div>
      </div>

      {/* FILTER PILLS + SEARCH BAR */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.04)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {[
              { id: "all", label: `All (${groupedRuns.length})` },
              { id: "success", label: `Success (${kpis.successfulScans})` },
              { id: "failed", label: `Failed (${groupedRuns.length - kpis.successfulScans})` },
              { id: "manual", label: "Manual" },
              { id: "scheduled", label: "Scheduled" },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilterStatus(pill.id)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                  filterStatus === pill.id
                    ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search scans, sources, errors..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-[#5B4CE6] text-xs font-medium text-slate-900 outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* TIMELINE / AUDIT LIST */}
        {visibleRuns.length === 0 ? (
          <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 space-y-1.5">
            <Activity size={28} className="mx-auto text-slate-300" />
            <p className="text-sm font-bold text-slate-700">
              {logs.length === 0
                ? "No scan runs recorded yet"
                : "No scan runs match this filter"}
            </p>
            <p className="text-xs text-slate-500">
              {logs.length === 0
                ? 'Click "Scan Jobs" in the top bar to start your first discovery cycle.'
                : "Try switching filter tabs or clearing your search query."}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {visibleRuns.map(({ group, formattedRun, st, trigger, sourceChips }) => {
              const isExpanded = Boolean(expandedLogRuns[group.key]);
              const stMeta = getLightStatusStyle(st);
              const badgeText = isAdminUser ? group.jobsBadgeText : formattedRun.jobsBadgeText;
              const cardTitle = isAdminUser ? group.title : formattedRun.friendlyTitle;

              return (
                <div
                  key={group.key}
                  className="rounded-2xl border border-slate-200/90 bg-white hover:border-indigo-200 overflow-hidden transition shadow-2xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleLogRun?.(group.key)}
                    className="w-full p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition cursor-pointer"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span className="mt-0.5 text-slate-400 shrink-0">
                        {isExpanded ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
                      </span>
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full border ${stMeta.pill}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dot}`} />
                            {stMeta.label}
                          </span>
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 capitalize">
                            {trigger}
                          </span>
                          {badgeText && (
                            <span className="text-[10.5px] font-extrabold px-2.5 py-0.5 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100">
                              {badgeText}
                            </span>
                          )}
                          {isAdminUser && (
                            <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {group.steps.length} step{group.steps.length === 1 ? "" : "s"}
                            </span>
                          )}
                        </div>

                        <p className="text-xs sm:text-sm font-extrabold text-slate-900 break-words">
                          {cardTitle}
                        </p>

                        {!isAdminUser && formattedRun.collapsedSummary && (
                          <p className="text-xs text-slate-500 font-medium break-words">
                            {formattedRun.collapsedSummary}
                          </p>
                        )}

                        {sourceChips.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {sourceChips.map((chip) => (
                              <span
                                key={chip}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-slate-600"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pl-7 sm:pl-0">
                      <span className="text-slate-400 text-[11px] font-semibold tabular-nums">
                        {group.timestamp}
                      </span>
                      <span className="text-xs font-bold text-[#5B4CE6] bg-indigo-50 border border-indigo-100 px-3 py-1 rounded-lg">
                        {isExpanded ? "Hide" : "Details"}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-[#FAF9FF] px-4 py-3.5 space-y-2.5">
                      {isAdminUser ? (
                        group.steps.map((step, sIdx) => {
                          const stepStyle = getLightStatusStyle(step.level);
                          const { sourceTag, text } = parseLogEntry(step.message);
                          return (
                            <div key={step.id} className="flex items-start gap-3">
                              <div className="flex flex-col items-center shrink-0 mt-1.5">
                                <span className={`w-2 h-2 rounded-full ${stepStyle.dot}`} />
                                {sIdx < group.steps.length - 1 && (
                                  <span className="w-px h-full min-h-[16px] bg-slate-200 mt-1" />
                                )}
                              </div>
                              <div className="flex-1 min-w-0 pb-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${stepStyle.pill}`}
                                    >
                                      {stepStyle.label}
                                    </span>
                                    {sourceTag && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-white text-slate-600 border border-slate-200">
                                        {sourceTag}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-slate-400 font-medium tabular-nums">
                                    {step.created_at}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-700 font-medium mt-1 break-words leading-relaxed">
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
                                    ? "bg-emerald-500"
                                    : item.tone === "warning"
                                    ? "bg-amber-500"
                                    : item.tone === "error"
                                    ? "bg-rose-500"
                                    : "bg-[#5B4CE6]"
                                }`}
                              />
                              <span className="text-slate-600 leading-relaxed">
                                <strong className="text-slate-900 font-bold">{item.label}:</strong>{" "}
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
            })}
          </div>
        )}
      </div>
    </div>
  );
}
