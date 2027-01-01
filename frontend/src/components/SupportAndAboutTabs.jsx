import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitBranch,
  Globe,
  Headphones,
  HelpCircle,
  Info,
  Lightbulb,
  Link2,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Play,
  RefreshCw,
  Rocket,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import {
  fetchUserSupportChat,
  sendUserSupportChat,
  submitBugReport,
  submitSupportContact,
} from "../api";
import { formatDateTimeInZone } from "../utils/dateTimeFormat";

const SUPPORT_EMAIL = "aliiqbal1125@gmail.com";
const LINKEDIN_URL = "https://www.linkedin.com/in/muhammad-ali-73aba1301/";
const GITHUB_URL = "https://github.com/Ali-18-0";
const PORTFOLIO_URL = "https://frabjous-cupcake-4bb30b.netlify.app/";

const FAQS = [
  {
    q: "How does Ease Apply work in JobHunt AI?",
    a: "Ease Apply checks each discovered job's apply channel (Email Apply, ATS Form/Playwright, or Blocked Portal like Indeed/LinkedIn), enforces CV selection and your email consent toggle, and lets you queue, approve, or auto-apply with a hard 4-retry safety cap.",
  },
  {
    q: "Why do I need a CV uploaded before using Ease Apply?",
    a: "JobHunt AI enforces strict CV security gating so applications are never sent without an active resume. If you upload multiple CVs, you explicitly choose which CV is attached to Ease Apply.",
  },
  {
    q: "How do I connect WhatsApp AI Agent and Voice Notes?",
    a: "Add your WhatsApp number in Email & WhatsApp Alerts (or during Onboarding) and toggle WhatsApp digests ON. You can send text commands, PDF/DOCX CVs, or Urdu/English voice notes directly in WhatsApp chat.",
  },
  {
    q: "Why am I not getting relevant jobs from some sources?",
    a: "Open AI & Sources to verify your active IT vs Non-IT track, target city or Overall Pakistan scope, and ensure Sources 1–5 have valid keys or toggles enabled. Adding a Groq API key unlocks deeper AI query filtering and match scoring.",
  },
  {
    q: "Is JobHunt AI free to use?",
    a: "Yes — JobHunt AI is currently completely free to use, including job scanning, CV ATS checking, Ease Apply controls, Inbox tracking, and WhatsApp integration.",
  },
  {
    q: "How do I improve my CV ATS match score?",
    a: "Open Upload CV and click Run Deep ATS. JobHunt AI checks headings, contact details, action verbs, quantifiable impact, and missing role keywords so you can tailor your CV before applying.",
  },
];

