import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Cpu,
  Crown,
  Download,
  ExternalLink,
  FileCheck2,
  GitBranch,
  Globe,
  Inbox,
  LayoutDashboard,
  Link2,
  Lock,
  Mail,
  Menu,
  MessageCircle,
  Pause,
  Play,
  Radar,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  X,
  Zap,
} from "lucide-react";

const LINKEDIN_URL = "https://www.linkedin.com/in/muhammad-ali-73aba1301/";
const GITHUB_URL = "https://github.com/Ali-18-0";
const PORTFOLIO_URL = "https://frabjous-cupcake-4bb30b.netlify.app/";
const SUPPORT_EMAIL = "aliiqbal1125@gmail.com";

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#preview", label: "Preview" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#pricing", label: "Plans" },
  { href: "#download-app", label: "App" },
  { href: "#faq", label: "FAQ" },
];

const PREVIEW_TABS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "jobs", label: "Job List", icon: Search },
  { id: "ease-apply", label: "Ease Apply", icon: Zap },
  { id: "inbox", label: "Inbox", icon: Inbox },
];

const CORE_FEATURES = [
  {
    icon: FileCheck2,
    title: "CV Parsing & Deep ATS Scoring",
    desc: "Upload PDF or DOCX resumes for automatic A–Z skill extraction, deterministic ATS readiness checks, and AI-assisted gap analysis.",
  },
  {
    icon: ShieldCheck,
    title: "Strict CV Security Gating",
    desc: "Ease Apply never fires blindly — it blocks applications with 0 CVs and requires explicit CV selection whenever multiple CVs are uploaded.",
  },
  {
    icon: Zap,
    title: "4-Retry Cap & Blocked-Portal Guards",
    desc: "Built-in 4-attempt safety cap stops endless retries while explicitly marking Indeed & LinkedIn portals as manual-apply protected.",
  },
  {
    icon: Clock,
    title: "PKT-Aware Multi-Source Scanning",
    desc: "Schedule Asia/Karachi (PKT) scans across 5 sources covering IT & Non-IT tracks, 12 Pakistani cities, Overall Pakistan, and Global Remote.",
  },
  {
    icon: Inbox,
    title: "DB-Backed Split-View Inbox",
    desc: "Track application responses, high-match job alerts, and scan updates in a searchable split-view inbox with unread badges and quick actions.",
  },
  {
    icon: MessageCircle,
    title: "WhatsApp AI Agent & Voice Notes",
    desc: "Upload CVs, manage filters, trigger scans, or send Urdu/English voice notes (with instant Heard ack) directly from WhatsApp.",
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Upload & ATS-Check Your CV",
    desc: "Drop your PDF or DOCX resume to extract skills, roles, and an actionable ATS score in seconds.",
  },
  {
    step: "02",
    title: "Select Track, City & Sources",
    desc: "Choose IT / CS or Non-IT, pick your city or Overall Pakistan, and toggle Sources 1–5 with optional Groq LLM matching.",
  },
  {
    step: "03",
    title: "Auto-Scan on PKT Schedule",
    desc: "Run manual scans or set an Auto-Scan timer; matched jobs land in your Job List, Inbox, Email, and WhatsApp.",
  },
  {
    step: "04",
    title: "Apply Safely & Track Progress",
    desc: "Use Ease Apply with email consent & portal guards, monitor Analytics, or reply to alerts from Web, Mobile, or WhatsApp.",
  },
];

const MOBILE_SCREENS = [
  {
    id: "signin",
    title: "Sign In / Welcome Back",
    subtitle: "Fast authentication with registration cap visibility and live backend indicator.",
    src: "/mobile-preview/screen-1-signin.jpg",
  },
  {
    id: "jobs",
    title: "Mobile Job List",
    subtitle: "Live auto-scan timer, KPI summary tiles, source chips, and matched job cards.",
    src: "/mobile-preview/screen-2-jobs.jpg",
  },
  {
    id: "scan",
    title: "Scan Control",
    subtitle: "One-tap live scans and source toggles with inline API key validation.",
    src: "/mobile-preview/screen-3-scan.jpg",
  },
  {
    id: "cvs",
    title: "CV Profiles",
    subtitle: "Upload PDF/DOCX resumes, inspect extracted skills, and switch active profiles.",
    src: "/mobile-preview/screen-4-cvs.jpg",
  },
  {
    id: "sources",
    title: "Sources & Alerts",
    subtitle: "Configure Groq, Gemini, OpenRouter, NVIDIA, or Ollama plus WhatsApp digests.",
    src: "/mobile-preview/screen-5-sources.jpg",
  },
];

