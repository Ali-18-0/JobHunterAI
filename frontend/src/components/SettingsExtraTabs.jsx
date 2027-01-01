import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Check,
  CheckCircle2,
  Cpu,
  FileText,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Play,
  Plus,
  Puzzle,
  Radar,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  X,
  Zap,
} from "lucide-react";
import { selectEaseApplyCV, updateEaseApplySettings } from "../api";

const JOB_TYPE_TAGS = ["Full-time", "Internship", "Part-time", "Contract", "Remote"];
const QUICK_LOCATION_CHIPS = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Remote",
  "Overall Pakistan",
];
const MATCH_SCORE_OPTIONS = [50, 60, 70, 75, 80, 85, 90];

function RoyalToggle({ checked, disabled = false, loading = false, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={ariaLabel}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? "bg-[#0B4F35]" : "bg-slate-300"
      }`}
    >
      <span
        className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? "translate-x-5.5" : "translate-x-1"
        }`}
      />
    </button>
  );
}

function StatusBadge({ status }) {
  if (!status) return null;
  if (status.type === "loading") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B4F35] bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
        <RefreshCw size={12} className="animate-spin" />
        {status.text}
      </span>
    );
  }
  if (status.type === "error") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-full">
        <AlertTriangle size={12} />
        {status.text}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
      <CheckCircle2 size={12} />
      {status.text}
    </span>
  );
}

/* ============================================================================
   1. AUTO APPLY SETTINGS SUB-TAB
============================================================================ */
export function AutoApplySettingsTab({
  onNavigateTab,
  onRegisterUnsavedGuard,
}) {
  useEffect(() => {
    onRegisterUnsavedGuard?.(null);
    return () => onRegisterUnsavedGuard?.(null);
  }, []);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
          <Lock size={26} />
        </div>
        <div className="space-y-1.5 max-w-md mx-auto">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase bg-amber-50 text-amber-800 border border-amber-200">
            <Lock size={11} /> Currently Locked
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
            Auto Apply Settings — Working in Process, Coming Soon
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Auto Apply / Ease Apply options are currently locked while we finalize automated submissions. You can continue scanning jobs, checking ATS scores, and applying manually from the Job List.
          </p>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-xs font-extrabold cursor-not-allowed"
          >
            <Lock size={13} />
            <span>Working in Process — Coming Soon</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab?.("jobs")}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-extrabold transition cursor-pointer"
          >
            <span>Open Job List</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   LEGACY UNLOCKED AUTO APPLY IMPLEMENTATION (KEPT FOR FUTURE RE-ENABLE)