export function AboutJobHuntTab({ stats, jobs = [], onOpenLegalModal }) {
  const [cookieModalOpen, setCookieModalOpen] = useState(false);

  const liveJobsCount = Number(stats?.total_jobs ?? jobs.length ?? 0);
  const jobsExploredLabel =
    liveJobsCount > 0 ? `${liveJobsCount.toLocaleString()}+` : "500+";

  return (
    <div className="space-y-4">
      {/* HERO BANNER */}
      <div className="rounded-2xl bg-gradient-to-r from-[#EDE9FE] via-[#F5F3FF] to-[#EEF2FF] border border-[#DDD6FE] p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-8 flex flex-col sm:flex-row sm:items-start gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-md">
              <Briefcase size={30} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                About <span className="text-[#5B4CE6]">JobHunt AI</span>
              </h2>
              <p className="text-sm font-bold text-slate-800">
                Your Smart Job Search &amp; Auto Apply Assistant
              </p>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
                JobHunt AI is an AI-powered career platform built to help job seekers discover matched opportunities, verify CV ATS readiness, manage Ease Apply workflows, and control alerts across Web, Mobile, and WhatsApp — all in one place.
              </p>
            </div>
          </div>

          <div className="lg:col-span-4 flex justify-center lg:justify-end">
            <div className="w-full max-w-[230px] rounded-2xl bg-[#0F172A] border border-slate-700 p-4 text-center shadow-lg">
              <div className="w-10 h-10 rounded-xl bg-[#5B4CE6] text-white flex items-center justify-center mx-auto mb-2 shadow-sm">
                <Briefcase size={20} />
              </div>
              <p className="text-sm font-extrabold text-white tracking-tight">JobHunt AI</p>
              <p className="text-[11px] text-slate-300 mt-0.5">Smart Matching • ATS • Ease Apply</p>
              <div className="mt-3 h-1.5 w-24 rounded-full bg-emerald-400/70 mx-auto" />
            </div>
          </div>
        </div>
      </div>

      {/* 3-CARD KPI STRIP (NO 10K+ Active Users) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
            <Briefcase size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xl sm:text-2xl font-black text-slate-900 leading-none">
              {jobsExploredLabel}
            </p>
            <p className="text-xs font-semibold text-slate-500 mt-1">Jobs Explored</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xl sm:text-2xl font-black text-slate-900 leading-none">70%</p>
            <p className="text-xs font-semibold text-slate-500 mt-1">Success Rate</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
            <Star size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xl sm:text-2xl font-black text-slate-900 leading-none">3.8/5</p>
            <p className="text-xs font-semibold text-slate-500 mt-1">User Rating</p>
          </div>
        </div>
      </div>

      {/* 3-CARD CONTENT GRID: MISSION, KEY FEATURES, APP DETAILS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Our Mission */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Rocket size={18} className="text-[#5B4CE6]" />
              Our Mission
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              To empower every job seeker with smart AI discovery, transparent ATS feedback, ethical auto-apply safeguards, and effortless multi-device control so they land their next role faster.
            </p>
          </div>
          <div className="rounded-xl bg-[#F5F3FF] border border-indigo-200/75 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0">
              <ShieldCheck size={18} />
            </div>
            <p className="text-xs font-semibold text-slate-700 leading-snug">
              Built with privacy-first architecture — strictly scoped to your account with zero unauthorized sharing.
            </p>
          </div>
        </div>

        {/* Key Features */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles size={18} className="text-[#5B4CE6]" />
            Key Features
          </h3>
          <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700">
            {[
              "Smart Job Search with AI Matching",
              "Ease Apply with CV & Portal Guards",
              "ATS-Proof CV Readiness Checker",
              "WhatsApp AI Agent & Voice Notes",
              "Detailed Analytics & Inbox Tracking",
              "Responsive Web & Mobile Experience",
            ].map((feat) => (
              <li key={feat} className="flex items-start gap-2">
                <CheckCircle2 size={15} className="text-[#5B4CE6] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* App Details */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Info size={18} className="text-[#5B4CE6]" />
            App Details
          </h3>
          <div className="divide-y divide-slate-100 text-xs sm:text-sm">
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Version</span>
              <span className="font-bold text-slate-900">v1.0.0</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Release Date</span>
              <span className="font-bold text-slate-900">December 2026</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Developer</span>
              <span className="font-bold text-slate-900 text-right">Muhammad Ali / JobHunt AI</span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Website</span>
              <span className="font-bold text-[#5B4CE6] inline-flex items-center gap-1">
                <Globe size={13} /> jobhunt-ai.app
              </span>
            </div>
            <div className="py-2 flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Email</span>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="font-bold text-[#5B4CE6] hover:underline truncate"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM 2-CARD ROW: CONNECT WITH US (LinkedIn + GitHub ONLY) & LEGAL */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Connect With Us */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Globe size={17} className="text-[#5B4CE6]" />
              Connect With Us
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Follow Muhammad Ali &amp; JobHunt AI updates on LinkedIn, GitHub, and Portfolio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <a
              href={LINKEDIN_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Muhammad Ali's LinkedIn profile in a new tab"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A66C2] hover:bg-[#004182] text-white text-xs sm:text-sm font-bold shadow-xs transition"
            >
              <Link2 size={15} />
              <span>LinkedIn</span>
              <ExternalLink size={12} className="opacity-80" />
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Muhammad Ali's GitHub profile in a new tab"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-slate-700 text-xs sm:text-sm font-bold shadow-xs transition"
            >
              <GitBranch size={15} />
              <span>GitHub</span>
              <ExternalLink size={12} className="opacity-80" />
            </a>
            <a
              href={PORTFOLIO_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Muhammad Ali's Portfolio website in a new tab"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs sm:text-sm font-bold shadow-xs transition"
            >
              <Globe size={15} />
              <span>Portfolio</span>
              <ExternalLink size={12} className="opacity-80" />
            </a>
          </div>
        </div>

        {/* Legal */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <ShieldCheck size={17} className="text-[#5B4CE6]" />
              Legal
            </h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs sm:text-sm font-bold text-[#5B4CE6]">
              <button
                type="button"
                onClick={() => onOpenLegalModal?.("privacy")}
                className="hover:underline cursor-pointer"
              >
                Privacy Policy
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => onOpenLegalModal?.("terms")}
                className="hover:underline cursor-pointer"
              >
                Terms of Service
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => setCookieModalOpen(true)}
                className="hover:underline cursor-pointer"
              >
                Cookie Policy
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            © 2026 JobHunt AI. All rights reserved. Built by Muhammad Ali for job seekers.
          </p>
        </div>
      </div>

      {/* COOKIE POLICY MODAL */}
      {cookieModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Scale size={16} className="text-[#5B4CE6]" />
                Cookie Policy
              </h3>
              <button
                type="button"
                onClick={() => setCookieModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              <p>
                <strong className="text-slate-900">Essential Browser Storage Only:</strong> JobHunt AI uses session storage and local storage strictly for authentication tokens, active tab restoration, theme selection, and Asia/Karachi regional formatting.
              </p>
              <p>
                <strong className="text-slate-900">Zero Advertising Trackers:</strong> We do not use third-party ad networks, behavioral tracking cookies, or cross-site trackers.
              </p>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setCookieModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold cursor-pointer"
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

export function HelpAndSupportTab({
  user,
  openLiveChatSignal = 0,
  onOpenLegalModal,
  showToast,
}) {
  const faqSectionRef = useRef(null);
  const [openFaqIndices, setOpenFaqIndices] = useState({ 0: true });

  // Support Ticket inline form
  const [ticketForm, setTicketForm] = useState({
    category: "General Question",
    subject: "",
    message: "",
  });
  const [ticketSending, setTicketSending] = useState(false);
  const [ticketStatus, setTicketStatus] = useState(null);

  // Contact Support Modal
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [contactForm, setContactForm] = useState({ subject: "", message: "" });
  const [contactSending, setContactSending] = useState(false);
  const [contactFeedback, setContactFeedback] = useState(null);

  // Report a Bug Modal
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [bugMessage, setBugMessage] = useState("");
  const [bugSending, setBugSending] = useState(false);
  const [bugFeedback, setBugFeedback] = useState(null);

  // Resource Guide Modal
  const [guideModal, setGuideModal] = useState(null); // "guide" | "troubleshoot" | null

  // In-App Live Chat Drawer/Modal
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (openLiveChatSignal > 0) {
      setChatOpen(true);
    }
  }, [openLiveChatSignal]);

  useEffect(() => {
    if (!chatOpen) return;
    let active = true;
    const loadChat = async (silent = false) => {
      if (!silent) setChatLoading(true);
      try {
        const rows = await fetchUserSupportChat(true);
        if (active) {
          setChatMessages(Array.isArray(rows) ? rows : []);
          setChatError("");
        }
      } catch (err) {
        if (active && !silent) {
          setChatError(err?.response?.data?.detail || "Could not load chat messages.");
        }
      } finally {
        if (active && !silent) setChatLoading(false);
      }
    };
    loadChat(false);
    const id = setInterval(() => loadChat(true), 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [chatOpen]);

  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatMessages.length, chatOpen]);

  const handleToggleFaq = (idx) => {
    setOpenFaqIndices((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleExpandAllFaqs = () => {
    const allOpen = FAQS.every((_, i) => openFaqIndices[i]);
    const next = {};
    FAQS.forEach((_, i) => {
      next[i] = !allOpen;
    });
    setOpenFaqIndices(next);
  };

  const handleBrowseFaqs = () => {
    setOpenFaqIndices({ 0: true, 1: true });
    faqSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSubmitTicket = async (e) => {
    e.preventDefault();
    if (!ticketForm.message.trim() || ticketForm.message.trim().length < 3) {
      setTicketStatus({ type: "error", text: "Please describe your issue (at least 3 characters)." });
      return;
    }
    setTicketSending(true);
    setTicketStatus(null);
    try {
      const res = await submitSupportContact({
        category: ticketForm.category,
        subject: ticketForm.subject.trim() || ticketForm.category,
        message: ticketForm.message.trim(),
      });
      setTicketForm({ category: "General Question", subject: "", message: "" });
      setTicketStatus({ type: "success", text: res?.message || `Ticket sent to ${SUPPORT_EMAIL}.` });
      showToast?.("success", res?.message || "Support ticket submitted!");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to submit support ticket.";
      setTicketStatus({ type: "error", text: msg });
      showToast?.("error", msg);
    } finally {
      setTicketSending(false);
    }
  };

  const handleSubmitContactModal = async (e) => {
    e.preventDefault();
    if (!contactForm.message.trim() || contactForm.message.trim().length < 3) {
      setContactFeedback({ type: "error", text: "Please enter a message (at least 3 characters)." });
      return;
    }
    setContactSending(true);
    setContactFeedback(null);
    try {
      const res = await submitSupportContact({
        category: "Contact Support",
        subject: contactForm.subject.trim() || "Direct Support Message",
        message: contactForm.message.trim(),
      });
      setContactFeedback({ type: "success", text: res?.message || `Sent to ${SUPPORT_EMAIL}.` });
      setContactForm({ subject: "", message: "" });
      showToast?.("success", res?.message || "Support message sent!");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to send support message.";
      setContactFeedback({ type: "error", text: msg });
    } finally {
      setContactSending(false);
    }
  };

  const handleSubmitBugModal = async (e) => {
    e.preventDefault();
    if (!bugMessage.trim() || bugMessage.trim().length < 3) {
      setBugFeedback({ type: "error", text: "Please describe the bug you found." });
      return;
    }
    setBugSending(true);
    setBugFeedback(null);
    try {
      const res = await submitBugReport({
        message: bugMessage.trim(),
        page: "JobHunt AI Web Workspace",
      });
      setBugFeedback({ type: "success", text: res?.message || `Bug report sent to ${SUPPORT_EMAIL}.` });
      setBugMessage("");
      showToast?.("success", res?.message || "Bug report submitted!");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to submit bug report.";
      setBugFeedback({ type: "error", text: msg });
    } finally {
      setBugSending(false);
    }
  };

  const handleSendChatMessage = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatSending(true);
    setChatError("");
    try {
      const created = await sendUserSupportChat(text);
      setChatMessages((prev) => [...prev, created]);
      setChatInput("");
    } catch (err) {
      setChatError(err?.response?.data?.detail || "Failed to send message.");
    } finally {
      setChatSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ONLINE SUPPORT HOURS BADGE BAR */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200/90 shadow-xs px-4 py-3">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
          <Headphones size={16} className="text-[#5B4CE6]" />
          <span>Need help with JobHunt AI? Reach our team anytime.</span>
        </div>
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Online Support • Mon–Sun, 9AM–11PM (PKT)
        </span>
      </div>

      {/* TOP 4 QUICK ACTION CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* 1. Browse FAQs */}
        <button
          type="button"
          onClick={handleBrowseFaqs}
          className="bg-white hover:bg-indigo-50/50 rounded-2xl border border-slate-200/90 hover:border-indigo-200 shadow-xs p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
              <BookOpen size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">Browse FAQs</p>
              <p className="text-[11px] text-slate-500 truncate">Find quick answers</p>
            </div>
          </div>
          <ArrowRight size={15} className="text-slate-400 shrink-0" />
        </button>

        {/* 2. Watch Tutorials (LOCKED / Coming Soon) */}
        <div
          aria-disabled="true"
          className="bg-slate-50 rounded-2xl border border-slate-200/90 p-4 flex items-center justify-between gap-3 opacity-75 cursor-not-allowed select-none"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-200/80 border border-slate-300 text-slate-500 flex items-center justify-center shrink-0">
              <Play size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-extrabold text-slate-700 truncate">Watch Tutorials</p>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full mt-0.5">
                <Lock size={9} /> Coming Soon
              </span>
            </div>
          </div>
          <Lock size={14} className="text-slate-400 shrink-0" />
        </div>

        {/* 3. Contact Support (Popup Modal) */}
        <button
          type="button"
          onClick={() => {
            setContactFeedback(null);
            setContactModalOpen(true);
          }}
          className="bg-white hover:bg-indigo-50/50 rounded-2xl border border-slate-200/90 hover:border-indigo-200 shadow-xs p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
              <MessageSquare size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">Contact Support</p>
              <p className="text-[11px] text-slate-500 truncate">Send feedback or inquiry</p>
            </div>
          </div>
          <ArrowRight size={15} className="text-slate-400 shrink-0" />
        </button>

        {/* 4. Report a Bug (Popup Modal) */}
        <button
          type="button"
          onClick={() => {
            setBugFeedback(null);
            setBugModalOpen(true);
          }}
          className="bg-white hover:bg-rose-50/60 rounded-2xl border border-slate-200/90 hover:border-rose-200 shadow-xs p-4 flex items-center justify-between gap-3 text-left transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
              <Bug size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-slate-900 truncate">Report a Bug</p>
              <p className="text-[11px] text-slate-500 truncate">Help us improve</p>
            </div>
          </div>
          <ArrowRight size={15} className="text-slate-400 shrink-0" />
        </button>
      </div>

      {/* MAIN 2-COLUMN BODY */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (7 COLS): FAQS + SUPPORT TICKET FORM */}
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* FAQs */}
          <div
            ref={faqSectionRef}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <HelpCircle size={18} className="text-[#5B4CE6]" />
                Frequently Asked Questions
              </h3>
              <button
                type="button"
                onClick={handleExpandAllFaqs}
                className="text-xs font-bold text-[#5B4CE6] hover:underline cursor-pointer"
              >
                {FAQS.every((_, i) => openFaqIndices[i]) ? "Collapse All" : "View All FAQs →"}
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {FAQS.map((item, idx) => {
                const isOpen = Boolean(openFaqIndices[idx]);
                return (
                  <div key={item.q} className="py-2.5">
                    <button
                      type="button"
                      onClick={() => handleToggleFaq(idx)}
                      className="w-full flex items-center justify-between gap-3 text-left text-xs sm:text-sm font-bold text-slate-800 hover:text-[#5B4CE6] transition cursor-pointer"
                    >
                      <span>{item.q}</span>
                      {isOpen ? (
                        <ChevronUp size={16} className="text-[#5B4CE6] shrink-0" />
                      ) : (
                        <ChevronDown size={16} className="text-slate-400 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed pr-4">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Support Ticket Form */}
          <form
            onSubmit={handleSubmitTicket}
            className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3.5"
          >
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <MessageSquare size={18} className="text-[#5B4CE6]" />
                Support Ticket
              </h3>
              <p className="text-xs text-slate-500">
                Create a support ticket — emailed directly to {SUPPORT_EMAIL}.
              </p>
            </div>

            {ticketStatus && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                  ticketStatus.type === "error"
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : "bg-emerald-50 border-emerald-200 text-emerald-700"
                }`}
              >
                {ticketStatus.type === "error" ? (
                  <AlertTriangle size={14} className="shrink-0" />
                ) : (
                  <CheckCircle2 size={14} className="shrink-0" />
                )}
                <span>{ticketStatus.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={ticketForm.category}
                onChange={(e) => setTicketForm((p) => ({ ...p, category: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
              >
                <option value="General Question">General Question</option>
                <option value="Ease Apply & Jobs">Ease Apply &amp; Jobs</option>
                <option value="CV & ATS Analysis">CV &amp; ATS Analysis</option>
                <option value="WhatsApp & Alerts">WhatsApp &amp; Alerts</option>
                <option value="Account & Security">Account &amp; Security</option>
                <option value="Bug Report">Bug Report</option>
              </select>

              <input
                type="text"
                placeholder="Subject"
                value={ticketForm.subject}
                onChange={(e) => setTicketForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6]"
              />
            </div>

            <textarea
              rows={3}
              required
              placeholder="Describe your issue..."
              value={ticketForm.message}
              onChange={(e) => setTicketForm((p) => ({ ...p, message: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6] resize-none"
            />

            <button
              type="submit"
              disabled={ticketSending}
              className="w-full py-2.5 px-4 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2 shadow-xs"
            >
              {ticketSending ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  Sending Ticket...
                </>
              ) : (
                <>
                  Submit Ticket
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>
        </div>

        {/* RIGHT COLUMN (5 COLS): CONTACT US + USEFUL RESOURCES */}
        <div className="xl:col-span-5 space-y-4 min-w-0">
          {/* Contact Us */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3.5">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Send size={17} className="text-[#5B4CE6]" />
                Contact Us
              </h3>
              <p className="text-xs text-slate-500">
                Still have questions? Our support team is here for you.
              </p>
            </div>

            {/* Email Support */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
                  <Mail size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900">Email Support</p>
                  <p className="text-[11px] text-slate-500 truncate">{SUPPORT_EMAIL}</p>
                </div>
              </div>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("JobHunt AI Support")}`}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-[#5B4CE6] border border-indigo-200 text-xs font-bold transition shrink-0"
              >
                Send Email
              </a>
            </div>

            {/* Live Chat (In-App Real-Time Admin Chat) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
                  <MessageCircle size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900">Live Chat</p>
                  <p className="text-[11px] text-slate-500">Chat directly with JobHunt AI Admin</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold transition cursor-pointer shrink-0 shadow-xs"
              >
                Start Chat
              </button>
            </div>

            {/* Telegram (LOCKED / Currently unavailable — Coming soon) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 opacity-75">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-200 border border-slate-300 text-slate-500 flex items-center justify-center shrink-0">
                  <Lock size={15} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-700">Telegram</p>
                  <p className="text-[11px] text-amber-700 font-semibold">
                    Currently unavailable — Coming soon
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 text-xs font-bold cursor-not-allowed shrink-0"
              >
                <Lock size={11} />
                Locked
              </button>
            </div>
          </div>

          {/* Useful Resources */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Lightbulb size={17} className="text-amber-500" />
                Useful Resources
              </h3>
              <p className="text-xs text-slate-500">Helpful guides to get the most out of JobHunt AI.</p>
            </div>

            <div className="divide-y divide-slate-100 text-xs sm:text-sm">
              <button
                type="button"
                onClick={() => setGuideModal("guide")}
                className="w-full py-2.5 flex items-center justify-between gap-2 text-left font-semibold text-slate-700 hover:text-[#5B4CE6] cursor-pointer"
              >
                <span>User Guide — Complete Guide to JobHunt AI</span>
                <ExternalLink size={14} className="text-slate-400 shrink-0" />
              </button>
              <div className="py-2.5 flex items-center justify-between gap-2 text-slate-400 select-none">
                <span>Video Tutorials — Learn with Examples</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200">
                  <Lock size={9} /> Soon
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGuideModal("troubleshoot")}
                className="w-full py-2.5 flex items-center justify-between gap-2 text-left font-semibold text-slate-700 hover:text-[#5B4CE6] cursor-pointer"
              >
                <span>Troubleshooting Guide — Common Issues</span>
                <ExternalLink size={14} className="text-slate-400 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => onOpenLegalModal?.("privacy")}
                className="w-full py-2.5 flex items-center justify-between gap-2 text-left font-semibold text-slate-700 hover:text-[#5B4CE6] cursor-pointer"
              >
                <span>Terms &amp; Privacy — Our Policies</span>
                <ExternalLink size={14} className="text-slate-400 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: CONTACT SUPPORT */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <MessageSquare size={16} className="text-[#5B4CE6]" />
                Contact Support
              </h3>
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitContactModal} className="p-5 space-y-3.5">
              <p className="text-xs text-slate-500">
                Your message or feedback will be emailed directly to <strong>{SUPPORT_EMAIL}</strong>.
              </p>
              {contactFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                    contactFeedback.type === "error"
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700"
                  }`}
                >
                  {contactFeedback.type === "error" ? (
                    <AlertTriangle size={14} className="shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="shrink-0" />
                  )}
                  <span>{contactFeedback.text}</span>
                </div>
              )}
              <input
                type="text"
                placeholder="Subject (optional)"
                value={contactForm.subject}
                onChange={(e) => setContactForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6]"
              />
              <textarea
                rows={4}
                required
                placeholder="Write your feedback or question..."
                value={contactForm.message}
                onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6] resize-none"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setContactModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={contactSending}
                  className="px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {contactSending ? "Sending..." : "Submit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REPORT A BUG */}
      {bugModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Bug size={16} className="text-rose-600" />
                Report a Bug
              </h3>
              <button
                type="button"
                onClick={() => setBugModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitBugModal} className="p-5 space-y-3.5">
              <p className="text-xs text-slate-500">
                Tell us what went wrong — this report is emailed straight to <strong>{SUPPORT_EMAIL}</strong>.
              </p>
              {bugFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                    bugFeedback.type === "error"
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700"
                  }`}
                >
                  {bugFeedback.type === "error" ? (
                    <AlertTriangle size={14} className="shrink-0" />
                  ) : (
                    <CheckCircle2 size={14} className="shrink-0" />
                  )}
                  <span>{bugFeedback.text}</span>
                </div>
              )}
              <textarea
                rows={4}
                required
                placeholder="Describe the bug, steps to reproduce, or error message..."
                value={bugMessage}
                onChange={(e) => setBugMessage(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:border-rose-500 resize-none"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBugModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={bugSending}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {bugSending ? "Submitting..." : "Submit Bug Report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: IN-APP LIVE CHAT WITH ADMIN */}
      {chatOpen && (
        <div className="fixed inset-0 z-[75] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg h-[78vh] max-h-[620px] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0">
                  <MessageCircle size={18} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                    JobHunt AI Live Support Chat
                  </h3>
                  <p className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Connected to Admin Support • Auto-syncing
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50">
              {chatLoading ? (
                <div className="h-full flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                  <RefreshCw size={15} className="animate-spin text-[#5B4CE6]" />
                  Loading conversation...
                </div>
              ) : chatMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center">
                    <MessageCircle size={22} />
                  </div>
                  <p className="text-sm font-extrabold text-slate-800">
                    Hi {user?.full_name || "there"}!
                  </p>
                  <p className="text-xs text-slate-500 max-w-xs">
                    Send a message below to notify the JobHunt AI Admin immediately and start a live chat right here.
                  </p>
                </div>
              ) : (
                chatMessages.map((m) => {
                  const isUser = m.sender_role === "user";
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed shadow-2xs ${
                          isUser
                            ? "bg-[#5B4CE6] text-white rounded-br-sm"
                            : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                        }`}
                      >
                        {!isUser && (
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B4CE6] mb-0.5">
                            {m.sender_name || "Admin Support"}
                          </p>
                        )}
                        <p className="whitespace-pre-line break-words">{m.message_text}</p>
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 px-1">
                        {formatDateTimeInZone(m.created_at)}
                      </span>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {chatError && (
              <div className="px-4 py-2 bg-rose-50 border-t border-rose-200 text-xs font-semibold text-rose-700">
                {chatError}
              </div>
            )}

            <form
              onSubmit={handleSendChatMessage}
              className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
            >
              <input
                type="text"
                placeholder="Type your message to Admin..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6]"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Send size={14} />
                {chatSending ? "..." : "Send"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: USER GUIDE / TROUBLESHOOTING */}
      {guideModal && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <BookOpen size={16} className="text-[#5B4CE6]" />
                {guideModal === "guide"
                  ? "JobHunt AI Quick-Start Guide"
                  : "Troubleshooting Common Issues"}
              </h3>
              <button
                type="button"
                onClick={() => setGuideModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {guideModal === "guide" ? (
                <>
                  <p><strong className="text-slate-900">1. Upload Your CV:</strong> Go to Upload CV, add your PDF or DOCX resume, and run Deep ATS Check to verify skill extraction.</p>
                  <p><strong className="text-slate-900">2. Configure AI &amp; Sources:</strong> Choose IT or Non-IT track, target city or Overall Pakistan, and optionally enable Groq LLM for enhanced matching.</p>
                  <p><strong className="text-slate-900">3. Run Scans &amp; Alerts:</strong> Click Scan Jobs or enable Auto-Scan Timer to receive clean digests via Email and WhatsApp.</p>
                  <p><strong className="text-slate-900">4. Use Ease Apply Safely:</strong> Enable email consent, select your CV, and queue Email/Form-eligible jobs while blocked portals remain clearly labeled.</p>
                </>
              ) : (
                <>
                  <p><strong className="text-slate-900">No jobs appearing?</strong> Verify your active filter track in AI &amp; Sources and make sure at least Source 4 (LinkedIn Public) or Source 5 (JobSpy) is enabled.</p>
                  <p><strong className="text-slate-900">Ease Apply locked?</strong> Upload at least 1 CV first. If you have 2+ CVs, pick your active Ease Apply CV from the dropdown.</p>
                  <p><strong className="text-slate-900">WhatsApp unavailable?</strong> When the WhatsApp gateway is offline, your saved phone number and toggle stay preserved automatically until service reconnects.</p>
                </>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideModal(null)}
                className="px-4 py-2 rounded-xl bg-[#5B4CE6] text-white text-xs font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