const LANDING_FAQS = [
  {
    q: "Is JobHunt AI free to use right now?",
    a: "Yes. JobHunt AI is currently 100% free to use with no credit card required. Paid Pro (PKR 1,500/mo) and Business (PKR 4,500/mo) plans are locked as Coming Soon previews.",
  },
  {
    q: "How does Ease Apply stay safe and avoid spam?",
    a: "Ease Apply enforces strict CV gating (blocking sends if no CV is uploaded), requires explicit user email consent, enforces a hard 4-retry cap, and marks portals like Indeed and LinkedIn as blocked/manual.",
  },
  {
    q: "Can I use JobHunt AI for Non-IT jobs across Pakistan?",
    a: "Yes. You can switch between IT / CS and Non-IT tracks, select specialized fields (or enter a custom field), and target 12 major Pakistani cities, Overall Pakistan, or Global Remote roles.",
  },
  {
    q: "How does the WhatsApp AI Agent work?",
    a: "Once your WhatsApp number is saved and enabled, you can control settings, trigger scans, upload PDF/DOCX CVs, run ATS checks, and send Urdu/English voice notes directly inside WhatsApp chat.",
  },
  {
    q: "When will the Android Mobile App (APK) be available to download?",
    a: "The Android APK is currently in final release preparation (marked Currently unavailable — Coming soon). You can preview all 5 screens right above and sign up on the web today — your account will sync automatically once released.",
  },
  {
    q: "Do I need my own AI API key to use JobHunt AI?",
    a: "No, core job discovery (Sources 4 & 5), deterministic CV/ATS analysis, Inbox, and Ease Apply work without a personal API key. Adding a free Groq key unlocks deeper AI query filtering and match explanations.",
  },
];

function RevealSection({ id, className = "", children }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <section
      id={id}
      ref={ref}
      className={`jh-reveal ${visible ? "jh-reveal-visible" : ""} ${className}`}
    >
      {children}
    </section>
  );
}

