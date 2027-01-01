import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Download,
  FileCheck2,
  Lock,
  Pause,
  Play,
  Radar,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from "lucide-react";

// Reserved APK download URL slot (intentionally empty/unwired until release)
const APK_DOWNLOAD_URL = "";

const MOBILE_SCREENS = [
  {
    id: "signin",
    title: "Sign In / Welcome Back",
    subtitle: "Secure authentication, registration status badge & live backend server indicator.",
    src: "/mobile-preview/screen-1-signin.jpg",
  },
  {
    id: "jobs",
    title: "Mobile Job List",
    subtitle: "Live auto-scan countdown, KPI summary tiles, source filters & AI match cards.",
    src: "/mobile-preview/screen-2-jobs.jpg",
  },
  {
    id: "scan",
    title: "Scan Control",
    subtitle: "One-tap live job scans with granular toggles and API key setup for Sources 1–5.",
    src: "/mobile-preview/screen-3-scan.jpg",
  },
  {
    id: "cvs",
    title: "CV Profiles",
    subtitle: "Upload PDF/DOCX resumes, auto-extract skills, and manage your active profile.",
    src: "/mobile-preview/screen-4-cvs.jpg",
  },
  {
    id: "sources",
    title: "Sources & Alerts",
    subtitle: "Configure Groq, Gemini, OpenRouter, NVIDIA, or Ollama plus WhatsApp job digests.",
    src: "/mobile-preview/screen-5-sources.jpg",
  },
];

const APP_FEATURES = [
  {
    icon: FileCheck2,
    title: "CV Upload & ATS Scoring",
    desc: "Upload PDF or DOCX resumes directly from your phone, extract technical skills automatically, and check ATS readiness anytime.",
  },
  {
    icon: Radar,
    title: "Multi-Source Job Scanning",
    desc: "Run instant scans across Sources 1–5 (JSearch, Search API + Groq, Web Search + LLM, LinkedIn Public, and JobSpy).",
  },
  {
    icon: Cpu,
    title: "AI / LLM Matching",
    desc: "Connect Groq, Gemini, OpenRouter, NVIDIA, or Ollama with auto-model selection for accurate CV-to-job match scores.",
  },
  {
    icon: Zap,
    title: "Ease Apply & Auto-Scan Sync",
    desc: "Track live Auto-Scan countdowns and stay synced with your web Ease Apply queues, CV gating, and eligibility badges.",
  },
  {
    icon: Bell,
    title: "Inbox, WhatsApp & Email Alerts",
    desc: "Control daily WhatsApp digests (up to 4/day), Email alert recipients, and review matched job alerts from anywhere.",
  },
  {
    icon: ShieldCheck,
    title: "Secure Sign-In & Cloud Sync",
    desc: "Persistent mobile login with OTP/2FA protection, shared onboarding state, and real-time sync with your web workspace.",
  },
];

const AUTO_ADVANCE_MS = 4800;

