import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BarChart3,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Lightbulb,
  Rocket,
  Send,
  Star,
  Target,
  TrendingUp,
} from "lucide-react";
import { fetchEaseApply } from "../api";
import { getJobApplyEligibility } from "../utils/easeApplyBadge";
import CompanyLogoAvatar from "./CompanyLogoAvatar";

function filterByRange(items, rangeKey, dateGetter) {
  if (rangeKey === "all") return items;
  const days = rangeKey === "7d" ? 7 : 30;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return items.filter((it) => {
    const raw = dateGetter(it);
    if (!raw) return true;
    const ts = Date.parse(raw);
    return !Number.isFinite(ts) || ts >= cutoff;
  });
}

function MatchDonutRing({ avgMatch = 0, tiers = [] }) {
  const size = 148;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const safeAvg = Math.max(0, Math.min(100, Math.round(Number(avgMatch || 0))));

  const totalPct = tiers.reduce((s, t) => s + t.pct, 0);
  let cumulative = 0;

  return (
    <div className="relative w-[148px] h-[148px] flex items-center justify-center shrink-0">
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#EEF2FF"
          strokeWidth={stroke}
        />
        {totalPct > 0
          ? tiers.map((tier) => {
              if (tier.pct <= 0) return null;
              const segLen = (tier.pct / 100) * c;
              const offset = -cumulative;
              cumulative += segLen;
              return (
                <circle
                  key={tier.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={tier.color}
                  strokeWidth={stroke}
                  strokeDasharray={`${segLen} ${c}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-700"
                />
              );
            })
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-2xl sm:text-3xl font-black text-slate-900 leading-none tabular-nums">
          {safeAvg}%
        </span>
        <span className="text-[11px] font-bold text-slate-500 mt-1">Avg Match</span>
      </div>
    </div>
  );
}

export default function EaseApplyAnalytics({
  overview: overviewProp = null,
  jobs = [],
  cvs = [],
  stats = {},
  onGoToCVs,
  onGoToJobs,
}) {
  const [timeRange, setTimeRange] = useState("30d"); // "7d" | "30d" | "all"
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [fetchedOverview, setFetchedOverview] = useState(null);

  useEffect(() => {
    if (overviewProp) return;
    let mounted = true;
    fetchEaseApply()
      .then((data) => {
        if (mounted) setFetchedOverview(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [overviewProp, jobs.length, cvs.length]);

  const overview = overviewProp || fetchedOverview;
  const allApps = useMemo(() => overview?.applications || [], [overview]);
  const usage = overview?.usage || { sent_today: 0, daily_cap: 10, remaining_today: 10 };

  const scopedApps = useMemo(
    () => filterByRange(allApps, timeRange, (a) => a.sent_at || a.created_at),
    [allApps, timeRange]
  );

  const scopedJobs = useMemo(
    () => filterByRange(jobs || [], timeRange, (j) => j.created_at || j.posted_at),
    [jobs, timeRange]
  );

  // Core KPI metrics
  const totalApps = scopedApps.length;
  const sentApps = scopedApps.filter((a) => a.status === "sent").length;
  const pendingApps = scopedApps.filter((a) => a.status === "pending_approval").length;
  const failedApps = scopedApps.filter((a) =>
    ["failed", "expired", "needs_cv"].includes(a.status)
  ).length;
  const blockedApps = scopedApps.filter(
    (a) => a.channel === "blocked_portal" || a.status === "removed_blocked"
  ).length;

  const successRate =
    sentApps + failedApps > 0
      ? Math.round((sentApps / (sentApps + failedApps)) * 100)
      : sentApps > 0
      ? 100
      : 0;

  const estHoursSaved = ((sentApps * 9) / 60).toFixed(1);

  const avgMatch = useMemo(() => {
    const src = scopedJobs.length > 0 ? scopedJobs : jobs || [];
    if (!src.length) return 0;
    const sum = src.reduce((acc, j) => acc + Number(j?.match_score || 0), 0);
    return Math.round(sum / src.length);
  }, [scopedJobs, jobs]);

  // Match Score Distribution Tiers
  const matchTiers = useMemo(() => {
    const src = scopedJobs.length > 0 ? scopedJobs : jobs || [];
    const total = src.length;
    const c90 = src.filter((j) => Number(j?.match_score || 0) >= 90).length;
    const c80 = src.filter((j) => {
      const s = Number(j?.match_score || 0);
      return s >= 80 && s < 90;
    }).length;
    const c70 = src.filter((j) => {
      const s = Number(j?.match_score || 0);
      return s >= 70 && s < 80;
    }).length;
    const cLow = Math.max(0, total - c90 - c80 - c70);

    const pct = (n) => (total > 0 ? Math.round((n / total) * 100) : 0);
    return [
      { label: "90–100%", count: c90, pct: pct(c90), color: "#5B4CE6" },
      { label: "80–89%", count: c80, pct: pct(c80), color: "#7C6DF0" },
      { label: "70–79%", count: c70, pct: pct(c70), color: "#A5B4FC" },
      { label: "< 70%", count: cLow, pct: pct(cLow), color: "#DDD6FE" },
    ];
  }, [scopedJobs, jobs]);

  // Application Trends Chart Series (Applications vs Success Rate across buckets)
  const trendSeries = useMemo(() => {
    const bucketCount = timeRange === "7d" ? 7 : 8;
    const spanDays = timeRange === "7d" ? 7 : timeRange === "30d" ? 30 : 60;
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    const stepMs = (spanDays * 24 * 60 * 60 * 1000) / bucketCount;
    const startMs = now.getTime() - spanDays * 24 * 60 * 60 * 1000;

    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const bStart = startMs + i * stepMs;
      const bEnd = bStart + stepMs;
      const midDate = new Date(bEnd);
      return {
        label: midDate.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        start: bStart,
        end: bEnd,
        apps: 0,
        sent: 0,
        failed: 0,
      };
    });

    scopedApps.forEach((a) => {
      const ts = Date.parse(a.sent_at || a.created_at || "");
      const idx = Number.isFinite(ts)
        ? Math.max(0, Math.min(bucketCount - 1, Math.floor((ts - startMs) / stepMs)))
        : bucketCount - 1;
      buckets[idx].apps += 1;
      if (a.status === "sent") buckets[idx].sent += 1;
      if (["failed", "expired", "needs_cv"].includes(a.status)) buckets[idx].failed += 1;
    });

    const maxApps = Math.max(4, ...buckets.map((b) => b.apps));
    const points = buckets.map((b) => {
      const sr =
        b.sent + b.failed > 0
          ? Math.round((b.sent / (b.sent + b.failed)) * 100)
          : b.apps > 0
          ? 100
          : 0;
      return {
        ...b,
        successRate: sr,
        appsNorm: Math.round((b.apps / maxApps) * 100),
      };
    });

    return { points, maxApps };
  }, [scopedApps, timeRange]);

  // SVG coordinates for dual line chart (viewBox 540 x 175)
  const chartGeom = useMemo(() => {
    const pts = trendSeries.points;
    const w = 520;
    const h = 148;
    const padL = 28;
    const padR = 14;
    const padT = 16;
    const padB = 18;
    const step = pts.length > 1 ? (w - padL - padR) / (pts.length - 1) : 0;

    const mapped = pts.map((p, i) => {
      const x = padL + i * step;
      const yApps = h - padB - (p.appsNorm / 100) * (h - padT - padB);
      const ySr = h - padB - (p.successRate / 100) * (h - padT - padB);
      return { ...p, x, yApps, ySr };
    });

    const pathApps = mapped
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.yApps.toFixed(1)}`)
      .join(" ");
    const pathSr = mapped
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.ySr.toFixed(1)}`)
      .join(" ");
    const areaApps =
      mapped.length > 0
        ? `${pathApps} L ${mapped[mapped.length - 1].x.toFixed(1)} ${h - padB} L ${mapped[0].x.toFixed(1)} ${h - padB} Z`
        : "";

    return { mapped, pathApps, pathSr, areaApps };
  }, [trendSeries]);

  const activePointIdx =
    hoveredIdx !== null && chartGeom.mapped[hoveredIdx]
      ? hoveredIdx
      : chartGeom.mapped.length - 1;
  const activePoint = chartGeom.mapped[activePointIdx] || null;

  // Top Companies (from scoped Ease Apply apps, or fallback to matched jobs if 0 apps)
  const topCompanies = useMemo(() => {
    const useApps = scopedApps.length > 0;
    const map = new Map();
    const sourceList = useApps ? scopedApps : scopedJobs.length > 0 ? scopedJobs : jobs || [];

    sourceList.forEach((item) => {
      const comp = String(item?.company || "").trim();
      if (!comp) return;
      const cur = map.get(comp) || {
        company: comp,
        count: 0,
        sampleJob: item,
      };
      cur.count += 1;
      map.set(comp, cur);
    });

    const total = sourceList.length || 1;
    return {
      mode: useApps ? "applications" : "matched",
      rows: Array.from(map.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 5)
        .map((r) => ({
          ...r,
          pct: Math.max(4, Math.round((r.count / total) * 100)),
        })),
    };
  }, [scopedApps, scopedJobs, jobs]);

  // Skills Performance (from selected Ease Apply CV or active CV)
  const skillsPerf = useMemo(() => {
    const selId = overview?.settings?.selected_cv_id;
    const targetCv =
      cvs.find((c) => c.id === selId) || cvs.find((c) => c.is_active) || cvs[0] || null;
    if (!targetCv) return [];
    const cov = targetCv?.structured_profile?.skill_coverage;
    if (Array.isArray(cov) && cov.length > 0) {
      return cov.slice(0, 5).map((it) => ({
        name: it.name,
        score: Math.max(10, Math.min(100, Math.round(Number(it.score || 75)))),
      }));
    }
    return String(targetCv.extracted_skills || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5)
      .map((sk, idx) => ({
        name: sk,
        score: Math.max(66, 95 - idx * 4),
      }));
  }, [overview, cvs]);

  // Channel eligibility stats across discovered jobs (for Key Insights + Channel Readiness card)
  const jobChannelStats = useMemo(() => {
    let emailReady = 0;
    let formReady = 0;
    let blockedJobs = 0;
    (jobs || []).forEach((j) => {
      const elig = getJobApplyEligibility(j, cvs.length);
      if (elig.channel === "blocked_portal") blockedJobs += 1;
      else if (elig.channel === "gmail") emailReady += 1;
      else if (elig.can_auto_queue) formReady += 1;
    });
    return { emailReady, formReady, blockedJobs, eligibleTotal: emailReady + formReady };
  }, [jobs, cvs.length]);

  // Automated Key Insights
  const keyInsights = useMemo(() => {
    const list = [];
    if (totalApps > 0) {
      list.push(
        `Your Ease Apply success rate is ${successRate}% across ${totalApps} ${
          totalApps === 1 ? "application" : "applications"
        } (${sentApps} sent).`
      );
    } else {
      list.push(
        `Your average CV job match is ${avgMatch}% across ${jobs.length} discovered openings — ready to start queuing.`
      );
    }

    if (skillsPerf.length >= 2) {
      list.push(
        `${skillsPerf[0].name} and ${skillsPerf[1].name} are your highest-performing CV skills.`
      );
    } else if (skillsPerf.length === 1) {
      list.push(`${skillsPerf[0].name} is currently your top extracted CV skill.`);
    }

    if (topCompanies.rows.length > 0) {
      const topC = topCompanies.rows[0];
      list.push(
        topCompanies.mode === "applications"
          ? `${topC.company} is your #1 applied company (${topC.count} attempts).`
          : `${topC.company} leads your matched listings (${topC.count} roles).`
      );
    }

    const totalBlocked = blockedApps + jobChannelStats.blockedJobs;
    if (totalBlocked > 0) {
      list.push(
        `${totalBlocked} listing(s) are on blocked portals (Indeed/LinkedIn) — focus Ease Apply on your ${jobChannelStats.eligibleTotal} Email & Public Form jobs instead of retrying blocked portals.`
      );
    } else {
      list.push(
        `${jobChannelStats.eligibleTotal} jobs are eligible for Email or Form Ease Apply with zero blocked-portal stalls.`
      );
    }

    return list.slice(0, 4);
  }, [totalApps, successRate, sentApps, avgMatch, jobs.length, skillsPerf, topCompanies, blockedApps, jobChannelStats]);

  return (
    <section className="bg-white/85 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
      {/* ================= HEADER & TIME RANGE FILTER ================= */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <BarChart3 size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              Analytics
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Track your Ease Apply performance, match distribution, and top skill insights.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 shadow-2xs self-start sm:self-center">
          <Calendar size={14} className="text-[#5B4CE6] shrink-0" />
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            aria-label="Analytics timeframe"
            className="text-xs font-extrabold text-slate-800 bg-transparent outline-none cursor-pointer pr-1"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* ================= 4 KPI CARDS ================= */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Send size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Total Applications</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {totalApps}
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {usage.sent_today}/{usage.daily_cap} today
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Successful / Sent</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {sentApps}
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {successRate}% rate
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-violet-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Briefcase size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Pending / Active</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {pendingApps}
              </span>
              <span className="text-[10.5px] font-extrabold text-indigo-600">
                {stats?.saved_jobs ?? 0} saved
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-4 flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-sky-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Award size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-slate-500 truncate">Avg Match / Saved</p>
            <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                {avgMatch}%
              </span>
              <span className="text-[10.5px] font-extrabold text-emerald-600">
                {estHoursSaved}h saved
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ================= MIDDLE ROW: APPLICATION TRENDS + MATCH SCORE DISTRIBUTION ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Application Trends (8 cols) */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <TrendingUp size={16} className="text-[#5B4CE6]" /> Application Trends
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#5B4CE6]" /> Applications
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#A5B4FC]" /> Success Rate
              </span>
            </div>
          </div>

          {totalApps === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAF9FF] py-10 px-4 text-center space-y-1.5">
              <p className="text-sm font-bold text-slate-700">
                No application trend data for this timeframe yet
              </p>
              <p className="text-xs text-slate-500">
                Queue and approve jobs above to plot Applications vs. Success Rate over time.
              </p>
            </div>
          ) : (
            <div className="relative rounded-2xl bg-[#FAF9FF] border border-indigo-100/80 p-3 sm:p-4">
              {/* Interactive floating summary chip */}
              {activePoint && (
                <div className="mb-2 inline-flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-xl bg-white border border-indigo-100 shadow-2xs text-[11px]">
                  <span className="font-extrabold text-slate-800">{activePoint.label}</span>
                  <span className="inline-flex items-center gap-1 font-bold text-[#5B4CE6]">
                    <span className="w-2 h-2 rounded-full bg-[#5B4CE6]" />
                    Applications: {activePoint.apps}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-indigo-400">
                    <span className="w-2 h-2 rounded-full bg-[#A5B4FC]" />
                    Success Rate: {activePoint.successRate}%
                  </span>
                </div>
              )}

              <svg viewBox="0 0 520 156" className="w-full h-40 sm:h-44 overflow-visible">
                <defs>
                  <linearGradient id="eaTrendArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#5B4CE6" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#5B4CE6" stopOpacity="0.01" />
                  </linearGradient>
                </defs>
                {[0, 25, 50, 75, 100].map((tick) => {
                  const y = 130 - (tick / 100) * 114;
                  return (
                    <g key={tick}>
                      <line
                        x1="28"
                        y1={y}
                        x2="506"
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray={tick === 0 ? undefined : "3 3"}
                        strokeWidth="1"
                      />
                      <text
                        x="22"
                        y={y + 3}
                        textAnchor="end"
                        fill="#94A3B8"
                        fontSize="9"
                        fontWeight="700"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {chartGeom.areaApps && <path d={chartGeom.areaApps} fill="url(#eaTrendArea)" />}
                {chartGeom.pathSr && (
                  <path
                    d={chartGeom.pathSr}
                    fill="none"
                    stroke="#A5B4FC"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {chartGeom.pathApps && (
                  <path
                    d={chartGeom.pathApps}
                    fill="none"
                    stroke="#5B4CE6"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {chartGeom.mapped.map((pt, idx) => {
                  const isActive = idx === activePointIdx;
                  return (
                    <g
                      key={pt.label + idx}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onClick={() => setHoveredIdx(idx)}
                    >
                      <circle cx={pt.x} cy={pt.ySr} r={isActive ? 4 : 2.8} fill="#A5B4FC" />
                      <circle
                        cx={pt.x}
                        cy={pt.yApps}
                        r={isActive ? 5.5 : 3.5}
                        fill={isActive ? "#FFFFFF" : "#5B4CE6"}
                        stroke="#5B4CE6"
                        strokeWidth={isActive ? 2.5 : 1.5}
                      />
                    </g>
                  );
                })}
              </svg>

              <div className="flex items-center justify-between text-[10px] font-semibold text-slate-400 pl-6 pr-2 pt-1">
                {chartGeom.mapped
                  .filter((_, i, arr) => i === 0 || i === Math.floor(arr.length / 2) || i === arr.length - 1)
                  .map((pt, i) => (
                    <span key={i}>{pt.label}</span>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Match Score Distribution Donut (4 cols) */}
        <div className="xl:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col justify-between gap-4 min-w-0">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Target size={16} className="text-[#5B4CE6]" /> Match Score Distribution
          </h3>

          <div className="flex flex-col sm:flex-row xl:flex-row items-center justify-center gap-5 my-auto">
            <MatchDonutRing avgMatch={avgMatch} tiers={matchTiers} />

            <div className="w-full sm:w-auto flex-1 space-y-2.5 min-w-[130px]">
              {matchTiers.map((t) => (
                <div key={t.label} className="flex items-center justify-between gap-3 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: t.color }}
                    />
                    {t.label}
                  </span>
                  <span className="font-extrabold text-slate-900 tabular-nums">{t.pct}%</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-400 text-center">
            Based on {scopedJobs.length || jobs.length} discovered job{(scopedJobs.length || jobs.length) === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      {/* ================= LOWER ROW: TOP COMPANIES + SKILLS PERFORMANCE + KEY INSIGHTS ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* 1. Top Companies */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Building2 size={16} className="text-[#5B4CE6]" /> Top Companies
            </h3>
            {onGoToJobs && (
              <button
                type="button"
                onClick={onGoToJobs}
                className="text-xs font-bold text-[#5B4CE6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                View All <ArrowRight size={12} />
              </button>
            )}
          </div>

          {topCompanies.rows.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-6 text-center">
              No company application data yet.
            </p>
          ) : (
            <div className="space-y-3">
              {topCompanies.rows.map((row) => (
                <div key={row.company} className="flex items-center gap-2.5">
                  <CompanyLogoAvatar
                    job={{
                      id: row.sampleJob?.job_id || row.sampleJob?.id,
                      company: row.company,
                      apply_url: row.sampleJob?.apply_url || row.sampleJob?.normalized_url,
                    }}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-slate-900 truncate">
                        {row.company}
                      </p>
                      <span className="text-[11px] font-extrabold text-slate-700 tabular-nums shrink-0">
                        {row.pct}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#7C6DF0]"
                          style={{ width: `${Math.max(10, Math.min(100, row.pct))}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        {row.count} {topCompanies.mode === "applications" ? "apps" : "jobs"}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. Skills Performance */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Star size={16} className="text-[#5B4CE6]" /> Skills Performance
            </h3>
            {onGoToCVs && (
              <button
                type="button"
                onClick={onGoToCVs}
                className="text-xs font-bold text-[#5B4CE6] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                View Details <ArrowRight size={12} />
              </button>
            )}
          </div>

          {skillsPerf.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-6 text-center">
              Upload or re-analyze a CV to see skill performance bars.
            </p>
          ) : (
            <div className="space-y-3 my-auto">
              {skillsPerf.map((sk) => (
                <div key={sk.name} className="grid grid-cols-12 items-center gap-2">
                  <span
                    className="col-span-5 text-xs font-bold text-slate-800 truncate"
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

        {/* 3. Key Insights (Lavender Card matching screenshot) */}
        <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-[#EDE9FE]/85 via-[#F5F3FF] to-[#EEF2FF] border border-[#DDD6FE] p-5 flex flex-col justify-between gap-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Lightbulb size={16} className="text-[#5B4CE6]" /> Key Insights
            </h3>
            <div className="w-9 h-9 rounded-xl bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shadow-2xs shrink-0">
              <Bot size={18} />
            </div>
          </div>

          <ul className="space-y-2.5">
            {keyInsights.map((tip, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                <CheckCircle2 size={14} className="text-[#5B4CE6] shrink-0 mt-0.5" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* ================= BOTTOM SUMMARY STRIP + CHANNEL READINESS CARD ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Performance Summary (8 cols) */}
        <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3.5 min-w-0">
          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
            <BarChart3 size={16} className="text-[#5B4CE6]" /> Performance Summary
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#F8FAFF] border border-indigo-100 p-3.5 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                <Target size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-black text-slate-900 tabular-nums">
                    {successRate}%
                  </span>
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                    Sent
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500">Success Rate</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFF] border border-indigo-100 p-3.5 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-violet-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                <Clock size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-black text-slate-900 tabular-nums">
                    {estHoursSaved} hrs
                  </span>
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-50 text-[#5B4CE6]">
                    Auto
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500">Time Saved</p>
              </div>
            </div>

            <div className="rounded-xl bg-[#F8FAFF] border border-indigo-100 p-3.5 flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Briefcase size={18} />
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-xl font-black text-slate-900 tabular-nums">
                    {pendingApps}
                  </span>
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800">
                    {usage.remaining_today} cap left
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-slate-500">Active Queue</p>
              </div>
            </div>
          </div>
        </div>

        {/* Secondary Channel Readiness Card (4 cols — clean utility, zero Pro upsells) */}
        <div className="xl:col-span-4 rounded-2xl bg-gradient-to-br from-[#EEF2FF] via-[#F5F3FF] to-[#E0F2FE]/60 border border-[#DDD6FE] p-5 flex flex-col justify-between gap-3.5 min-w-0">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shrink-0 shadow-2xs">
              <Rocket size={18} />
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-extrabold text-slate-900">Smart Channel Readiness</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>{jobChannelStats.emailReady}</strong> Email Apply &amp;{" "}
                <strong>{jobChannelStats.formReady}</strong> Form/Playwright jobs ready now (
                {jobChannelStats.blockedJobs} blocked on Indeed/LinkedIn).
              </p>
            </div>
          </div>
          {onGoToJobs && (
            <button
              type="button"
              onClick={onGoToJobs}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              Browse Eligible Jobs <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
