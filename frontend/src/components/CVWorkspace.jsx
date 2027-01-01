import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Award,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  FileText,
  FolderGit2,
  GitBranch,
  Globe,
  GraduationCap,
  Languages,
  Link2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
  Zap,
} from "lucide-react";
import { fetchEaseApply } from "../api";

function getInitials(text) {
  const clean = String(text || "CV").trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || "CV";
}

function formatUploadDate(iso) {
  if (!iso) return "Recently uploaded";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recently uploaded";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatAnalyzedTime(iso) {
  if (!iso) return "Just analyzed";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recently analyzed";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getFileFormatLabel(filename) {
  const ext = String(filename || "").split(".").pop()?.toUpperCase();
  if (ext && ["PDF", "DOCX", "DOC", "TXT"].includes(ext)) return ext;
  return "FILE";
}

function getScoreColorClasses(score) {
  const n = Number(score || 0);
  if (n >= 85) {
    return {
      text: "text-emerald-600",
      bar: "bg-emerald-500",
      badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    };
  }
  if (n >= 72) {
    return {
      text: "text-[#5B4CE6]",
      bar: "bg-[#5B4CE6]",
      badge: "bg-indigo-50 text-[#5B4CE6] border-indigo-200",
    };
  }
  if (n >= 58) {
    return {
      text: "text-sky-600",
      bar: "bg-sky-500",
      badge: "bg-sky-50 text-sky-700 border-sky-200",
    };
  }
  return {
    text: "text-amber-600",
    bar: "bg-amber-500",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  };
}

function cleanPillText(raw) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (s.endsWith("(")) return s.slice(0, -1).trim();
  if (s.endsWith(")") && !s.includes("(")) return s.slice(0, -1).trim();
  return s;
}

function getCategoryIcon(category) {
  const c = String(category || "").toLowerCase();
  if (c.includes("skill")) return Code2;
  if (c.includes("exp")) return Briefcase;
  if (c.includes("domain") || c.includes("project")) return FolderGit2;
  if (c.includes("edu")) return GraduationCap;
  return Award;
}

function buildFallbackProfile(cv) {
  const rawSkills = String(cv?.extracted_skills || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const skillsScore = rawSkills.length ? Math.min(95, 50 + rawSkills.length * 4) : 40;
  return {
    headline: `${cv?.target_role || "Candidate Profile"} — ${cv?.experience_level || "General"}`,
    candidate_name: cv?.name || "Candidate",
    summary: cv?.ai_summary || "Not found in CV",
    contact_links: { email: "", phone: "", linkedin: "", github: "", portfolio: "", location: "" },
    skills_by_category: rawSkills.length ? { "Detected Skills": rawSkills } : {},
    score_breakdown: { skills: skillsScore, experience: 65, domain_projects: 68 },
    detailed_breakdown: [
      {
        category: "Skills",
        what_found: "Extracted technical and domain skills from your CV.",
        tags: rawSkills.slice(0, 4).length ? rawSkills.slice(0, 4) : ["Not found in CV"],
        extra_count: Math.max(0, rawSkills.length - 4),
        score: skillsScore,
        label: skillsScore >= 85 ? "Excellent" : skillsScore >= 70 ? "Good" : "Needs Work",
      },
      {
        category: "Experience",
        what_found: cv?.experience_level || "Not found in CV",
        tags: [cv?.experience_level || "Not found in CV"],
        extra_count: 0,
        score: 65,
        label: "Good",
      },
    ],
    experience_items: [],
    projects: [],
    education: [],
    certifications: [],
    tools: [],
    languages: [],
    strengths: rawSkills.length
      ? [`Detected ${rawSkills.length} searchable skills aligned to ${cv?.target_role || "your target role"}.`]
      : ["Resume uploaded and ready for AI re-analysis."],
    skill_coverage: rawSkills.slice(0, 8).map((s, i) => ({ name: s, score: Math.max(68, 96 - i * 3) })),
    gaps_missing_keywords: ["Click Re-Analyze to extract complete A–Z sections with your active AI LLM."],
    ats_score: skillsScore,
    ats_label: skillsScore >= 80 ? "STRONG PROFILE" : "GOOD PROFILE",
    recommendation: "Use Re-Analyze or Deep ATS Check to keep your CV optimized for top job matches.",
    used_ai: false,
  };
}

function ScoreRing({ score = 0, label = "GOOD PROFILE" }) {
  const safeScore = Math.max(0, Math.min(100, Math.round(Number(score || 0))));
  const size = 128;
  const strokeWidth = 10;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeScore / 100) * circumference;

  return (
    <div className="relative flex flex-col items-center justify-center shrink-0">
      <div className="relative w-32 h-32 flex items-center justify-center">
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#EEF2FF"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#5B4CE6"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
          <span className="text-3xl font-black tracking-tight text-slate-900 leading-none tabular-nums">
            {safeScore}%
          </span>
          <span className="mt-1 text-[9px] font-extrabold uppercase tracking-wider text-emerald-600 leading-tight">
            {label}
          </span>
        </div>
      </div>
    </div>
  );
}

const MAX_CVS = 4;