export default function DownloadAppWorkspace() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const dragStartXRef = useRef(null);
  const totalSlides = MOBILE_SCREENS.length;

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const handler = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  useEffect(() => {
    if (isPaused || isHovering || isDragging || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % totalSlides);
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [isPaused, isHovering, isDragging, prefersReducedMotion, totalSlides]);

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + totalSlides) % totalSlides);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % totalSlides);
  };

  const handlePointerDown = (e) => {
    dragStartXRef.current = e.clientX;
    setIsDragging(true);
    setDragOffsetX(0);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || dragStartXRef.current === null) return;
    const delta = e.clientX - dragStartXRef.current;
    setDragOffsetX(Math.max(-140, Math.min(140, delta)));
  };

  const handlePointerEnd = () => {
    if (!isDragging) return;
    const threshold = 42;
    if (dragOffsetX <= -threshold) {
      goNext();
    } else if (dragOffsetX >= threshold) {
      goPrev();
    }
    dragStartXRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  };

  const currentScreen = MOBILE_SCREENS[activeIndex];
  const isDownloadReady = Boolean(APK_DOWNLOAD_URL);
  const driftPaused = isPaused || isHovering || isDragging || prefersReducedMotion;

  return (
    <div className="bg-white/90 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-6">
      {/* TOP HEADER & BRANDING */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#5B4CE6] to-[#3B82F6] p-0.5 shadow-sm shrink-0 overflow-hidden">
            {!logoError ? (
              <img
                src="/mobile-preview/app-logo.png"
                alt="JobHunter AI Mobile App"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover rounded-[14px]"
              />
            ) : (
              <div className="w-full h-full rounded-[14px] bg-[#5B4CE6] text-white flex items-center justify-center">
                <Smartphone size={24} />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Download App
              </h1>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                <Lock size={12} />
                Currently unavailable — Coming soon
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Official JobHunter AI Android Mobile App (APK) — scan jobs, analyze CVs, and manage AI alerts anywhere.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold">
            Android APK
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
            Live Cloud Sync
          </span>
        </div>
      </div>

      {/* MAIN FULL-SCREEN 2-COLUMN SHOWCASE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 COLS): RESERVED DOWNLOAD SLOT + FEATURE CARDS */}
        <div className="xl:col-span-7 space-y-5 min-w-0">
          {/* RESERVED DOWNLOAD SLOT CARD (LOCKED) */}
          <div className="rounded-2xl bg-gradient-to-br from-[#F5F3FF] via-white to-[#E0F2FE]/60 border border-[#DDD6FE] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold uppercase tracking-wide">
                  <Lock size={11} />
                  Release Pending
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  JobHunter AI Mobile App (Android APK)
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Currently unavailable — Coming soon. The direct Android APK download slot is reserved here and will unlock as soon as the signed mobile build is published.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
              <button
                type="button"
                disabled={!isDownloadReady}
                aria-disabled="true"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-slate-200 text-slate-600 border border-slate-300 text-xs sm:text-sm font-extrabold cursor-not-allowed shadow-2xs"
              >
                <Lock size={15} />
                <Download size={15} />
                <span>Download APK — Currently unavailable</span>
              </button>
              <span className="text-xs font-bold text-amber-700 inline-flex items-center gap-1.5">
                <Sparkles size={14} className="shrink-0" />
                Currently unavailable — Coming soon
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-200/70 text-xs">
              {[
                { label: "Platform", value: "Android 8.0+" },
                { label: "Package", value: "Signed APK" },
                { label: "Account Sync", value: "Web + Mobile" },
                { label: "Status", value: "Coming Soon" },
              ].map((meta) => (
                <div
                  key={meta.label}
                  className="rounded-xl bg-white/80 border border-slate-200/80 px-3 py-2"
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {meta.label}
                  </p>
                  <p className="text-xs font-extrabold text-slate-800 mt-0.5">{meta.value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* FULL APP DETAILS & FEATURE CARDS */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Everything Inside the Mobile App
                </h3>
                <p className="text-xs text-slate-500">
                  Built on the exact same JobHunter AI backend, database, and alert engine as the web portal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {APP_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex items-start gap-3.5"
                  >
                    <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
                      <Icon size={18} />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h4 className="text-sm font-extrabold text-slate-900">{feat.title}</h4>
                      <p className="text-xs text-slate-600 leading-relaxed">{feat.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* PARITY HIGHLIGHTS STRIP */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-slate-700">
              {[
                "One-Time Cross-Platform Onboarding",
                "Same PostgreSQL Account & CVs",
                "Zero Auto-Logout on Mobile",
                "Live WhatsApp & Email Sync",
              ].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 COLS): REALISTIC 5-SCREEN MOBILE SHOWCASE CAROUSEL */}
        <div className="xl:col-span-5 min-w-0 flex flex-col items-center">
          <div className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 flex flex-col items-center space-y-4">
            {/* Showcase Header */}
            <div className="w-full flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#5B4CE6]">
                  Live App Preview
                </p>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  {activeIndex + 1} / {totalSlides} • {currentScreen.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                title={isPaused ? "Resume auto-preview" : "Pause auto-preview"}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 transition cursor-pointer shrink-0"
              >
                {isPaused ? <Play size={12} /> : <Pause size={12} />}
                <span>{isPaused ? "Play" : "Auto"}</span>
              </button>
            </div>

            {/* Device Frame + Prev/Next Controls */}
            <div className="w-full flex items-center justify-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous screen"
                className="w-9 h-9 rounded-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-slate-700 hover:text-[#5B4CE6] flex items-center justify-center transition cursor-pointer shrink-0 shadow-2xs"
              >
                <ChevronLeft size={18} />
              </button>

              {/* Realistic Smartphone Frame */}
              <div
                onMouseEnter={() => setIsHovering(true)}
                onMouseLeave={() => {
                  setIsHovering(false);
                  if (isDragging) handlePointerEnd();
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                className="relative w-[240px] sm:w-[270px] rounded-[2.4rem] p-2.5 shadow-[0_22px_50px_rgba(15,23,42,0.32)] select-none touch-pan-y cursor-grab active:cursor-grabbing shrink-0"
                style={{
                  background: "linear-gradient(145deg, #1e293b 0%, #090d16 60%, #1e293b 100%)",
                  border: "2px solid #334155",
                }}
              >
                {/* Top Speaker / Camera Notch */}
                <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-20 h-4 rounded-full bg-black/90 border border-slate-700/70 flex items-center justify-center gap-2 pointer-events-none">
                  <span className="w-8 h-1 rounded-full bg-slate-700" />
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-500/70" />
                </div>

                {/* Screen Viewport */}
                <div
                  className="relative w-full aspect-[9/19.5] rounded-[1.85rem] overflow-hidden"
                  style={{ backgroundColor: "#070b14" }}
                >
                  <div
                    className={`flex h-full w-full ${
                      isDragging ? "" : "transition-transform duration-700 ease-in-out"
                    }`}
                    style={{
                      transform: `translate3d(calc(-${activeIndex * 100}% + ${dragOffsetX}px), 0, 0)`,
                    }}
                  >
                    {MOBILE_SCREENS.map((screen, idx) => {
                      const isActive = idx === activeIndex;
                      return (
                        <div
                          key={screen.id}
                          className="w-full h-full shrink-0 overflow-hidden relative"
                        >
                          <img
                            src={screen.src}
                            alt={screen.title}
                            draggable={false}
                            className={`w-full h-full object-cover object-top select-none ${
                              isActive && !prefersReducedMotion
                                ? `jh-mobile-drift ${driftPaused ? "jh-mobile-drift-paused" : ""}`
                                : ""
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom Home Gesture Pill */}
                <div className="mt-2 flex justify-center pointer-events-none">
                  <span className="w-24 h-1 rounded-full bg-slate-500/70" />
                </div>
              </div>

              <button
                type="button"
                onClick={goNext}
                aria-label="Next screen"
                className="w-9 h-9 rounded-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-slate-700 hover:text-[#5B4CE6] flex items-center justify-center transition cursor-pointer shrink-0 shadow-2xs"
              >
                <ChevronRight size={18} />
              </button>
            </div>

            {/* Active Slide Caption + Dot Indicators */}
            <div className="w-full text-center space-y-2.5 pt-1">
              <p className="text-xs text-slate-600 min-h-[32px] leading-relaxed px-2">
                {currentScreen.subtitle}
              </p>

              <div className="flex items-center justify-center gap-2">
                {MOBILE_SCREENS.map((screen, idx) => {
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={screen.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      aria-label={`View screen ${idx + 1}: ${screen.title}`}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        active
                          ? "w-7 bg-[#5B4CE6]"
                          : "w-2.5 bg-slate-300 hover:bg-slate-400"
                      }`}
                    />
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-400">
                Swipe, drag, or use arrows to explore all 5 screens
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