function WorkspacePreviewContent({ activeTab }) {
  if (activeTab === "jobs") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-left">
        <div className="md:col-span-6 space-y-2">
          {[
            {
              initials: "DS",
              title: "Associate Software Engineer — AI",
              company: "Devsinc",
              meta: "Lahore • Full-time • On-site",
              match: "88% Match",
              badge: "Email Apply",
              badgeTone: "bg-emerald-50 text-emerald-700 border-emerald-200",
              selected: true,
            },
            {
              initials: "ST",
              title: "Junior QA Automation Engineer",
              company: "Soliton Technologies",
              meta: "Karachi • Full-time • Hybrid",
              match: "82% Match",
              badge: "Form / Playwright",
              badgeTone: "bg-indigo-50 text-indigo-700 border-indigo-200",
              selected: false,
            },
            {
              initials: "KF",
              title: "Backend Python Intern",
              company: "Kodifly",
              meta: "Remote • Internship",
              match: "76% Match",
              badge: "Blocked (LinkedIn)",
              badgeTone: "bg-rose-50 text-rose-700 border-rose-200",
              selected: false,
            },
          ].map((job) => (
            <div
              key={job.title}
              className={`rounded-xl border p-3 transition ${
                job.selected
                  ? "bg-emerald-50/70 border-[#0B4F35]/40 shadow-2xs"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#0B4F35]/10 text-[#0B4F35] border border-[#0B4F35]/20 text-xs font-black flex items-center justify-center shrink-0">
                    {job.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 truncate">{job.title}</p>
                    <p className="text-[11px] font-semibold text-slate-600">{job.company}</p>
                    <p className="text-[10px] text-slate-500">{job.meta}</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 shrink-0">
                  {job.match}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${job.badgeTone}`}>
                  {job.badge}
                </span>
                <span className="text-[10px] font-bold text-[#0B4F35]">View Details →</span>
              </div>
            </div>
          ))}
        </div>

        <div className="md:col-span-6 rounded-xl bg-white border border-slate-200 p-3.5 space-y-3">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div>
              <p className="text-sm font-extrabold text-slate-900">
                Associate Software Engineer — AI
              </p>
              <p className="text-xs text-slate-500">Devsinc • Lahore • Full-time</p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
              88% Match
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-emerald-700">88% Matched Skills</span>
              <span className="text-amber-700">12% Gaps to Improve</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden flex">
              <div className="w-[88%] bg-[#168058]" />
              <div className="w-[12%] bg-amber-400" />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["Python", "FastAPI", "React", "SQL", "Playwright", "Git"].map((s) => (
              <span
                key={s}
                className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold"
              >
                ✓ {s}
              </span>
            ))}
            <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
              + Docker
            </span>
          </div>
          <div className="pt-1 flex items-center gap-2">
            <span className="flex-1 text-center py-2 rounded-lg bg-[#0B4F35] text-white text-xs font-extrabold">
              Queue in Ease Apply
            </span>
            <span className="px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
              AI Cover Letter
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (activeTab === "ease-apply") {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
          <Lock size={22} />
        </div>
        <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
          <Lock size={10} /> Working in Process — Coming Soon
        </span>
        <p className="text-sm font-extrabold text-slate-900">
          Ease Apply / Auto Apply is Currently Locked
        </p>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          We are finalizing automated submissions with CV security gating, 4-retry safety caps, and portal guards. Manual job links, AI matching, ATS CV checks, and WhatsApp alerts are live today.
        </p>
      </div>
    );
  }

  if (activeTab === "inbox") {
    return (
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-left">
        <div className="md:col-span-5 space-y-2">
          {[
            { sender: "Devsinc Careers", subj: "Application Received", time: "2m ago", unread: true },
            { sender: "High-Match Alert", subj: "3 New 80%+ IT Jobs in Karachi", time: "1h ago", unread: true },
            { sender: "System Update", subj: "Auto-Scan Completed (PKT)", time: "3h ago", unread: false },
          ].map((m, idx) => (
            <div
              key={m.subj}
              className={`rounded-xl border p-2.5 ${
                idx === 0
                  ? "bg-emerald-50/70 border-[#0B4F35]/40"
                  : "bg-white border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-900 truncate">{m.sender}</p>
                <span className="text-[10px] text-slate-400">{m.time}</span>
              </div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <p className="text-[11px] font-semibold text-slate-700 truncate">{m.subj}</p>
                {m.unread && (
                  <span className="w-4 h-4 rounded-full bg-[#0B4F35] text-white text-[9px] font-extrabold flex items-center justify-center shrink-0">
                    1
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="md:col-span-7 rounded-xl bg-white border border-slate-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-slate-900">Application Received</p>
              <p className="text-[10px] text-slate-500">Devsinc Careers • 2m ago PKT</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Received
            </span>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600 leading-relaxed">
            Your Ease Apply submission for Associate Software Engineer — AI was logged with your active CV attached. Track next steps anytime from your inbox.
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["View Job", "Track Status", "Similar Jobs", "Set Reminder"].map((act) => (
              <span
                key={act}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0B4F35] border border-emerald-200 text-[10px] font-bold"
              >
                {act}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Default: Dashboard preview
  return (
    <div className="space-y-3 text-left">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {[
          { label: "Discovered Jobs", value: "31+", sub: "5 Active Sources" },
          { label: "ATS CV Score", value: "88%", sub: "Strong Readiness" },
          { label: "Ease Apply Sent", value: "11", sub: "Approval Guard ON" },
          { label: "Auto-Scan (PKT)", value: "06:42:15", sub: "Asia/Karachi" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl bg-white border border-slate-200 p-3">
            <p className="text-[10px] font-bold uppercase text-slate-400">{kpi.label}</p>
            <p className="text-lg font-black text-slate-900 mt-0.5">{kpi.value}</p>
            <p className="text-[10px] font-semibold text-emerald-700 mt-0.5">{kpi.sub}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-5 rounded-xl bg-white border border-slate-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold text-slate-900">Resume Analyzer</p>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
              88% ATS
            </span>
          </div>
          <div className="rounded-lg border border-dashed border-emerald-300 bg-emerald-50/50 p-3 text-center">
            <p className="text-[11px] font-bold text-[#0B4F35]">Muhammad_Ali_Resume.pdf</p>
            <p className="text-[10px] text-slate-500 mt-0.5">25 skills extracted • Active CV</p>
          </div>
          <div className="flex flex-wrap gap-1">
            {["React", "Python", "FastAPI", "Playwright", "SQL"].map((sk) => (
              <span
                key={sk}
                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold"
              >
                {sk}
              </span>
            ))}
          </div>
        </div>
        <div className="md:col-span-7 rounded-xl bg-white border border-slate-200 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold text-slate-900">Top Matched Opportunities</p>
            <span className="text-[10px] font-bold text-[#0B4F35]">Synced Live</span>
          </div>
          {[
            { role: "Associate Software Engineer", co: "Devsinc • Lahore", score: "88%" },
            { role: "QA Automation Engineer", co: "Soliton • Karachi", score: "82%" },
            { role: "Full-Stack Developer Intern", co: "Kodifly • Remote", score: "79%" },
          ].map((j) => (
            <div
              key={j.role}
              className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{j.role}</p>
                <p className="text-[10px] text-slate-500">{j.co}</p>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 shrink-0">
                {j.score}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LandingPage({ onSignIn, onSignUp, onAdminLogin }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState("dashboard");
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const [legalModal, setLegalModal] = useState(null); // "privacy" | "terms" | "cookies" | null

  // Mobile 5-screen showcase carousel state
  const [slideIdx, setSlideIdx] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [carouselHover, setCarouselHover] = useState(false);
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const dragStartRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onChange = (e) => setPrefersReducedMotion(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (carouselPaused || carouselHover || isDragging || prefersReducedMotion) return;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % MOBILE_SCREENS.length);
    }, 4800);
    return () => clearInterval(id);
  }, [carouselPaused, carouselHover, isDragging, prefersReducedMotion]);

  const handlePointerDown = (e) => {
    dragStartRef.current = e.clientX;
    setIsDragging(true);
    setDragOffsetX(0);
  };

  const handlePointerMove = (e) => {
    if (!isDragging || dragStartRef.current === null) return;
    setDragOffsetX(Math.max(-140, Math.min(140, e.clientX - dragStartRef.current)));
  };

  const handlePointerEnd = () => {
    if (!isDragging) return;
    if (dragOffsetX <= -42) {
      setSlideIdx((p) => (p + 1) % MOBILE_SCREENS.length);
    } else if (dragOffsetX >= 42) {
      setSlideIdx((p) => (p - 1 + MOBILE_SCREENS.length) % MOBILE_SCREENS.length);
    }
    dragStartRef.current = null;
    setIsDragging(false);
    setDragOffsetX(0);
  };

  const currentSlide = MOBILE_SCREENS[slideIdx];
  const driftPaused = carouselPaused || carouselHover || isDragging || prefersReducedMotion;

  return (
    <div className="min-h-[100dvh] w-full bg-[#F7FAF9] text-slate-900 overflow-x-clip selection:bg-emerald-200 selection:text-[#063825]">
      {/* 1. STICKY PRE-LOGIN TOP NAVBAR */}
      <header className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-200/85">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <a href="#top" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0B4F35] to-[#168058] text-white flex items-center justify-center shadow-sm">
              <Briefcase size={18} />
            </div>
            <div className="leading-tight">
              <span className="text-base sm:text-lg font-black tracking-tight text-slate-900 block">
                JobHunt <span className="text-[#0B4F35]">AI</span>
              </span>
              <span className="text-[10px] font-bold text-slate-500 hidden sm:block">
                Smart Career Copilot
              </span>
            </div>
          </a>

          {/* Desktop Section Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-bold text-slate-600">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="hover:text-[#0B4F35] transition"
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right Auth CTAs */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-slate-700 hover:text-[#0B4F35] hover:bg-emerald-50 transition cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onSignUp}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer"
            >
              <span>Get Started</span>
              <ArrowRight size={14} className="hidden sm:inline" />
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-xl border border-slate-200 bg-white text-slate-700 cursor-pointer"
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Dropdown */}
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1.5 shadow-lg">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className="block px-3 py-2 rounded-xl text-sm font-bold text-slate-700 hover:bg-emerald-50 hover:text-[#0B4F35]"
              >
                {item.label}
              </a>
            ))}
          </div>
        )}
      </header>

      {/* 2. HERO + INTERACTIVE WORKSPACE PREVIEW */}
      <section
        id="top"
        className="relative pt-12 sm:pt-16 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 overflow-hidden"
        style={{
          background:
            "radial-gradient(circle at 14% 12%, rgba(22, 128, 88, 0.14), transparent 44%), radial-gradient(circle at 88% 18%, rgba(11, 79, 53, 0.12), transparent 42%), linear-gradient(180deg, #F2FAF6 0%, #F7FAF9 60%, #FFFFFF 100%)",
        }}
      >
        <div className="max-w-7xl mx-auto space-y-12">
          {/* Hero Copy */}
          <div className="max-w-3xl mx-auto text-center space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-emerald-200 text-[#0B4F35] text-xs font-extrabold shadow-2xs">
              <Sparkles size={13} className="text-emerald-600" />
              <span>100% Free to Use • Web, Mobile &amp; WhatsApp AI Control</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[54px] font-black tracking-tight text-slate-900 leading-[1.1]">
              Discover Matched Jobs &amp;{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#0B4F35] via-[#168058] to-emerald-600">
                Apply Smarter
              </span>{" "}
              with JobHunt AI
            </h1>

            <p className="text-sm sm:text-base lg:text-lg text-slate-600 leading-relaxed max-w-2xl mx-auto">
              Parse your CV with Deep ATS scoring, scan 5 live job sources across Pakistan &amp; Global Remote, automate eligible applications with built-in Ease Apply safety guards, and manage everything from your Inbox or WhatsApp.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onSignUp}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-sm sm:text-base font-extrabold shadow-lg shadow-[#0B4F35]/20 transition cursor-pointer"
              >
                <span>Start Free</span>
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                onClick={() => setDemoModalOpen(true)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white hover:bg-emerald-50 text-slate-800 hover:text-[#0B4F35] border border-slate-300 hover:border-emerald-300 text-sm sm:text-base font-extrabold shadow-xs transition cursor-pointer"
              >
                <Play size={16} className="text-[#0B4F35]" />
                <span>Watch Demo / Preview</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2 text-xs font-semibold text-slate-500">
              {[
                "No credit card required",
                "IT & Non-IT Pakistan + Remote",
                "Strict CV & Blocked-Portal Guards",
                "PKT-Accurate Auto-Scan",
              ].map((pt) => (
                <span key={pt} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>{pt}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Interactive Workspace Preview Frame */}
          <div id="preview" className="scroll-mt-24 max-w-5xl mx-auto">
            <div className="rounded-3xl border border-slate-200/90 bg-white shadow-[0_24px_64px_rgba(6,56,37,0.12)] overflow-hidden">
              {/* Browser Top Chrome + Interactive Tab Bar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-400" />
                  <span className="w-3 h-3 rounded-full bg-amber-400" />
                  <span className="w-3 h-3 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-[11px] font-bold text-slate-500 truncate">
                    jobhunt-ai.app / workspace
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {PREVIEW_TABS.map((t) => {
                    const Icon = t.icon;
                    const active = previewTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setPreviewTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                          active
                            ? "bg-[#0B4F35] text-white shadow-xs"
                            : "bg-white hover:bg-emerald-50 text-slate-600 hover:text-[#0B4F35] border border-slate-200"
                        }`}
                      >
                        <Icon size={13} />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mini Royal Green Sidebar + Live Interactive Preview Body */}
              <div className="grid grid-cols-1 lg:grid-cols-12">
                <div className="hidden lg:flex lg:col-span-3 flex-col justify-between p-4 bg-gradient-to-b from-[#0B4F35] via-[#08422C] to-[#063825] text-white border-r border-[#146C4B]">
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-[#146C4B]/75">
                      <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center">
                        <Briefcase size={14} className="text-emerald-200" />
                      </div>
                      <span className="text-sm font-extrabold">
                        JobHunt <span className="text-emerald-300">AI</span>
                      </span>
                    </div>
                    <div className="space-y-1">
                      {PREVIEW_TABS.map((t) => {
                        const Icon = t.icon;
                        const active = previewTab === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setPreviewTab(t.id)}
                            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer text-left ${
                              active
                                ? "bg-[#168058] text-white border border-emerald-300/40"
                                : "text-white/80 hover:bg-white/10"
                            }`}
                          >
                            <Icon size={14} />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#052E1E]/70 border border-[#146C4B]/75 text-[11px] text-emerald-100/85">
                    Royal Green Workspace • Light, Dark &amp; 7 Accent Themes
                  </div>
                </div>

                <div className="lg:col-span-9 p-4 sm:p-5 bg-[#F8FBFA] min-h-[290px]">
                  <WorkspacePreviewContent activeTab={previewTab} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. FEATURE GRID */}
      <RevealSection id="features" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white scroll-mt-16">
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="max-w-2xl mx-auto text-center space-y-2.5">
            <span className="text-xs font-extrabold uppercase tracking-widest text-[#168058]">
              Built for Real Job Seekers
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Everything You Need to Land Your Next Role Faster
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              No fluff — every capability below is engineered directly into the JobHunt AI workspace.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {CORE_FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl bg-[#F9FCFB] hover:bg-white border border-slate-200/90 hover:border-emerald-300 shadow-2xs hover:shadow-md p-6 space-y-3 transition"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[#0B4F35] text-white flex items-center justify-center shadow-xs">
                    <Icon size={20} />
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">{feat.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </RevealSection>

      {/* 4. DARK CONTRAST HIGHLIGHT BAND (HOW IT WORKS) */}
      <RevealSection
        id="how-it-works"
        className="py-16 sm:py-22 px-4 sm:px-6 lg:px-8 scroll-mt-16 bg-gradient-to-br from-[#062E20] via-[#0A2229] to-[#0B1320] text-white"
      >
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
                <Radar size={13} /> End-to-End Automation
              </span>
              <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
                From CV Upload to Matched Applications in 4 Simple Steps
              </h2>
              <p className="text-sm sm:text-base text-slate-300">
                Strict user-scoped isolation, PKT-accurate schedules, and instant cross-device live sync.
              </p>
            </div>
            <button
              type="button"
              onClick={onSignUp}
              className="self-start lg:self-auto inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#168058] hover:bg-[#1C9467] border border-emerald-300/35 text-white text-sm font-extrabold transition cursor-pointer shrink-0"
            >
              <span>Create Free Workspace</span>
              <ArrowRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 p-5 space-y-3 transition"
              >
                <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-emerald-400/20 border border-emerald-300/35 text-emerald-300 font-mono text-xs font-extrabold">
                  STEP {item.step}
                </span>
                <h3 className="text-base font-extrabold text-white">{item.title}</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </RevealSection>

      {/* 5. HONEST PROOF / METRICS & CREATOR CONNECT STRIP */}
      <RevealSection className="py-14 sm:py-16 px-4 sm:px-6 lg:px-8 bg-[#F7FAF9]">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Current Pricing", value: "100% Free", sub: "No credit card required" },
              { label: "Success Rate", value: "70%", sub: "Targeted CV-to-job matching" },
              { label: "User Rating", value: "3.8 / 5", sub: "Honest early-access rating" },
              { label: "Job Sources", value: "5 Sources", sub: "IT & Non-IT • PKT Synced" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 text-center space-y-1"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </p>
                <p className="text-2xl sm:text-3xl font-black text-[#0B4F35]">{stat.value}</p>
                <p className="text-xs text-slate-500">{stat.sub}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm sm:text-base font-extrabold text-slate-900">
                Built &amp; Maintained by Muhammad Ali — JobHunt AI
              </p>
              <p className="text-xs sm:text-sm text-slate-500">
                Explore the developer profile, source repositories, and live portfolio:
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Muhammad Ali's LinkedIn profile in a new tab"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs font-bold transition"
              >
                <Link2 size={14} />
                <span>LinkedIn</span>
                <ExternalLink size={11} className="opacity-80" />
              </a>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Muhammad Ali's GitHub profile in a new tab"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
              >
                <GitBranch size={14} />
                <span>GitHub</span>
                <ExternalLink size={11} className="opacity-80" />
              </a>
              <a
                href={PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Muhammad Ali's Portfolio website in a new tab"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-bold transition"
              >
                <Globe size={14} />
                <span>Portfolio</span>
                <ExternalLink size={11} className="opacity-80" />
              </a>
            </div>
          </div>
        </div>
      </RevealSection>

      {/* 6. PLANS PREVIEW (FREE ACTIVE, PAID LOCKED IN PKR) */}
      <RevealSection id="pricing" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white scroll-mt-16">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="max-w-2xl mx-auto text-center space-y-2.5">
            <span className="text-xs font-extrabold uppercase tracking-widest text-[#168058]">
              Transparent Plans (PKR)
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Start Completely Free Today
            </h2>
            <p className="text-xs sm:text-sm font-bold text-[#0B4F35] bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 inline-block">
              Currently this app is completely free to use; in the future it may move to a subscription model.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Free Plan */}
            <div className="rounded-2xl bg-white border-2 border-[#0B4F35] shadow-md p-6 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">Free Plan</h3>
                    <p className="text-xs text-slate-500">Active for all registered users</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Active
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-black text-slate-900">PKR 0</span>
                  <span className="text-xs font-semibold text-slate-500">/ month</span>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-700">
                  {[
                    "5 Job Discovery Sources (IT & Non-IT)",
                    "CV Upload, Skill Extraction & Deep ATS",
                    "Ease Apply Queue & Safety Guards",
                    "Inbox, Email & WhatsApp AI Controls",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                onClick={onSignUp}
                className="w-full py-3 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-sm font-extrabold transition cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <span>Get Started Free</span>
                <ArrowRight size={15} />
              </button>
            </div>

            {/* Pro Plan (Locked) */}
            <div className="rounded-2xl bg-slate-50/70 border border-slate-200 p-6 flex flex-col justify-between gap-6 opacity-85">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-1.5">
                      <Crown size={16} className="text-amber-600" /> Pro Plan
                    </h3>
                    <p className="text-xs text-slate-500">For high-volume applicants</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-200 text-slate-700">
                    <Lock size={10} /> Coming Soon
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-black text-slate-900">PKR 1,500</span>
                  <span className="text-xs font-semibold text-slate-500">/ month</span>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-600">
                  {[
                    "Priority Daily Scan Scheduling",
                    "Extended Ease Apply Daily Cap",
                    "Advanced Match & Skill Insights",
                    "Priority Email & Chat Support",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-slate-400 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled
                className="w-full py-3 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
              >
                <Lock size={13} />
                <span>Locked — Coming Soon</span>
              </button>
            </div>

            {/* Business Plan (Locked) */}
            <div className="rounded-2xl bg-slate-50/70 border border-slate-200 p-6 flex flex-col justify-between gap-6 opacity-85">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">Business Plan</h3>
                    <p className="text-xs text-slate-500">For career teams &amp; mentors</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-200 text-slate-700">
                    <Lock size={10} /> Coming Soon
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-black text-slate-900">PKR 4,500</span>
                  <span className="text-xs font-semibold text-slate-500">/ month</span>
                </div>
                <ul className="space-y-2 text-xs sm:text-sm text-slate-600">
                  {[
                    "Everything in Pro Plan",
                    "Multi-Profile & Team Management",
                    "Custom Recruitment Analytics",
                    "Dedicated Account Support",
                  ].map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <CheckCircle2 size={15} className="text-slate-400 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled
                className="w-full py-3 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
              >
                <Lock size={13} />
                <span>Locked — Coming Soon</span>
              </button>
            </div>
          </div>
        </div>
      </RevealSection>

      {/* 7. PUBLIC MOBILE APP DOWNLOAD SECTION (SYNCED 5-SCREEN CAROUSEL + LOCKED APK) */}
      <RevealSection
        id="download-app"
        className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[#F2FAF6] border-y border-emerald-100 scroll-mt-16"
      >
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Left Info & Locked Download Buttons */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-13 h-13 rounded-2xl bg-[#0B4F35] p-0.5 shadow-md shrink-0 overflow-hidden">
                  {!logoError ? (
                    <img
                      src="/mobile-preview/app-logo.png"
                      alt="JobHunt AI Mobile App"
                      onError={() => setLogoError(true)}
                      className="w-full h-full object-cover rounded-[14px]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white">
                      <Smartphone size={24} />
                    </div>
                  )}
                </div>
                <div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                    <Lock size={11} /> Currently unavailable — Coming soon
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-1">
                    JobHunt AI Mobile App (Android APK)
                  </h2>
                </div>
              </div>

              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Carry your entire job search in your pocket. The upcoming Android APK shares your exact PostgreSQL account, CVs, sources, Auto-Scan timer, and WhatsApp alerts with zero duplicate setup.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                {[
                  "One-tap live scans across Sources 1–5",
                  "Upload PDF/DOCX CVs & inspect extracted skills",
                  "Bring your own Groq / Gemini / Ollama key",
                  "Persistent login with real-time Web sync",
                ].map((pt) => (
                  <div
                    key={pt}
                    className="rounded-xl bg-white border border-slate-200/90 px-3.5 py-2.5 flex items-center gap-2 font-semibold text-slate-700"
                  >
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                    <span>{pt}</span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-200 text-slate-600 border border-slate-300 text-xs sm:text-sm font-extrabold cursor-not-allowed"
                >
                  <Lock size={14} />
                  <Download size={14} />
                  <span>Android APK — Currently unavailable</span>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white text-slate-500 border border-slate-200 text-xs font-bold cursor-not-allowed"
                >
                  <Lock size={13} />
                  <span>Play Store — Coming soon</span>
                </button>
              </div>
            </div>

            {/* Right 5-Screen Mobile Showcase Carousel */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div className="w-full max-w-sm bg-white rounded-3xl border border-slate-200/90 shadow-lg p-4 sm:p-5 flex flex-col items-center space-y-3.5">
                <div className="w-full flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B4F35]">
                      5-Screen Preview
                    </p>
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {slideIdx + 1} / {MOBILE_SCREENS.length} • {currentSlide.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCarouselPaused((p) => !p)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer shrink-0"
                  >
                    {carouselPaused ? <Play size={12} /> : <Pause size={12} />}
                    <span>{carouselPaused ? "Play" : "Auto"}</span>
                  </button>
                </div>

                <div className="w-full flex items-center justify-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous mobile screen"
                    onClick={() =>
                      setSlideIdx((p) => (p - 1 + MOBILE_SCREENS.length) % MOBILE_SCREENS.length)
                    }
                    className="w-9 h-9 rounded-full bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-700 hover:text-[#0B4F35] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronLeft size={18} />
                  </button>

                  <div
                    onMouseEnter={() => setCarouselHover(true)}
                    onMouseLeave={() => {
                      setCarouselHover(false);
                      if (isDragging) handlePointerEnd();
                    }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerEnd}
                    onPointerCancel={handlePointerEnd}
                    className="relative w-[225px] sm:w-[248px] rounded-[2.3rem] p-2.5 shadow-[0_20px_48px_rgba(6,56,37,0.28)] select-none touch-pan-y cursor-grab active:cursor-grabbing shrink-0"
                    style={{
                      background:
                        "linear-gradient(145deg, #1e293b 0%, #090d16 60%, #1e293b 100%)",
                      border: "2px solid #334155",
                    }}
                  >
                    <div className="absolute top-3.5 left-1/2 -translate-x-1/2 z-20 w-18 h-3.5 rounded-full bg-black/90 border border-slate-700/70 flex items-center justify-center gap-1.5 pointer-events-none">
                      <span className="w-7 h-1 rounded-full bg-slate-700" />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/70" />
                    </div>

                    <div
                      className="relative w-full aspect-[9/19.5] rounded-[1.75rem] overflow-hidden"
                      style={{ backgroundColor: "#070b14" }}
                    >
                      <div
                        className={`flex h-full w-full ${
                          isDragging ? "" : "transition-transform duration-700 ease-in-out"
                        }`}
                        style={{
                          transform: `translate3d(calc(-${slideIdx * 100}% + ${dragOffsetX}px), 0, 0)`,
                        }}
                      >
                        {MOBILE_SCREENS.map((sc, i) => (
                          <div key={sc.id} className="w-full h-full shrink-0 overflow-hidden">
                            <img
                              src={sc.src}
                              alt={sc.title}
                              draggable={false}
                              className={`w-full h-full object-cover object-top select-none ${
                                i === slideIdx && !prefersReducedMotion
                                  ? `jh-mobile-drift ${driftPaused ? "jh-mobile-drift-paused" : ""}`
                                  : ""
                              }`}
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="mt-2 flex justify-center pointer-events-none">
                      <span className="w-20 h-1 rounded-full bg-slate-500/70" />
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Next mobile screen"
                    onClick={() => setSlideIdx((p) => (p + 1) % MOBILE_SCREENS.length)}
                    className="w-9 h-9 rounded-full bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-700 hover:text-[#0B4F35] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>

                <p className="text-xs text-slate-600 text-center min-h-[32px] px-2">
                  {currentSlide.subtitle}
                </p>

                <div className="flex items-center justify-center gap-2">
                  {MOBILE_SCREENS.map((sc, i) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSlideIdx(i)}
                      aria-label={`View ${sc.title}`}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        i === slideIdx
                          ? "w-7 bg-[#0B4F35]"
                          : "w-2.5 bg-slate-300 hover:bg-slate-400"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>

      {/* 8. FAQ ACCORDION */}
      <RevealSection id="faq" className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-white scroll-mt-16">
        <div className="max-w-3xl mx-auto space-y-8">
          <div className="text-center space-y-2">
            <span className="text-xs font-extrabold uppercase tracking-widest text-[#168058]">
              FAQ
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl bg-white overflow-hidden">
            {LANDING_FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q} className="px-5 py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-3 text-left text-sm sm:text-base font-extrabold text-slate-900 hover:text-[#0B4F35] transition cursor-pointer"
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp size={18} className="text-[#0B4F35] shrink-0" />
                    ) : (
                      <ChevronDown size={18} className="text-slate-400 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-xs sm:text-sm text-slate-600 leading-relaxed pr-4">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </RevealSection>

      {/* 9. FINAL ROYAL GREEN CTA BAND */}
      <section className="py-14 sm:py-18 px-4 sm:px-6 lg:px-8 bg-gradient-to-r from-[#0B4F35] via-[#0D5D3F] to-[#063825] text-white">
        <div className="max-w-4xl mx-auto text-center space-y-5">
          <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
            Ready to Automate Your Job Search?
          </h2>
          <p className="text-sm sm:text-base text-emerald-100/85 max-w-2xl mx-auto">
            Create your free JobHunt AI account in under a minute, upload your CV, and start discovering high-match opportunities right away.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={onSignUp}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white hover:bg-emerald-50 text-[#0B4F35] text-sm sm:text-base font-black shadow-lg transition cursor-pointer"
            >
              <span>Create Free Account</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/25 text-white text-sm sm:text-base font-bold transition cursor-pointer"
            >
              <span>Sign In</span>
            </button>
          </div>
        </div>
      </section>

      {/* 10. FOOTER */}
      <footer className="bg-[#061812] text-slate-300 py-12 px-4 sm:px-6 lg:px-8 border-t border-[#146C4B]/40">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#168058] text-white flex items-center justify-center">
                  <Briefcase size={18} />
                </div>
                <span className="text-lg font-black text-white">
                  JobHunt <span className="text-emerald-400">AI</span>
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm">
                AI-powered job discovery, ATS CV analysis, guarded Ease Apply automation, and WhatsApp career controls — built by Muhammad Ali.
              </p>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-xs sm:text-sm">
              <p className="font-extrabold text-white uppercase tracking-wider text-[11px]">
                Product
              </p>
              <div className="flex flex-col gap-1.5">
                {NAV_LINKS.map((l) => (
                  <a key={l.href} href={l.href} className="text-slate-400 hover:text-emerald-300">
                    {l.label}
                  </a>
                ))}
                <button
                  type="button"
                  onClick={onAdminLogin}
                  className="text-left text-slate-400 hover:text-amber-300 cursor-pointer"
                >
                  Admin Portal
                </button>
              </div>
            </div>

            <div className="md:col-span-4 space-y-2.5 text-xs sm:text-sm">
              <p className="font-extrabold text-white uppercase tracking-wider text-[11px]">
                Legal &amp; Contact
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <button
                  type="button"
                  onClick={() => setLegalModal("privacy")}
                  className="text-slate-400 hover:text-emerald-300 cursor-pointer"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModal("terms")}
                  className="text-slate-400 hover:text-emerald-300 cursor-pointer"
                >
                  Terms of Service
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModal("cookies")}
                  className="text-slate-400 hover:text-emerald-300 cursor-pointer"
                >
                  Cookie Policy
                </button>
              </div>
              <p className="text-xs text-slate-400 pt-1">
                Support:{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="text-emerald-300 hover:underline">
                  {SUPPORT_EMAIL}
                </a>
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <a href={LINKEDIN_URL} target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-white underline">
                  LinkedIn
                </a>
                <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-white underline">
                  GitHub
                </a>
                <a href={PORTFOLIO_URL} target="_blank" rel="noopener noreferrer" className="text-slate-300 hover:text-white underline">
                  Portfolio
                </a>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>© 2026 JobHunt AI. All rights reserved.</span>
            <span>Built by Muhammad Ali for job seekers.</span>
          </div>
        </div>
      </footer>

      {/* INTERACTIVE DEMO / PREVIEW MODAL */}
      {demoModalOpen && (
        <div
          onClick={() => setDemoModalOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                  Interactive Workspace Preview
                </h3>
                <p className="text-xs text-slate-500">
                  Click any module below to explore how JobHunt AI works before signing up.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDemoModalOpen(false)}
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-2">
              {PREVIEW_TABS.map((t) => {
                const Icon = t.icon;
                const active = previewTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPreviewTab(t.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      active
                        ? "bg-[#0B4F35] text-white"
                        : "bg-white text-slate-700 border border-slate-200 hover:bg-emerald-50"
                    }`}
                  >
                    <Icon size={14} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-5 overflow-y-auto bg-[#F8FBFA] flex-1">
              <WorkspacePreviewContent activeTab={previewTab} />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500">
                100% Free to start — create your account in seconds.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDemoModalOpen(false);
                    onSignIn();
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoModalOpen(false);
                    onSignUp();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0B4F35] hover:bg-[#083F2A] text-white text-xs font-extrabold cursor-pointer"
                >
                  Start Free →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LEGAL MODALS */}
      {legalModal && (
        <div
          onClick={() => setLegalModal(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Scale size={16} className="text-[#0B4F35]" />
                {legalModal === "privacy"
                  ? "Privacy Policy"
                  : legalModal === "terms"
                  ? "Terms of Service"
                  : "Cookie Policy"}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {legalModal === "privacy" ? (
                <>
                  <p>
                    <strong className="text-slate-900">Account-Scoped Data:</strong> All uploaded CVs, tracked jobs, Ease Apply logs, inbox items, and preferences are strictly isolated to your authenticated account.
                  </p>
                  <p>
                    <strong className="text-slate-900">Zero Unauthorized Sharing:</strong> We never sell your personal details, email addresses, or resume contents to third parties.
                  </p>
                </>
              ) : legalModal === "terms" ? (
                <>
                  <p>
                    <strong className="text-slate-900">Responsible Automation:</strong> Ease Apply respects blocked portals (Indeed/LinkedIn), enforces a 4-retry safety cap, and requires explicit CV selection and email consent.
                  </p>
                  <p>
                    <strong className="text-slate-900">Free Access Notice:</strong> JobHunt AI is currently completely free to use; any future optional subscription plans will be clearly communicated beforehand.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-slate-900">Essential Storage Only:</strong> JobHunt AI uses browser storage solely for auth tokens, theme selection, and Asia/Karachi regional formatting — zero advertising trackers.
                  </p>
                </>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="px-4 py-2 rounded-xl bg-[#0B4F35] text-white text-xs font-bold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