============================================================================ */
export function _AutoApplySettingsTabUnlocked({
  user,
  settings,
  cvs = [],
  eaState,
  setEaState,
  eaLoading = false,
  localPrefs,
  setLocalPrefs,
  defaultJobType = "",
  onChangeDefaultJobType,
  onPatchSettings,
  onNavigateTab,
  onRegisterUnsavedGuard,
  showToast,
}) {
  const ea = eaState?.settings || {};
  const hasNoCV = cvs.length === 0;
  const activeBlock = settings?.active_filter_block === "non_it" ? "non_it" : "it";
  const backendCity =
    activeBlock === "non_it" ? settings?.non_it_city || "Karachi" : settings?.it_city || "Karachi";

  const [enabled, setEnabled] = useState(Boolean(ea.enabled));
  const [useUserEmail, setUseUserEmail] = useState(Boolean(ea.use_user_email_enabled));
  const [selectedCvId, setSelectedCvId] = useState(ea.selected_cv_id || (cvs.length === 1 ? cvs[0].id : ""));
  const [mode, setMode] = useState(ea.mode === "auto" ? "auto" : "approval");
  const [dailyCap, setDailyCap] = useState(Number(ea.daily_cap ?? 10) || 10);
  const [playwrightEnabled, setPlaywrightEnabled] = useState(Boolean(ea.playwright_fallback_enabled));
  const [minMatchScore, setMinMatchScore] = useState(Number(settings?.min_match_score ?? 0) || 75);
  const [targetLocations, setTargetLocations] = useState(() => {
    const saved = Array.isArray(localPrefs?.autoApplyLocations) && localPrefs.autoApplyLocations.length > 0
      ? localPrefs.autoApplyLocations
      : [backendCity];
    return Array.from(new Set(saved.filter(Boolean)));
  });
  const [newLocInput, setNewLocInput] = useState("");
  const [selectedJobTypes, setSelectedJobTypes] = useState(() => {
    if (Array.isArray(localPrefs?.autoApplyJobTypes) && localPrefs.autoApplyJobTypes.length > 0) {
      return localPrefs.autoApplyJobTypes;
    }
    return defaultJobType ? [defaultJobType] : ["Full-time", "Internship"];
  });
  const [excludedKeywords, setExcludedKeywords] = useState(localPrefs?.excludeKeywords || "");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  // Sync draft form whenever backend Ease Apply state arrives
  useEffect(() => {
    if (!eaState?.settings) return;
    const s = eaState.settings;
    setEnabled(Boolean(s.enabled));
    setUseUserEmail(Boolean(s.use_user_email_enabled));
    setSelectedCvId(s.selected_cv_id || (cvs.length === 1 ? cvs[0].id : ""));
    setMode(s.mode === "auto" ? "auto" : "approval");
    setDailyCap(Number(s.daily_cap ?? 10) || 10);
    setPlaywrightEnabled(Boolean(s.playwright_fallback_enabled));
  }, [eaState, cvs.length]);

  useEffect(() => {
    if (settings && typeof settings.min_match_score === "number" && settings.min_match_score > 0) {
      setMinMatchScore(settings.min_match_score);
    }
  }, [settings?.min_match_score]);

  const needsMultiCvChoice = cvs.length > 1 && !selectedCvId;

  const toggleLocationChip = (city) => {
    setTargetLocations((prev) => {
      if (prev.includes(city)) {
        return prev.length > 1 ? prev.filter((c) => c !== city) : prev;
      }
      return [...prev, city];
    });
  };

  const handleAddCustomLocation = (e) => {
    e?.preventDefault?.();
    const cleaned = newLocInput.trim();
    if (!cleaned) return;
    setTargetLocations((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setNewLocInput("");
  };

  const toggleJobType = (tag) => {
    setSelectedJobTypes((prev) =>
      prev.includes(tag) ? (prev.length > 1 ? prev.filter((t) => t !== tag) : prev) : [...prev, tag]
    );
  };

  const handleSaveAutoApply = async (e) => {
    e?.preventDefault?.();
    if (hasNoCV && enabled) {
      const msg = "You cannot enable Ease Apply because no CV is uploaded. Please upload a CV first.";
      setStatus({ type: "error", text: msg });
      showToast?.("error", msg);
      return;
    }
    if (needsMultiCvChoice && enabled) {
      const msg = "Please select a Target CV before enabling Auto Apply.";
      setStatus({ type: "error", text: msg });
      showToast?.("error", msg);
      return;
    }

    setSaving(true);
    setStatus({ type: "loading", text: "Saving Auto Apply settings..." });
    try {
      if (selectedCvId && Number(selectedCvId) !== Number(ea.selected_cv_id || 0)) {
        await selectEaseApplyCV(Number(selectedCvId));
      }

      const eaRes = await updateEaseApplySettings({
        enabled: hasNoCV ? false : Boolean(enabled),
        use_user_email_enabled: Boolean(useUserEmail),
        selected_cv_id: selectedCvId ? Number(selectedCvId) : null,
        mode,
        daily_cap: Math.max(1, Math.min(25, Number(dailyCap) || 10)),
        playwright_fallback_enabled: Boolean(playwrightEnabled),
      });
      setEaState?.((prev) => ({
        ...(prev || {}),
        ...(eaRes || {}),
        settings: eaRes?.settings || {
          ...(prev?.settings || {}),
          enabled: hasNoCV ? false : Boolean(enabled),
          use_user_email_enabled: Boolean(useUserEmail),
          selected_cv_id: selectedCvId ? Number(selectedCvId) : null,
          mode,
          daily_cap: Math.max(1, Math.min(25, Number(dailyCap) || 10)),
          playwright_fallback_enabled: Boolean(playwrightEnabled),
        },
      }));

      // Sync min_match_score & primary city to backend AppSettings
      const primaryLoc = targetLocations[0] || backendCity;
      const settingsPatch = { min_match_score: Number(minMatchScore) };
      if (primaryLoc && primaryLoc !== "Remote") {
        if (activeBlock === "non_it") settingsPatch.non_it_city = primaryLoc;
        else settingsPatch.it_city = primaryLoc;
      }
      if (onPatchSettings) {
        await onPatchSettings(settingsPatch);
      }

      // Persist multi-locations, job types, and excluded keywords locally
      setLocalPrefs?.((prev) => ({
        ...prev,
        autoApplyLocations: targetLocations,
        autoApplyJobTypes: selectedJobTypes,
        excludeKeywords: excludedKeywords.trim(),
      }));

      if (selectedJobTypes.length === 1) {
        const lower = selectedJobTypes[0].toLowerCase();
        if (["full-time", "internship", "part-time", "contract"].includes(lower)) {
          onChangeDefaultJobType?.(lower);
        }
      }

      setStatus({ type: "success", text: "Auto Apply settings saved." });
      showToast?.("success", "Auto Apply settings saved successfully.");
      return true;
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to save Auto Apply settings.";
      setStatus({ type: "error", text: msg });
      showToast?.("error", msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const initialAutoLocs = useMemo(() => {
    const saved =
      Array.isArray(localPrefs?.autoApplyLocations) && localPrefs.autoApplyLocations.length > 0
        ? localPrefs.autoApplyLocations
        : [backendCity];
    return Array.from(new Set(saved.filter(Boolean)));
  }, [localPrefs?.autoApplyLocations, backendCity]);

  const initialAutoTypes = useMemo(() => {
    if (Array.isArray(localPrefs?.autoApplyJobTypes) && localPrefs.autoApplyJobTypes.length > 0) {
      return localPrefs.autoApplyJobTypes;
    }
    return defaultJobType ? [defaultJobType] : ["Full-time", "Internship"];
  }, [localPrefs?.autoApplyJobTypes, defaultJobType]);

  const isDirty = useMemo(() => {
    if (eaLoading) return false;
    const savedCv = ea.selected_cv_id || (cvs.length === 1 ? cvs[0].id : "");
    const savedMatch = Number(settings?.min_match_score ?? 0) || 75;
    return (
      Boolean(enabled) !== Boolean(ea.enabled) ||
      Boolean(useUserEmail) !== Boolean(ea.use_user_email_enabled) ||
      String(selectedCvId || "") !== String(savedCv || "") ||
      mode !== (ea.mode === "auto" ? "auto" : "approval") ||
      Number(dailyCap) !== (Number(ea.daily_cap ?? 10) || 10) ||
      Boolean(playwrightEnabled) !== Boolean(ea.playwright_fallback_enabled) ||
      Number(minMatchScore) !== savedMatch ||
      JSON.stringify(targetLocations) !== JSON.stringify(initialAutoLocs) ||
      JSON.stringify(selectedJobTypes) !== JSON.stringify(initialAutoTypes) ||
      excludedKeywords.trim() !== String(localPrefs?.excludeKeywords || "").trim()
    );
  }, [
    eaLoading,
    enabled,
    useUserEmail,
    selectedCvId,
    mode,
    dailyCap,
    playwrightEnabled,
    minMatchScore,
    targetLocations,
    selectedJobTypes,
    excludedKeywords,
    ea,
    cvs,
    settings?.min_match_score,
    initialAutoLocs,
    initialAutoTypes,
    localPrefs?.excludeKeywords,
  ]);

  const handleDiscardAutoApply = () => {
    setEnabled(Boolean(ea.enabled));
    setUseUserEmail(Boolean(ea.use_user_email_enabled));
    setSelectedCvId(ea.selected_cv_id || (cvs.length === 1 ? cvs[0].id : ""));
    setMode(ea.mode === "auto" ? "auto" : "approval");
    setDailyCap(Number(ea.daily_cap ?? 10) || 10);
    setPlaywrightEnabled(Boolean(ea.playwright_fallback_enabled));
    setMinMatchScore(Number(settings?.min_match_score ?? 0) || 75);
    setTargetLocations(initialAutoLocs);
    setSelectedJobTypes(initialAutoTypes);
    setExcludedKeywords(localPrefs?.excludeKeywords || "");
    setStatus(null);
  };

  useEffect(() => {
    onRegisterUnsavedGuard?.({
      dirty: isDirty,
      sectionLabel: "Auto Apply Settings",
      save: () => handleSaveAutoApply(),
      discard: handleDiscardAutoApply,
    });
    return () => onRegisterUnsavedGuard?.(null);
  });

  return (
    <form onSubmit={handleSaveAutoApply} className="space-y-4">
      {/* MASTER ENABLE BANNER */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#0B4F35] text-white flex items-center justify-center shrink-0 shadow-xs">
            <Zap size={20} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Ease Apply Automation
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                  hasNoCV
                    ? "bg-amber-50 text-amber-800 border-amber-200"
                    : enabled
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                {hasNoCV ? "CV Required" : enabled ? "Active" : "Paused"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Control automated applications while respecting CV gating, email consent, 4-retry caps, and blocked portals.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-bold text-slate-700">
            {enabled ? "Enabled" : "Disabled"}
          </span>
          <RoyalToggle
            checked={enabled && !hasNoCV}
            disabled={eaLoading || saving || hasNoCV}
            ariaLabel="Enable Auto Apply"
            onChange={(next) => {
              setEnabled(next);
              setStatus(null);
            }}
          />
        </div>
      </div>

      {/* CV SECURITY GATE WARNING */}
      {hasNoCV && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-900">
            <Lock size={16} className="text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold">CV Security Gate Active — Upload Required</p>
              <p className="text-xs text-amber-800 mt-0.5">
                You cannot access or enable Auto Apply because no CV is uploaded. Please upload a PDF or DOCX CV first.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab?.("cvs")}
            className="px-4 py-2 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-extrabold transition cursor-pointer shrink-0 self-start sm:self-center"
          >
            Upload CV →
          </button>
        </div>
      )}

      {/* MAIN 2-COLUMN CONFIGURATION GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT (7 COLS): CORE CONTROLS & TARGET FILTERS */}
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* Core Automation & Apply Mode Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileText size={16} className="text-[#0B4F35]" />
              Target CV, Mode &amp; Limits
            </h3>

            {/* Target CV Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Target CV for Auto Apply {cvs.length > 1 && <span className="text-amber-700">(Selection Required)</span>}
              </label>
              <select
                value={selectedCvId}
                disabled={hasNoCV || eaLoading}
                onChange={(e) => setSelectedCvId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#0B4F35] disabled:opacity-60"
              >
                {hasNoCV ? (
                  <option value="">No CV uploaded — upload a CV first</option>
                ) : (
                  <>
                    {cvs.length > 1 && <option value="">Choose which CV to attach...</option>}
                    {cvs.map((cv) => (
                      <option key={cv.id} value={cv.id}>
                        {cv.name || cv.filename} {cv.is_active ? "(Active CV)" : ""}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            {/* Apply Mode Selector */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-700">Apply Mode</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  {
                    id: "approval",
                    title: "Approval First",
                    desc: "Recommended — queues matched jobs so you approve before sending.",
                  },
                  {
                    id: "auto",
                    title: "Fully Automated",
                    desc: "Sends eligible email/form applications automatically up to your daily cap.",
                  },
                ].map((opt) => {
                  const active = mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={hasNoCV}
                      onClick={() => setMode(opt.id)}
                      className={`p-3.5 rounded-xl border-2 text-left transition cursor-pointer disabled:opacity-50 ${
                        active
                          ? "border-[#0B4F35] bg-emerald-50/70"
                          : "border-slate-200 bg-slate-50/60 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                          {opt.title}
                        </span>
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center ${
                            active ? "bg-[#0B4F35] text-white" : "border border-slate-400"
                          }`}
                        >
                          {active && <Check size={10} strokeWidth={3} />}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minimum Match Score & Daily Cap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Target size={13} className="text-[#0B4F35]" />
                  Minimum Match Score
                </label>
                <select
                  value={MATCH_SCORE_OPTIONS.includes(Number(minMatchScore)) ? Number(minMatchScore) : 75}
                  onChange={(e) => setMinMatchScore(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#0B4F35]"
                >
                  {MATCH_SCORE_OPTIONS.map((score) => (
                    <option key={score} value={score}>
                      {score}% or higher
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span>Daily Application Cap</span>
                  <span className="font-mono text-[#0B4F35]">{dailyCap} / day</span>
                </label>
                <input
                  type="range"
                  min={1}
                  max={25}
                  value={dailyCap}
                  disabled={hasNoCV}
                  onChange={(e) => setDailyCap(Number(e.target.value))}
                  className="w-full accent-[#0B4F35] cursor-pointer mt-2"
                />
              </div>
            </div>

            {/* Email Consent & Playwright Toggles */}
            <div className="divide-y divide-slate-100 pt-1">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    Authorize Sending From My Email
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Required before Ease Apply can dispatch recruiter email applications ({user?.email}).
                  </p>
                </div>
                <RoyalToggle
                  checked={useUserEmail}
                  disabled={hasNoCV || saving}
                  ariaLabel="Authorize sending applications using user email"
                  onChange={setUseUserEmail}
                />
              </div>

              <div className="pt-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">
                    Playwright ATS Form Fallback
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Use headless browser submission on supported ATS forms when direct email is unavailable.
                  </p>
                </div>
                <RoyalToggle
                  checked={playwrightEnabled}
                  disabled={hasNoCV || saving}
                  ariaLabel="Toggle Playwright ATS form fallback"
                  onChange={setPlaywrightEnabled}
                />
              </div>
            </div>
          </div>

          {/* Target Locations, Job Types & Excluded Keywords Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <MapPin size={16} className="text-[#0B4F35]" />
              Target Locations, Job Types &amp; Exclusions
            </h3>

            {/* Target Locations Chips */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Target Locations</p>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...QUICK_LOCATION_CHIPS, ...targetLocations])).map((loc) => {
                  const active = targetLocations.includes(loc);
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => toggleLocationChip(loc)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        active
                          ? "bg-[#0B4F35] text-white border-[#0B4F35]"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                    >
                      {active && <Check size={11} strokeWidth={3} />}
                      <span>{loc}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Add custom city (e.g. Faisalabad)..."
                  value={newLocInput}
                  onChange={(e) => setNewLocInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomLocation();
                    }
                  }}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 bg-white focus:outline-none focus:border-[#0B4F35]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomLocation}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                >
                  <Plus size={13} /> Add
                </button>
              </div>
            </div>

            {/* Job Types Tags */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Preferred Job Types</p>
              <div className="flex flex-wrap gap-1.5">
                {JOB_TYPE_TAGS.map((tag) => {
                  const active = selectedJobTypes.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleJobType(tag)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        active
                          ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {active && <Check size={11} strokeWidth={3} />}
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Excluded Keywords */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Excluded Keywords (comma-separated)
              </label>
              <input
                type="text"
                placeholder="e.g. unpaid, cold calling, commission only"
                value={excludedKeywords}
                onChange={(e) => setExcludedKeywords(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 bg-white focus:outline-none focus:border-[#0B4F35]"
              />
            </div>
          </div>
        </div>

        {/* RIGHT (5 COLS): SAFETY GUARDS + SAVE PANEL */}
        <div className="xl:col-span-5 space-y-4 min-w-0">
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3.5">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
              <ShieldCheck size={17} className="text-[#0B4F35]" />
              Built-In Safety Guards
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 font-semibold">CV Security Gate</span>
                <span
                  className={`font-extrabold ${
                    hasNoCV ? "text-amber-700" : "text-emerald-700"
                  }`}
                >
                  {hasNoCV ? "Locked (0 CVs)" : `${cvs.length} CV Ready`}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 font-semibold">Hard Retry Limit</span>
                <span className="font-extrabold text-slate-900">Max 4 Attempts</span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 font-semibold">Indeed &amp; LinkedIn</span>
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-[11px]">
                  Blocked (Manual Only)
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-slate-600 font-semibold">Duplicate Protection</span>
                <span className="font-extrabold text-emerald-700">Active (URL Dedup)</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.("ease-apply")}
              className="w-full py-2.5 px-3.5 rounded-xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 text-xs font-extrabold text-slate-700 hover:text-[#0B4F35] transition cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <span>Open Ease Apply Queue</span>
              <ArrowRight size={13} />
            </button>
          </div>

          {/* Save Box */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-600">
                Persist changes to your JobHunter AI backend
              </p>
              <StatusBadge status={status} />
            </div>
            <button
              type="submit"
              disabled={saving || eaLoading}
              className="save-gradient-btn w-full py-3 px-4 rounded-xl text-white text-xs sm:text-sm font-extrabold border border-white/25 transition cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <RefreshCw size={15} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={15} />
                  <span>Save Auto Apply Settings</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}

/* ============================================================================
   2. NOTIFICATIONS SUB-TAB
============================================================================ */
export function NotificationsSettingsTab({
  settings,
  waAvailability = { available: true },
  localPrefs,
  setLocalPrefs,
  onPatchSettings,
  onNavigateTab,
  onRegisterUnsavedGuard,
  showToast,
}) {
  const [newJobMatches, setNewJobMatches] = useState(
    Boolean(settings?.email_enabled && (localPrefs?.notifJobMatches ?? true))
  );
  const [appStatusUpdates, setAppStatusUpdates] = useState(
    Boolean(localPrefs?.notifAppUpdates ?? true)
  );
  const [interviewInvites, setInterviewInvites] = useState(
    Boolean(localPrefs?.notifInterviews ?? true)
  );
  const [whatsappDigests, setWhatsappDigests] = useState(
    Boolean(settings?.whatsapp_alerts_enabled)
  );
  const [weeklyReport, setWeeklyReport] = useState(
    Boolean(localPrefs?.notifWeeklyReports ?? true)
  );
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    setWhatsappDigests(Boolean(settings?.whatsapp_alerts_enabled));
    setNewJobMatches(Boolean(settings?.email_enabled && (localPrefs?.notifJobMatches ?? true)));
  }, [settings?.email_enabled, settings?.whatsapp_alerts_enabled]);

  const hasWaNumber = Boolean((settings?.whatsapp_number || "").trim());
  const isWaLocked = !waAvailability.available;

  const activeEmailCount = useMemo(() => {
    const slots = settings?.recipient_email_slots;
    if (Array.isArray(slots) && slots.length > 0) {
      return slots.filter((s) => s?.email && s?.enabled !== false).length;
    }
    return (settings?.recipient_emails || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean).length || 1;
  }, [settings]);

  const handleSaveNotifications = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    setStatus({ type: "loading", text: "Saving notification preferences..." });
    try {
      const patch = { email_enabled: Boolean(newJobMatches) };
      if (!isWaLocked && hasWaNumber) {
        patch.whatsapp_alerts_enabled = Boolean(whatsappDigests);
      }
      if (onPatchSettings) {
        await onPatchSettings(patch);
      }

      setLocalPrefs?.((prev) => ({
        ...prev,
        notifJobMatches: Boolean(newJobMatches),
        notifAppUpdates: Boolean(appStatusUpdates),
        notifInterviews: Boolean(interviewInvites),
        notifWeeklyReports: Boolean(weeklyReport),
      }));

      setStatus({ type: "success", text: "Notification preferences saved." });
      showToast?.("success", "Notification preferences updated.");
      return true;
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to save notification settings.";
      setStatus({ type: "error", text: msg });
      showToast?.("error", msg);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const isNotifDirty = useMemo(() => {
    const savedNewJob = Boolean(settings?.email_enabled && (localPrefs?.notifJobMatches ?? true));
    const savedAppUpd = Boolean(localPrefs?.notifAppUpdates ?? true);
    const savedInterv = Boolean(localPrefs?.notifInterviews ?? true);
    const savedWa = Boolean(settings?.whatsapp_alerts_enabled);
    const savedWeekly = Boolean(localPrefs?.notifWeeklyReports ?? true);
    return (
      newJobMatches !== savedNewJob ||
      appStatusUpdates !== savedAppUpd ||
      interviewInvites !== savedInterv ||
      (!isWaLocked && hasWaNumber && whatsappDigests !== savedWa) ||
      weeklyReport !== savedWeekly
    );
  }, [
    newJobMatches,
    appStatusUpdates,
    interviewInvites,
    whatsappDigests,
    weeklyReport,
    settings?.email_enabled,
    settings?.whatsapp_alerts_enabled,
    localPrefs?.notifJobMatches,
    localPrefs?.notifAppUpdates,
    localPrefs?.notifInterviews,
    localPrefs?.notifWeeklyReports,
    isWaLocked,
    hasWaNumber,
  ]);

  const handleDiscardNotifications = () => {
    setNewJobMatches(Boolean(settings?.email_enabled && (localPrefs?.notifJobMatches ?? true)));
    setAppStatusUpdates(Boolean(localPrefs?.notifAppUpdates ?? true));
    setInterviewInvites(Boolean(localPrefs?.notifInterviews ?? true));
    setWhatsappDigests(Boolean(settings?.whatsapp_alerts_enabled));
    setWeeklyReport(Boolean(localPrefs?.notifWeeklyReports ?? true));
    setStatus(null);
  };

  useEffect(() => {
    onRegisterUnsavedGuard?.({
      dirty: isNotifDirty,
      sectionLabel: "Notifications",
      save: () => handleSaveNotifications(),
      discard: handleDiscardNotifications,
    });
    return () => onRegisterUnsavedGuard?.(null);
  });

  return (
    <form onSubmit={handleSaveNotifications} className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0B4F35] text-white flex items-center justify-center shrink-0">
              <Bell size={18} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Alert &amp; Digest Preferences
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Choose which career alerts and daily digests JobHunter AI sends you.
              </p>
            </div>
          </div>
          <StatusBadge status={status} />
        </div>

        <div className="divide-y divide-slate-100">
          {/* 1. New Job Matches */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Sparkles size={17} className="text-[#0B4F35] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900">New Job Matches</p>
                <p className="text-xs text-slate-500">
                  Email digests whenever scans find roles matching your CV ({activeEmailCount} active email slot{activeEmailCount === 1 ? "" : "s"}).
                </p>
              </div>
            </div>
            <RoyalToggle
              checked={newJobMatches}
              disabled={saving}
              ariaLabel="Toggle New Job Matches"
              onChange={(v) => {
                setNewJobMatches(v);
                setStatus(null);
              }}
            />
          </div>

          {/* 2. Application Status Updates */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <FileText size={17} className="text-[#0B4F35] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Application Status Updates
                </p>
                <p className="text-xs text-slate-500">
                  Get notified in your Inbox when Ease Apply submissions succeed or need approval.
                </p>
              </div>
            </div>
            <RoyalToggle
              checked={appStatusUpdates}
              disabled={saving}
              ariaLabel="Toggle Application Status Updates"
              onChange={(v) => {
                setAppStatusUpdates(v);
                setStatus(null);
              }}
            />
          </div>

          {/* 3. Interview Invitations */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <Mail size={17} className="text-[#0B4F35] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Interview Invitations
                </p>
                <p className="text-xs text-slate-500">
                  Priority notifications for recruiter replies and interview scheduling updates.
                </p>
              </div>
            </div>
            <RoyalToggle
              checked={interviewInvites}
              disabled={saving}
              ariaLabel="Toggle Interview Invitations"
              onChange={(v) => {
                setInterviewInvites(v);
                setStatus(null);
              }}
            />
          </div>

          {/* 4. WhatsApp Daily Digests */}
          <div className="py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <MessageCircle size={17} className="text-emerald-600 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                    WhatsApp Daily Digests
                  </p>
                  {isWaLocked ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                      <Lock size={9} /> Currently unavailable
                    </span>
                  ) : !hasWaNumber ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                      Number not linked
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {settings?.whatsapp_daily_used ?? 0}/{settings?.whatsapp_daily_limit ?? 4} today
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {isWaLocked
                    ? "WhatsApp service is temporarily offline; your saved number and preference remain preserved."
                    : hasWaNumber
                    ? "Up to 4 clean WhatsApp job digests per day (resets at 12:00 AM PKT)."
                    : "Link your WhatsApp number in Email & WhatsApp Alerts to enable WhatsApp digests."}
                </p>
              </div>
            </div>
            <RoyalToggle
              checked={whatsappDigests}
              disabled={saving || isWaLocked || !hasWaNumber}
              ariaLabel="Toggle WhatsApp Daily Digests"
              onChange={(v) => {
                setWhatsappDigests(v);
                setStatus(null);
              }}
            />
          </div>

          {/* 5. Weekly Performance Report */}
          <div className="pt-3.5 flex items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <BarChart3 size={17} className="text-[#0B4F35] mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Weekly Performance Report
                </p>
                <p className="text-xs text-slate-500">
                  Summary of total jobs scanned, average match score, and application progress.
                </p>
              </div>
            </div>
            <RoyalToggle
              checked={weeklyReport}
              disabled={saving}
              ariaLabel="Toggle Weekly Performance Report"
              onChange={(v) => {
                setWeeklyReport(v);
                setStatus(null);
              }}
            />
          </div>
        </div>
      </div>

      {/* BOTTOM ACTION BAR */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab?.("email")}
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B4F35] hover:underline cursor-pointer"
        >
          <span>Manage 5 Email Slots &amp; WhatsApp Number</span>
          <ArrowRight size={13} />
        </button>

        <button
          type="submit"
          disabled={saving}
          className="save-gradient-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-extrabold border border-white/25 transition cursor-pointer disabled:opacity-60"
        >
          {saving ? (
            <>
              <RefreshCw size={14} className="animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save size={14} />
              <span>Save Notifications</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}

/* ============================================================================
   3. INTEGRATIONS SUB-TAB
============================================================================ */
export function IntegrationsSettingsTab({
  user,
  settings,
  waAvailability = { available: true },
  onNavigateTab,
}) {
  const [manageDrawerOpen, setManageDrawerOpen] = useState(false);

  const waLinkedNumber = (settings?.whatsapp_number || "").trim();
  const waConnected = Boolean(waAvailability.available && waLinkedNumber && settings?.whatsapp_alerts_enabled);
  const waOffline = !waAvailability.available;

  const llmProvider = (settings?.ai_provider || "groq").toLowerCase();
  const llmEnabled = Boolean(settings?.ai_enabled);
  const llmHasKey = Boolean((settings?.ai_api_key || "").trim()) || llmProvider === "ollama";
  const groqActive = llmEnabled && llmProvider === "groq" && llmHasKey;

  const jsearchEnabled = Boolean(settings?.enable_jsearch);
  const jsearchHasKey = Boolean((settings?.jsearch_api_key || "").trim());
  const jsearchActive = jsearchEnabled && jsearchHasKey;

  const emailActive = Boolean(settings?.email_enabled);
  const emailSlotCount = useMemo(() => {
    const slots = settings?.recipient_email_slots;
    if (Array.isArray(slots) && slots.length > 0) {
      return slots.filter((s) => s?.email && s?.enabled !== false).length;
    }
    return 1;
  }, [settings]);

  const activeCount = [waConnected, groqActive || (llmEnabled && llmHasKey), jsearchActive, emailActive].filter(Boolean).length;

  const integrations = [
    {
      id: "whatsapp",
      name: "WhatsApp AI Agent",
      icon: MessageCircle,
      statusLabel: waOffline
        ? "Disconnected"
        : waConnected
        ? "Connected"
        : waLinkedNumber
        ? "Paused"
        : "Not Linked",
      statusTone: waOffline
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : waConnected
        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
        : "bg-slate-100 text-slate-600 border-slate-200",
      detail: waLinkedNumber
        ? `Linked: ${waLinkedNumber} • Voice notes (Heard ack) & CV upload ready`
        : "Link your WhatsApp number to control scans, CVs, and digests from chat.",
      actionLabel: "Configure WhatsApp",
      targetTab: "email",
      locked: false,
    },
    {
      id: "groq",
      name: "Groq LLM Engine",
      icon: Cpu,
      statusLabel: groqActive
        ? "Active"
        : llmEnabled && llmHasKey
        ? `Active (${llmProvider.toUpperCase()})`
        : "Disabled",
      statusTone:
        llmEnabled && llmHasKey
          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
          : "bg-slate-100 text-slate-600 border-slate-200",
      detail:
        llmEnabled && llmHasKey
          ? `Provider: ${llmProvider.toUpperCase()} • Model: ${settings?.ai_model || "auto"} • Key configured`
          : "Enable Groq or another LLM provider in AI & Sources for enhanced matching and query filtering.",
      actionLabel: "Configure LLM",
      targetTab: "ai",
      locked: false,
    },
    {
      id: "jsearch",
      name: "RapidAPI / JSearch",
      icon: Radar,
      statusLabel: jsearchActive
        ? "Validated & Active"
        : jsearchHasKey
        ? "Key Saved (Off)"
        : "Not Configured",
      statusTone: jsearchActive
        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
        : jsearchHasKey
        ? "bg-sky-50 text-sky-700 border-sky-200"
        : "bg-slate-100 text-slate-600 border-slate-200",
      detail: jsearchActive
        ? "Source 1 is actively aggregating live job listings via RapidAPI JSearch."
        : "Add and validate your RapidAPI key inside AI & Sources to unlock Source 1.",
      actionLabel: "Manage Source 1",
      targetTab: "ai",
      locked: false,
    },
    {
      id: "email",
      name: "Email / SMTP Digest",
      icon: Mail,
      statusLabel: emailActive ? "Active" : "Paused",
      statusTone: emailActive
        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
        : "bg-slate-100 text-slate-600 border-slate-200",
      detail: `Primary login email (${user?.email}) locked in Slot 1 • ${emailSlotCount}/5 recipient slot${emailSlotCount === 1 ? "" : "s"} active.`,
      actionLabel: "Manage Email Alerts",
      targetTab: "email",
      locked: false,
    },
    {
      id: "telegram",
      name: "Telegram Bot",
      icon: Send,
      statusLabel: "Locked — Coming Soon",
      statusTone: "bg-amber-50 text-amber-800 border-amber-200",
      detail: "Telegram bot notifications and interactive commands are currently locked and coming in a future release.",
      actionLabel: "Coming Soon",
      targetTab: null,
      locked: true,
    },
  ];

  return (
    <div className="space-y-4">
      {/* TOP SUMMARY BAR */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0B4F35] text-white flex items-center justify-center shrink-0">
            <Puzzle size={19} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                Connected Services &amp; Engines
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {activeCount} / 4 Active
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Live status of your WhatsApp AI Agent, LLM engine, job APIs, and email digest pipeline.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setManageDrawerOpen((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-extrabold transition cursor-pointer shrink-0 shadow-xs"
        >
          <span>Manage Connections</span>
          <ArrowRight size={13} />
        </button>
      </div>

      {/* QUICK MANAGE CONNECTIONS PANEL */}
      {manageDrawerOpen && (
        <div className="bg-emerald-50/60 rounded-2xl border border-emerald-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <p className="font-extrabold text-slate-900">Jump directly to connection settings:</p>
            <p className="mt-0.5">
              API keys and source validation live in <strong>AI &amp; Sources</strong>; WhatsApp &amp; 5-slot email alerts live in <strong>Email &amp; WhatsApp Alerts</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab?.("ai")}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-[#0B4F35] cursor-pointer"
            >
              AI &amp; Sources →
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab?.("email")}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-[#0B4F35] cursor-pointer"
            >
              Email &amp; WhatsApp →
            </button>
            <button
              type="button"
              onClick={() => setManageDrawerOpen(false)}
              aria-label="Close quick links"
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 5 INTEGRATION CARDS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {integrations.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4 ${
                item.locked ? "opacity-75" : ""
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        item.locked
                          ? "bg-slate-100 border-slate-200 text-slate-500"
                          : "bg-emerald-50 border-emerald-200 text-[#0B4F35]"
                      }`}
                    >
                      {item.locked ? <Lock size={17} /> : <Icon size={18} />}
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                      {item.name}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border shrink-0 ${item.statusTone}`}
                  >
                    {item.locked && <Lock size={10} />}
                    {item.statusLabel}
                  </span>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
                {item.locked ? (
                  <button
                    type="button"
                    disabled
                    aria-disabled="true"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-xs font-extrabold cursor-not-allowed"
                  >
                    <Lock size={12} />
                    <span>{item.actionLabel}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigateTab?.(item.targetTab)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-emerald-50 text-slate-800 hover:text-[#0B4F35] border border-slate-200 hover:border-emerald-200 text-xs font-extrabold transition cursor-pointer"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight size={13} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