export default function CVWorkspace({
  cvs = [],
  settings = null,
  cvName,
  setCvName,
  targetRole,
  setTargetRole,
  cvFile,
  setCvFile,
  cvFileInputRef,
  uploading,
  uploadStage,
  highlightedCvId,
  reanalyzingId,
  atsCheckingId,
  onUploadCV,
  onReanalyzeCV,
  onAtsCheckCV,
  onDeleteCV,
  onActivateCV,
  showToast,
}) {
  const [selectedCvId, setSelectedCvId] = useState(null);
  const [activeSubSection, setActiveSubSection] = useState("all");
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [activatingId, setActivatingId] = useState(null);
  const [easeApplyCvId, setEaseApplyCvId] = useState(null);
  const [easeApplyEnabled, setEaseApplyEnabled] = useState(false);
  const uploadFormRef = useRef(null);

  // Sync read-only Ease Apply selected CV indicator
  useEffect(() => {
    if (!cvs.length) {
      setEaseApplyCvId(null);
      setEaseApplyEnabled(false);
      return;
    }
    let mounted = true;
    fetchEaseApply()
      .then((ov) => {
        if (!mounted) return;
        setEaseApplyCvId(ov?.settings?.selected_cv_id ?? null);
        setEaseApplyEnabled(Boolean(ov?.settings?.enabled));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [cvs.length, highlightedCvId]);

  // Keep selectedCvId synced with newly uploaded / active / available CVs
  useEffect(() => {
    if (!cvs.length) {
      setSelectedCvId(null);
      return;
    }
    if (highlightedCvId && cvs.some((c) => c.id === highlightedCvId)) {
      setSelectedCvId(highlightedCvId);
      return;
    }
    if (!selectedCvId || !cvs.some((c) => c.id === selectedCvId)) {
      const activeOne = cvs.find((c) => c.is_active) || cvs[0];
      setSelectedCvId(activeOne.id);
    }
  }, [cvs, highlightedCvId, selectedCvId]);

  const selectedCv = useMemo(() => {
    if (!cvs.length) return null;
    return cvs.find((c) => c.id === selectedCvId) || cvs.find((c) => c.is_active) || cvs[0];
  }, [cvs, selectedCvId]);

  const sp = useMemo(() => {
    if (!selectedCv) return null;
    if (selectedCv.structured_profile && typeof selectedCv.structured_profile === "object") {
      return selectedCv.structured_profile;
    }
    return buildFallbackProfile(selectedCv);
  }, [selectedCv]);

  const scrollToUpload = () => {
    uploadFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      cvFileInputRef?.current?.focus?.();
    }, 300);
  };

  const handleFilePicked = (file) => {
    if (!file) return;
    setCvFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFilePicked(f);
  };

  const handleCopySummary = async () => {
    if (!selectedCv || !sp) return;
    const text = [
      `${sp.candidate_name || selectedCv.name} — ${sp.headline || selectedCv.target_role}`,
      `ATS Score: ${sp.ats_score || 0}% (${sp.ats_label || ""})`,
      `Summary: ${sp.summary || selectedCv.ai_summary || "Not found in CV"}`,
      `Skills: ${selectedCv.extracted_skills || "Not found in CV"}`,
      `Smart Search Queries: ${selectedCv.ai_search_queries || "N/A"}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      showToast?.("success", "CV summary copied to clipboard!");
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      showToast?.("error", "Could not copy summary to clipboard.");
    }
  };

  const handleSetActive = async (cvId) => {
    if (!onActivateCV) return;
    setActivatingId(cvId);
    try {
      await onActivateCV(cvId);
    } finally {
      setActivatingId(null);
    }
  };

  const isCvLimitReached = cvs.length >= MAX_CVS;
  const selectedCvIndex = useMemo(() => {
    if (!selectedCv) return 0;
    const idx = cvs.findIndex((c) => c.id === selectedCv.id);
    return idx >= 0 ? idx : 0;
  }, [cvs, selectedCv]);

  const renderUploadCard = (compact = true) => (
    <form
      ref={uploadFormRef}
      onSubmit={onUploadCV}
      className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Upload size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 truncate">
              Upload CV
            </h3>
            <p className="text-[11px] text-slate-500">
              PDF, DOCX, or TXT • {cvs.length}/{MAX_CVS} CVs
            </p>
          </div>
        </div>
        {settings?.ai_enabled && (
          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100 inline-flex items-center gap-1 shrink-0">
            <Sparkles size={11} /> AI Active
          </span>
        )}
      </div>

      {isCvLimitReached && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 flex items-start gap-2 text-xs text-amber-900">
          <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="font-semibold leading-snug">
            Maximum {MAX_CVS} CVs uploaded ({cvs.length}/{MAX_CVS}). Delete an existing CV first to upload a new one.
          </p>
        </div>
      )}

      {/* Clean Dropzone */}
      <div
        onDragOver={(e) => {
          if (isCvLimitReached) return;
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          if (isCvLimitReached) {
            e.preventDefault();
            return;
          }
          handleDrop(e);
        }}
        onClick={() => !uploading && !isCvLimitReached && cvFileInputRef?.current?.click()}
        className={`rounded-xl border-2 border-dashed p-3.5 text-center transition ${
          isCvLimitReached
            ? "border-slate-200 bg-slate-100/70 opacity-60 cursor-not-allowed"
            : dragActive
            ? "border-[#5B4CE6] bg-indigo-50/70 cursor-pointer"
            : cvFile
            ? "border-emerald-300 bg-emerald-50/50 cursor-pointer"
            : "border-slate-200 hover:border-indigo-300 bg-slate-50/70 cursor-pointer"
        }`}
      >
        <input
          ref={cvFileInputRef}
          type="file"
          accept=".pdf,.docx,.txt"
          disabled={uploading || isCvLimitReached}
          onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
          className="hidden"
        />
        <div className="flex flex-col items-center gap-1">
          <FileText size={20} className={cvFile ? "text-emerald-600" : "text-[#5B4CE6]"} />
          <p className="text-xs font-bold text-slate-800 truncate max-w-full px-1">
            {isCvLimitReached
              ? "Maximum 4 CVs reached"
              : cvFile
              ? cvFile.name
              : "Drop PDF, DOCX, or TXT here, or browse"}
          </p>
          <p className="text-[11px] text-slate-500">
            {isCvLimitReached
              ? "Remove any CV to free a slot"
              : cvFile
              ? `${(cvFile.size / 1024).toFixed(1)} KB ready to parse`
              : "Extracts A–Z skills, experience, projects & ATS score"}
          </p>
        </div>
      </div>

      <div className={compact ? "space-y-2.5" : "grid grid-cols-1 sm:grid-cols-2 gap-3"}>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            CV Profile Label
          </label>
          <input
            type="text"
            autoComplete="off"
            value={cvName}
            disabled={isCvLimitReached}
            onChange={(e) => setCvName(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#5B4CE6]/30 focus:border-[#5B4CE6] disabled:opacity-60 disabled:cursor-not-allowed"
            required
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 mb-1">
            Target Role
          </label>
          <input
            type="text"
            autoComplete="off"
            value={targetRole}
            disabled={isCvLimitReached}
            onChange={(e) => setTargetRole(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#5B4CE6]/30 focus:border-[#5B4CE6] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={uploading || isCvLimitReached}
        className="w-full inline-flex items-center justify-center gap-2 bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-60 disabled:cursor-not-allowed text-white py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer"
      >
        {uploading ? <RefreshCw size={15} className="animate-spin" /> : <Upload size={15} />}
        {isCvLimitReached
          ? `Max ${MAX_CVS} CVs Reached (${cvs.length}/${MAX_CVS})`
          : uploading
          ? uploadStage || "Analyzing CV..."
          : "Upload CV"}
      </button>
    </form>
  );

  // Empty State when no CVs are uploaded yet
  if (!selectedCv || !sp) {
    return (
      <div className="bg-white/75 backdrop-blur-md rounded-3xl border border-white/90 shadow-sm p-5 sm:p-7 max-w-4xl mx-auto space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-6 sm:p-8 text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center">
            <FileText size={26} />
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            CV Intelligence &amp; A–Z Profile Workspace
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
            Upload your PDF, DOCX, or TXT resume to unlock your circular ATS readiness score, structured breakdown table, grouped skill coverage bars, and Ease Apply matching.
          </p>
        </div>
        {renderUploadCard(false)}
      </div>
    );
  }

  const contacts = sp.contact_links || {};
  const sb = sp.score_breakdown || { skills: 70, experience: 65, domain_projects: 68 };
  const breakdownRows = Array.isArray(sp.detailed_breakdown) ? sp.detailed_breakdown : [];
  const skillsByCat =
    sp.skills_by_category && typeof sp.skills_by_category === "object" ? sp.skills_by_category : {};
  const expItems = Array.isArray(sp.experience_items) ? sp.experience_items : [];
  const projects = Array.isArray(sp.projects) ? sp.projects : [];
  const education = Array.isArray(sp.education) ? sp.education : [];
  const certifications = Array.isArray(sp.certifications) ? sp.certifications : [];
  const tools = Array.isArray(sp.tools) ? sp.tools : [];
  const languages = Array.isArray(sp.languages) ? sp.languages : [];
  const strengths = Array.isArray(sp.strengths) ? sp.strengths : [];
  const skillCoverage = Array.isArray(sp.skill_coverage) ? sp.skill_coverage : [];
  const gaps = Array.isArray(sp.gaps_missing_keywords) ? sp.gaps_missing_keywords : [];
  const overallScore = Number(sp.ats_score || 0);
  const overallTone = getScoreColorClasses(overallScore);

  const skillList = String(selectedCv.extracted_skills || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const skillCount = skillList.length;

  const searchQueriesList = String(selectedCv.ai_search_queries || "")
    .split(",")
    .map((q) => q.trim())
    .filter(Boolean);

  const fileFmt = getFileFormatLabel(selectedCv.filename);
  const isEaseApplyActiveCv =
    easeApplyCvId != null ? easeApplyCvId === selectedCv.id : cvs.length === 1;

  const subTabs = [
    { id: "all", label: "All A–Z", count: null },
    { id: "skills", label: "Skills", count: skillCount },
    { id: "experience", label: "Experience", count: expItems.length },
    { id: "projects", label: "Projects", count: projects.length },
    { id: "education", label: "Education & Certs", count: education.length + certifications.length },
    { id: "tools", label: "Tools & Languages", count: tools.length + languages.length },
  ];

  const showSec = (key) => activeSubSection === "all" || activeSubSection === key;

  return (
    <div className="bg-white/75 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-3 sm:p-4 lg:p-5 space-y-4 pb-6">
      {/* ================= MULTI-CV TOP SWITCHER BAR (Shown ONLY when 2–4 CVs are uploaded) ================= */}
      {cvs.length >= 2 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-[#0B4F35] border border-emerald-200 flex items-center justify-center shrink-0">
                <FileText size={14} />
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                Switch Uploaded CV
              </span>
            </div>
            <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
              {cvs.length} / {MAX_CVS} CVs
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {cvs.slice(0, MAX_CVS).map((cv, idx) => {
              const isSelected = cv.id === selectedCv.id;
              return (
                <button
                  key={cv.id}
                  type="button"
                  onClick={() => setSelectedCvId(cv.id)}
                  title={`${cv.name} (${cv.filename})`}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isSelected
                      ? "bg-[#0B4F35] text-white border-[#0B4F35] shadow-xs"
                      : "bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-[#0B4F35] border-slate-200 hover:border-emerald-300"
                  }`}
                >
                  <span>CV {idx + 1}</span>
                  <span
                    className={`hidden sm:inline text-[11px] font-semibold truncate max-w-[120px] ${
                      isSelected ? "text-emerald-100" : "text-slate-400"
                    }`}
                  >
                    • {cv.name}
                  </span>
                  {cv.is_active && (
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelected ? "bg-emerald-300" : "bg-emerald-500"
                      }`}
                      title="Active Primary CV"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= ROW 1: TOP CV HEADER & QUICK META FRAME ================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-400">
              <span className="font-bold text-slate-600">CV Section</span>
              {cvs.length >= 2 && (
                <>
                  <span>/</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-[#0B4F35] border border-emerald-200 font-extrabold">
                    CV {selectedCvIndex + 1}
                  </span>
                </>
              )}
              <span>/</span>
              <span className="text-slate-600 truncate max-w-[220px]">{selectedCv.name}</span>
              <span>/</span>
              <span className="text-[#5B4CE6] font-bold">A–Z Analysis</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-extrabold text-slate-900 tracking-tight break-words">
                {sp.headline || selectedCv.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  selectedCv.is_active
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-600 border-slate-200"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    selectedCv.is_active ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {selectedCv.is_active ? "Active CV" : "Saved Profile"}
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  sp.used_ai
                    ? "bg-indigo-50 text-[#5B4CE6] border-indigo-200"
                    : "bg-slate-50 text-slate-600 border-slate-200"
                }`}
              >
                {sp.used_ai ? "AI Parsed" : "Standard Parsed"}
              </span>
            </div>

            {/* Quick CV Metadata Chips (File Format, Last Analyzed, Ease Apply CV Indicator, Skills Count) */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                <FileText size={12} className="text-[#5B4CE6]" />
                {fileFmt} • <span className="font-semibold text-slate-500 truncate max-w-[160px]">{selectedCv.filename}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                <Clock size={12} className="text-slate-400" />
                Analyzed {formatAnalyzedTime(selectedCv.created_at)}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                  isEaseApplyActiveCv
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                <Zap size={12} />
                {isEaseApplyActiveCv
                  ? easeApplyEnabled
                    ? "Active Ease Apply CV (ON)"
                    : "Ease Apply Selected CV"
                  : "Not Selected in Ease Apply"}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-indigo-50/70 border border-indigo-100 text-[#5B4CE6]">
                <Code2 size={12} /> {skillCount} Skills
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
            <button
              type="button"
              onClick={scrollToUpload}
              disabled={isCvLimitReached}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] disabled:opacity-55 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Upload size={14} /> {isCvLimitReached ? `Max ${MAX_CVS} CVs Reached` : "Upload CV"}
            </button>
            <button
              type="button"
              onClick={() => onReanalyzeCV?.(selectedCv.id)}
              disabled={reanalyzingId === selectedCv.id}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                size={13}
                className={
                  reanalyzingId === selectedCv.id ? "animate-spin text-[#5B4CE6]" : "text-[#5B4CE6]"
                }
              />
              {reanalyzingId === selectedCv.id ? "Analyzing..." : "Re-Analyze"}
            </button>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              {copiedSummary ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              {copiedSummary ? "Copied" : "Copy Summary"}
            </button>
            <button
              type="button"
              onClick={() => onAtsCheckCV?.(selectedCv)}
              disabled={atsCheckingId === selectedCv.id}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck size={14} />
              {atsCheckingId === selectedCv.id ? "Checking..." : "ATS Check"}
            </button>
          </div>
        </div>
      </div>

      {/* ================= ROW 2: BALANCED 3-COLUMN UPPER FRAME (Zero Side Gaps!) ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* LEFT COLUMN: Candidate Profile + Upload CV + Profile Details */}
        <div className="xl:col-span-3 flex flex-col gap-4 min-w-0">
          {/* Candidate Profile Card */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#5B4CE6] text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-xs">
                  {getInitials(sp.candidate_name || selectedCv.name)}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold text-slate-900 truncate">
                    {sp.candidate_name || selectedCv.name}
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-500 truncate">
                    {selectedCv.target_role}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {contacts.location || selectedCv.experience_level || "Location not found"}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                {sp.used_ai ? "AI Parsed" : "Parsed"}
              </span>
            </div>

            {/* Contact & Links Rows */}
            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-2 text-slate-600 min-w-0">
                <Mail size={13} className="text-slate-400 shrink-0" />
                <span className="truncate">
                  {contacts.email || <span className="text-slate-400 italic">Not found in CV</span>}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 min-w-0">
                <Phone size={13} className="text-slate-400 shrink-0" />
                <span className="truncate">
                  {contacts.phone || <span className="text-slate-400 italic">Not found in CV</span>}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 min-w-0">
                <Link2 size={13} className="text-slate-400 shrink-0" />
                {contacts.linkedin ? (
                  <a
                    href={contacts.linkedin}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-[#5B4CE6] hover:underline font-medium"
                  >
                    {contacts.linkedin.replace(/^https?:\/\/(www\.)?/i, "")}
                  </a>
                ) : (
                  <span className="text-slate-400 italic">LinkedIn not found in CV</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-slate-600 min-w-0">
                <GitBranch size={13} className="text-slate-400 shrink-0" />
                {contacts.github ? (
                  <a
                    href={contacts.github}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-[#5B4CE6] hover:underline font-medium"
                  >
                    {contacts.github.replace(/^https?:\/\/(www\.)?/i, "")}
                  </a>
                ) : (
                  <span className="text-slate-400 italic">GitHub not found in CV</span>
                )}
              </div>
              {contacts.portfolio && (
                <div className="flex items-center gap-2 text-slate-600 min-w-0">
                  <Globe size={13} className="text-slate-400 shrink-0" />
                  <a
                    href={contacts.portfolio}
                    target="_blank"
                    rel="noreferrer"
                    className="truncate text-[#5B4CE6] hover:underline font-medium"
                  >
                    {contacts.portfolio.replace(/^https?:\/\/(www\.)?/i, "")}
                  </a>
                </div>
              )}
              {contacts.location && (
                <div className="flex items-center gap-2 text-slate-600 min-w-0">
                  <MapPin size={13} className="text-slate-400 shrink-0" />
                  <span className="truncate">{contacts.location}</span>
                </div>
              )}
            </div>

            {/* Active / Delete Actions */}
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              {selectedCv.is_active ? (
                <div className="flex-1 text-center py-2 px-3 rounded-xl bg-indigo-50/80 border border-indigo-100 text-[11px] font-extrabold text-[#5B4CE6]">
                  Active Primary CV ✓
                </div>
              ) : (
                <button
                  type="button"
                  disabled={activatingId === selectedCv.id}
                  onClick={() => handleSetActive(selectedCv.id)}
                  className="flex-1 py-2 px-3 rounded-xl bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-[11px] font-extrabold text-slate-700 hover:text-[#5B4CE6] transition cursor-pointer"
                >
                  {activatingId === selectedCv.id ? "Activating..." : "Set as Active CV"}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDeleteCV?.(selectedCv.id)}
                title="Delete this CV"
                className="p-2 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition cursor-pointer"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          {/* Upload / Replace CV Card */}
          {renderUploadCard(true)}

          {/* Quick CV Metadata Card (fills remaining height cleanly) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3 flex-1">
            <div className="flex items-center gap-2">
              <FileText size={14} className="text-[#5B4CE6]" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                CV Profile Details
              </h3>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Format</span>
                <span className="font-bold text-slate-800">{fileFmt}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Experience</span>
                <span className="font-semibold text-slate-800 text-right">
                  {selectedCv.experience_level || "General"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Detected Skills</span>
                <span className="font-bold text-[#5B4CE6]">{skillCount} skills</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Ease Apply</span>
                <span className={`font-bold ${isEaseApplyActiveCv ? "text-emerald-700" : "text-amber-700"}`}>
                  {isEaseApplyActiveCv ? "Selected CV" : "Not Selected"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Uploaded On</span>
                <span className="font-semibold text-slate-800">{formatUploadDate(selectedCv.created_at)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Profile ID</span>
                <span className="font-mono text-[11px] text-slate-600">cv_{selectedCv.id}</span>
              </div>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: Overall Score Ring + Detailed Score Breakdown */}
        <div className="xl:col-span-6 flex flex-col gap-4 min-w-0">
          {/* 1. Overall Score Ring + Score Breakdown Bars */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Overall CV &amp; ATS Score
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border ${overallTone.badge}`}
              >
                <CheckCircle2 size={12} />
                {overallScore >= 85
                  ? "Strong ATS Readiness"
                  : overallScore >= 70
                  ? "Good ATS Readiness"
                  : "Optimization Recommended"}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-6">
              <div className="flex flex-col items-center gap-1.5">
                <ScoreRing score={overallScore} label={sp.ats_label || "STRONG PROFILE"} />
                <span className="text-[11px] text-slate-400 font-medium text-center">
                  {skillCount} verified skills • {selectedCv.target_role}
                </span>
              </div>

              <div className="flex-1 w-full space-y-3.5">
                <p className="text-xs font-extrabold text-slate-800">Score Breakdown</p>
                {[
                  {
                    label: "Skills",
                    sub: "Technical & tool-based capabilities",
                    val: sb.skills ?? 75,
                  },
                  {
                    label: "Experience",
                    sub: "Years & depth of relevant experience",
                    val: sb.experience ?? 68,
                  },
                  {
                    label: "Domain & Projects",
                    sub: "Industry knowledge, projects & alignment",
                    val: sb.domain_projects ?? 70,
                  },
                ].map((bar) => (
                  <div
                    key={bar.label}
                    className="space-y-1 sm:space-y-0 sm:grid sm:grid-cols-12 sm:items-center sm:gap-2.5"
                  >
                    <div className="flex items-baseline justify-between sm:block sm:col-span-5 min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">{bar.label}</p>
                      <span className="sm:hidden text-xs font-extrabold text-slate-900 tabular-nums">
                        {Math.round(Number(bar.val || 0))}%
                      </span>
                      <p className="hidden sm:block text-[10px] text-slate-400 truncate">{bar.sub}</p>
                    </div>
                    <p className="sm:hidden text-[10px] text-slate-400 leading-snug">{bar.sub}</p>
                    <div className="sm:col-span-5">
                      <div className="h-2 w-full rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#7C6DF0] transition-all duration-700"
                          style={{ width: `${Math.max(5, Math.min(100, Number(bar.val || 0)))}%` }}
                        />
                      </div>
                    </div>
                    <div className="hidden sm:block sm:col-span-2 text-right text-xs font-extrabold text-slate-800 tabular-nums">
                      {Math.round(Number(bar.val || 0))}%
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Soft Lavender Callout Strip */}
            <div className="rounded-xl bg-[#F5F3FF] border border-[#E0E7FF] px-4 py-3 flex items-start gap-2.5 text-xs text-[#4338CA]">
              <Sparkles size={15} className="shrink-0 mt-0.5 text-[#5B4CE6]" />
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold">
                  {sp.used_ai
                    ? "Deep semantic AI analysis extracted your structured experience, grouped skills, and recruiter match signals."
                    : "Parsed using deterministic CV extraction. Enable your AI LLM in Settings and click Re-Analyze for even deeper semantic parsing."}
                </p>
                {selectedCv.ai_search_queries && (
                  <p className="text-[11px] text-indigo-700/80">
                    <strong>Active Scan Queries:</strong> {selectedCv.ai_search_queries}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* 2. Detailed Score Breakdown (Mobile Stacked Cards + Desktop 4-Column Table) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] overflow-hidden flex-1 flex flex-col">
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Detailed Score Breakdown
              </h2>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500">
                {breakdownRows.length} evaluated dimensions
              </span>
            </div>

            {breakdownRows.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-400 italic">
                Not found in CV — click Re-Analyze to populate breakdown.
              </div>
            ) : (
              <>
                {/* Mobile Stacked Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {breakdownRows.map((row, idx) => {
                    const IconComp = getCategoryIcon(row.category);
                    const tone = getScoreColorClasses(row.score);
                    const pct = Math.max(0, Math.min(100, Math.round(Number(row.score || 0))));
                    const tags = (Array.isArray(row.tags) ? row.tags : []).map(cleanPillText).filter(Boolean);
                    return (
                      <div key={`m-${row.category}-${idx}`} className="p-4 space-y-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                              <IconComp size={15} />
                            </span>
                            <span className="text-sm font-extrabold text-slate-900 truncate">
                              {row.category}
                            </span>
                          </div>
                          <div className="text-right shrink-0 flex items-center gap-2">
                            <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${tone.badge}`}>
                              {row.label || "Good"}
                            </span>
                            <span className="text-sm font-black text-slate-900 tabular-nums">
                              {pct}%
                            </span>
                          </div>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${tone.bar} transition-all duration-500`}
                            style={{ width: `${Math.max(6, pct)}%` }}
                          />
                        </div>

                        <p className="text-xs text-slate-500 leading-relaxed">
                          {row.what_found || "Not found in CV"}
                        </p>

                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {tags.map((tag, ti) => {
                            const isMissing = tag.toLowerCase().includes("not found");
                            return (
                              <span
                                key={`${tag}-${ti}`}
                                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border leading-tight break-words max-w-full ${
                                  isMissing
                                    ? "bg-slate-100 text-slate-500 border-slate-200"
                                    : "bg-emerald-50/90 text-emerald-800 border-emerald-200/80"
                                }`}
                              >
                                {tag}
                              </span>
                            );
                          })}
                          {Number(row.extra_count || 0) > 0 && (
                            <span className="text-[11px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-500">
                              +{row.extra_count} more
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop 4-Column Table */}
                <div className="hidden md:block overflow-x-auto flex-1">
                  <table className="w-full text-left border-collapse table-fixed">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50/70">
                        <th className="py-3 px-4 w-[24%]">Category</th>
                        <th className="py-3 px-3 w-[30%]">What&apos;s Found / Highlights</th>
                        <th className="py-3 px-3 w-[33%]">Extracted Strength</th>
                        <th className="py-3 px-4 w-[13%] text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {breakdownRows.map((row, idx) => {
                        const IconComp = getCategoryIcon(row.category);
                        const tone = getScoreColorClasses(row.score);
                        const pct = Math.max(0, Math.min(100, Math.round(Number(row.score || 0))));
                        const tags = (Array.isArray(row.tags) ? row.tags : []).map(cleanPillText).filter(Boolean);
                        return (
                          <tr key={`${row.category}-${idx}`} className="hover:bg-slate-50/60 transition">
                            <td className="py-3.5 px-4 align-top">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="w-7 h-7 rounded-lg bg-indigo-50 text-[#5B4CE6] flex items-center justify-center shrink-0">
                                  <IconComp size={14} />
                                </span>
                                <span className="font-bold text-slate-800 leading-snug break-words">
                                  {row.category}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-3 align-top text-slate-500 leading-relaxed break-words">
                              {row.what_found || "Not found in CV"}
                            </td>
                            <td className="py-3.5 px-3 align-top">
                              <div className="flex flex-wrap gap-1.5">
                                {tags.map((tag, ti) => {
                                  const isMissing = tag.toLowerCase().includes("not found");
                                  return (
                                    <span
                                      key={`${tag}-${ti}`}
                                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded-md border leading-snug break-words max-w-full ${
                                        isMissing
                                          ? "bg-slate-100 text-slate-500 border-slate-200"
                                          : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                      }`}
                                    >
                                      {tag}
                                    </span>
                                  );
                                })}
                                {Number(row.extra_count || 0) > 0 && (
                                  <span className="text-[10.5px] font-bold px-1.5 py-0.5 text-slate-400">
                                    +{row.extra_count} more
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                              <p className="text-xs font-extrabold text-slate-900 tabular-nums">
                                {pct}%
                              </p>
                              <p className={`text-[10px] font-bold ${tone.text}`}>
                                {row.label || "Good"}
                              </p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Why Stands Out + Skill Coverage + Missing Keywords + Uploaded CVs */}
        <div className="xl:col-span-3 flex flex-col gap-4 min-w-0">
          {/* 1. Why This CV Stands Out */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">Why This CV Stands Out</h3>
            {strengths.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Not found in CV</p>
            ) : (
              <ul className="space-y-2.5">
                {strengths.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                    <span className="w-4 h-4 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Check size={11} strokeWidth={3} />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 2. Skill Coverage Strength Bars */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Skill Coverage</h3>
              <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#5B4CE6]" /> Strength
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-slate-200" /> Gap
                </span>
              </div>
            </div>

            {skillCoverage.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Not found in CV</p>
            ) : (
              <div className="space-y-2.5">
                {skillCoverage.slice(0, 10).map((sk, idx) => {
                  const pct = Math.max(10, Math.min(100, Math.round(Number(sk.score || 0))));
                  return (
                    <div key={`${sk.name}-${idx}`} className="grid grid-cols-12 items-center gap-2">
                      <span
                        className="col-span-5 text-[11px] font-semibold text-slate-700 truncate"
                        title={sk.name}
                      >
                        {sk.name}
                      </span>
                      <div className="col-span-5">
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#5B4CE6] to-[#7C6DF0] transition-all duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                      <span className="col-span-2 text-right text-[11px] font-bold text-slate-700 tabular-nums">
                        {pct}%
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Missing Keywords & Tips */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Missing Keywords &amp; Tips</h3>
              <AlertCircle size={14} className="text-amber-500 shrink-0" />
            </div>
            {gaps.length === 0 ? (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl p-3 font-semibold">
                No critical keyword gaps detected!
              </p>
            ) : (
              <ul className="space-y-2">
                {gaps.map((g, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-amber-950 bg-amber-50/70 border border-amber-200/70 rounded-xl px-3 py-2 leading-relaxed"
                  >
                    {g}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 4. Your Uploaded CVs Switcher (flex-1 aligns bottom cleanly) */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 space-y-3 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">Your Uploaded CVs</h3>
              <span className="text-[11px] font-bold text-[#5B4CE6]">
                {cvs.length} / {MAX_CVS} {cvs.length === 1 ? "file" : "files"}
              </span>
            </div>
            <div className="space-y-2">
              {cvs.map((cv, idx) => {
                const isViewed = cv.id === selectedCv.id;
                const cvScore = Number(cv?.structured_profile?.ats_score || 0);
                const isEaPicked = easeApplyCvId === cv.id;
                return (
                  <button
                    key={cv.id}
                    type="button"
                    onClick={() => setSelectedCvId(cv.id)}
                    className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      isViewed
                        ? "bg-indigo-50/75 border-[#5B4CE6]/45"
                        : "bg-white hover:bg-slate-50 border-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-full text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                          isViewed
                            ? "bg-[#5B4CE6] text-white"
                            : "bg-indigo-100 text-[#5B4CE6]"
                        }`}
                      >
                        {cvs.length >= 2 ? `CV${idx + 1}` : getInitials(cv.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                          {cvs.length >= 2 && (
                            <span className="text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-50 text-[#0B4F35] border border-emerald-200 shrink-0">
                              CV {idx + 1}
                            </span>
                          )}
                          <span className="truncate">{cv.name}</span>
                          {cv.is_active && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" title="Active CV" />
                          )}
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {cv.filename}
                          {isEaPicked ? " • ⚡ Ease Apply" : ""}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-slate-700 shrink-0 tabular-nums">
                      {cvScore > 0 ? `${cvScore}%` : "View"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ================= ROW 3: FULL-WIDTH A–Z STRUCTURED RESUME BREAKDOWN ================= */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              A–Z Structured Resume Breakdown
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Complete extracted sections — missing sections explicitly show &ldquo;Not found in CV&rdquo;.
            </p>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 sm:flex-wrap -mx-1 px-1">
            {subTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveSubSection(t.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  activeSubSection === t.id
                    ? "bg-[#5B4CE6] text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <span>{t.label}</span>
                {t.count !== null && (
                  <span
                    className={`text-[10px] font-extrabold px-1.5 py-0.2 rounded-full ${
                      activeSubSection === t.id
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-500"
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Summary (visible in All A-Z) */}
        {activeSubSection === "all" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Professional Summary
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50/80 border border-slate-100 rounded-xl p-4">
                {sp.summary && sp.summary.trim() ? sp.summary : "Not found in CV"}
              </p>
            </div>
            <div className="lg:col-span-4 space-y-1.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Search size={12} className="text-[#5B4CE6]" /> Smart Scan Queries
              </h3>
              <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-3.5 h-[calc(100%-22px)] flex flex-wrap content-start gap-1.5">
                {searchQueriesList.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">Not found in CV</span>
                ) : (
                  searchQueriesList.map((q, idx) => (
                    <span
                      key={`${q}-${idx}`}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-indigo-200/80 text-indigo-800"
                    >
                      {q}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Skills Grouped by Category (Full-Width 3-Column Bento Grid + Missing Keyword Hints) */}
        {showSec("skills") && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Code2 size={13} className="text-[#5B4CE6]" /> Skills (Grouped by Category)
              </h3>
              <span className="text-[11px] font-bold text-slate-500">
                {skillCount} total extracted skills across {Object.keys(skillsByCat).length} cluster(s)
              </span>
            </div>
            {Object.keys(skillsByCat).length === 0 ? (
              <p className="text-xs text-slate-400 italic bg-slate-50 rounded-xl p-4 border border-slate-100">
                Not found in CV
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {Object.entries(skillsByCat).map(([cat, list]) => {
                  const arr = Array.isArray(list) ? list : [];
                  return (
                    <div
                      key={cat}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-slate-800">{cat}</p>
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[#5B4CE6]">
                          {arr.length}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {arr.map((sk, si) => (
                          <span
                            key={`${sk}-${si}`}
                            className="text-[11px] font-semibold px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-700"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {activeSubSection === "skills" && gaps.length > 0 && (
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3.5 space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <AlertCircle size={13} className="text-amber-600" /> Missing Keyword &amp; Skill Hints
                </p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-amber-950">
                  {gaps.map((g, idx) => (
                    <li key={idx}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Experience (Full-Width 2-Column Grid) */}
        {showSec("experience") && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Briefcase size={13} className="text-[#5B4CE6]" /> Experience
              </h3>
              <span className="text-[11px] font-semibold text-slate-400">
                Level: {selectedCv.experience_level || "General"}
              </span>
            </div>
            {expItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-slate-500 italic">
                  Not found in CV — no dedicated work experience section was parsed.
                </p>
                <span className="text-[11px] font-bold text-[#5B4CE6]">
                  Tip: Add an &ldquo;Experience&rdquo; heading with role, company, and dates.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {expItems.map((exp, idx) => (
                  <div
                    key={`${exp.role}-${idx}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-slate-900">
                          {exp.role || "Role"}
                        </p>
                        <p className="text-xs font-semibold text-[#5B4CE6]">
                          {exp.company || "Company not specified"}
                        </p>
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-500">
                        {exp.duration || "Duration not specified"}
                      </span>
                    </div>
                    {Array.isArray(exp.highlights) && exp.highlights.length > 0 ? (
                      <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 leading-relaxed">
                        {exp.highlights.map((h, hi) => (
                          <li key={hi}>{h}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No bullet highlights found in CV.</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Projects (Full-Width 2-Column Grid) */}
        {showSec("projects") && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <FolderGit2 size={13} className="text-[#5B4CE6]" /> Projects
              </h3>
              <span className="text-[11px] font-semibold text-slate-400">
                {projects.length} project(s) extracted
              </span>
            </div>
            {projects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs text-slate-500 italic">
                  Not found in CV — no dedicated projects section was parsed.
                </p>
                <span className="text-[11px] font-bold text-[#5B4CE6]">
                  Tip: Include project names, tech stack, and measurable impact.
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {projects.map((p, idx) => (
                  <div
                    key={`${p.name}-${idx}`}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1.5">
                      <p className="text-sm font-extrabold text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {p.description || "No project description parsed from CV."}
                      </p>
                    </div>
                    {Array.isArray(p.tech) && p.tech.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/60">
                        {p.tech.map((t, ti) => (
                          <span
                            key={`${t}-${ti}`}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-[#5B4CE6] border border-indigo-100"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Education & Certifications (Full-Width 2-Column Split Frame) */}
        {showSec("education") && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <GraduationCap size={14} className="text-[#5B4CE6]" /> Education
                </h3>
                <span className="text-[10px] font-bold text-slate-400">{education.length} found</span>
              </div>
              {education.length === 0 ? (
                <p className="text-xs text-slate-400 italic bg-white rounded-xl p-3 border border-slate-100">
                  Not found in CV
                </p>
              ) : (
                <div className="space-y-2">
                  {education.map((ed, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200/70 bg-white p-3.5 flex flex-wrap items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                          {ed.degree || "Degree"}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {ed.institution || "Institution not specified in CV"}
                        </p>
                      </div>
                      {ed.year && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-[#5B4CE6] border border-indigo-100 shrink-0">
                          {ed.year}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Award size={14} className="text-[#5B4CE6]" /> Certifications
                </h3>
                <span className="text-[10px] font-bold text-slate-400">{certifications.length} found</span>
              </div>
              {certifications.length === 0 ? (
                <p className="text-xs text-slate-400 italic bg-white rounded-xl p-3 border border-slate-100">
                  Not found in CV
                </p>
              ) : (
                <div className="space-y-2">
                  {certifications.map((c, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200/70 bg-white p-3.5 flex flex-wrap items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900">{c.name}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {c.issuer || "Issuer not specified in CV"}
                        </p>
                      </div>
                      {c.year && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                          {c.year}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tools & Platforms + Languages + Role Alignment Hints (Full-Width 3-Column Frame) */}
        {showSec("tools") && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Wrench size={13} className="text-[#5B4CE6]" /> TOOLS &amp; PLATFORMS
                </h3>
                <span className="text-[10px] font-bold text-[#5B4CE6]">{tools.length}</span>
              </div>
              {tools.length === 0 ? (
                <p className="text-xs text-slate-400 italic bg-white rounded-xl p-3 border border-slate-100">
                  Not found in CV
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {tools.map((tl, idx) => (
                    <span
                      key={`${tl}-${idx}`}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700"
                    >
                      {tl}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Languages size={13} className="text-[#5B4CE6]" /> LANGUAGES
                </h3>
                <span className="text-[10px] font-bold text-emerald-700">{languages.length}</span>
              </div>
              {languages.length === 0 ? (
                <p className="text-xs text-slate-400 italic bg-white rounded-xl p-3 border border-slate-100">
                  Not found in CV
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {languages.map((lg, idx) => (
                    <span
                      key={`${lg}-${idx}`}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800"
                    >
                      {lg}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-indigo-50/40 p-4 space-y-2.5 md:col-span-2 lg:col-span-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-[#5B4CE6]" /> QUICK ATS &amp; QUERY SIGNALS
                </h3>
              </div>
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 border border-slate-200/70">
                  <span className="text-slate-500">Target Role</span>
                  <span className="font-bold text-slate-900 truncate max-w-[160px]">{selectedCv.target_role}</span>
                </div>
                <div className="flex items-center justify-between gap-2 bg-white rounded-lg px-3 py-2 border border-slate-200/70">
                  <span className="text-slate-500">Ease Apply Gate</span>
                  <span className="font-bold text-emerald-700">
                    {isEaseApplyActiveCv ? "Ready ✓" : "Pick in Ease Apply"}
                  </span>
                </div>
                {gaps[0] && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200/70 rounded-lg px-3 py-2 leading-snug">
                    <strong>Top Tip:</strong> {gaps[0]}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ================= ROW 4: FULL-WIDTH AI RECOMMENDATION FOOTER BAR ================= */}
      <div className="bg-gradient-to-r from-[#F5F3FF] via-white to-white rounded-2xl border border-[#DDD6FE] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white border border-indigo-100 text-[#5B4CE6] flex items-center justify-center shrink-0 shadow-2xs">
            <Sparkles size={16} />
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900">AI Recommendation</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {sp.recommendation || "Your CV is active and ready for job matching and Ease Apply."}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onAtsCheckCV?.(selectedCv)}
            disabled={atsCheckingId === selectedCv.id}
            className="px-4 py-2.5 sm:py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60 text-center"
          >
            {atsCheckingId === selectedCv.id ? "Checking..." : "Run Deep ATS"}
          </button>
          <button
            type="button"
            onClick={() => onReanalyzeCV?.(selectedCv.id)}
            disabled={reanalyzingId === selectedCv.id}
            className="px-3.5 py-2.5 sm:py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer text-center"
          >
            Re-Analyze
          </button>
        </div>
      </div>
    </div>
  );
}
