import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Briefcase,
  Camera,
  CheckCircle,
  Compass,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  Layers,
  Lock,
  Mail,
  RefreshCw,
  Send,
  Sparkles,
  Timer,
  Upload,
} from "lucide-react";
import {
  completeOnboarding,
  testAI,
  testEmail,
  updateSettings,
  uploadCV,
} from "../api";
import RecipientEmailsInput from "./RecipientEmailsInput";

const TOTAL_STEPS = 8;

const CITY_OPTIONS = [
  "Overall Pakistan",
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Sialkot",
  "Gujranwala",
  "Hyderabad",
];

const NON_IT_TOP_FIELDS = [
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Chemical Engineering",
  "Mechatronics & Robotics Engineering",
  "Industrial & Manufacturing Engineering",
  "Biomedical Engineering",
  "Aerospace & Avionics Engineering",
  "Petroleum & Gas Engineering",
  "Environmental Engineering",
  "MBBS / General Medicine & Clinical Practice",
  "BDS / Dental Surgery",
  "Pharm-D / Pharmacy & Pharmaceutical Sciences",
  "Doctor of Physical Therapy (DPT)",
  "Nursing & Allied Health Sciences",
  "Medical Lab Technology (MLT) & Diagnostics",
  "Biotechnology & Molecular Biology",
  "Microbiology & Biochemistry",
  "Chartered Accountancy (CA / ACCA)",
  "Accounting, Audit & Taxation",
  "Banking, Finance & Investment",
  "Business Administration (BBA / MBA - Management)",
  "Human Resource Management (HR)",
  "Supply Chain, Logistics & Operations",
  "Digital Marketing, Brand & Sales",
  "Economics & Public Policy",
  "Law (LLB / Corporate & Legal Affairs)",
  "Architecture & Urban Planning",
  "Interior & Product Design",
  "Graphic Design, Animation & Multimedia",
  "Mass Communication, Media & Journalism",
  "Psychology & Clinical Counseling",
  "Education, Teaching & Academic Research",
  "Agriculture & Food Sciences",
  "Mathematics, Statistics & Actuarial Science",
  "Other",
];

const IT_OPTION_KEYS = [
  {
    key: "it_all_jobs",
    label: "All IT/CS Jobs (Regular, Internship, Trainee)",
    desc: "All computer science & IT roles including regular jobs, trainees, and internships.",
  },
  {
    key: "it_internships_freshers",
    label: "IT Internships & Freshers Only",
    desc: "Entry-level, fresh graduate, trainee, and internship roles in IT & CS.",
  },
  {
    key: "it_global_remote",
    label: "Global (Worldwide Remote)",
    desc: "Worldwide remote IT & Computer Science roles across global companies.",
  },
];

const TIMER_PRESETS = [
  { label: "OFF", sub: "Manual scans only (Default)", preset: "off", seconds: 0 },
  { label: "5 hours", sub: "Every 5 hours", preset: "5h", seconds: 18000 },
  { label: "8 hours", sub: "Every 8 hours", preset: "8h", seconds: 28800 },
  { label: "12 hours", sub: "Twice a day", preset: "12h", seconds: 43200 },
  { label: "1 day", sub: "Once every 24 hours", preset: "1d", seconds: 86400 },
];

const AI_PROVIDERS = [
  { value: "groq", label: "Groq (Recommended — Fast & Free Tier)" },
  { value: "gemini", label: "Google Gemini" },
  { value: "openai", label: "OpenAI" },
  { value: "ollama", label: "Ollama (Local)" },
];

function getAvatarStorageKey(userObj) {
  if (!userObj) return "jobhunter_avatar_guest";
  return `jobhunter_avatar_${userObj.id || userObj.email || "user"}`;
}

export default function OnboardingWizard({
  user,
  settings,
  cvs = [],
  buildSettingsPayload,
  initialAvatar = "",
  onAvatarChange,
  onComplete,
}) {
  const [step, setStep] = useState(1);
  const [transitionPhase, setTransitionPhase] = useState("enter-next");
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Step 2: CV Upload state
  const [cvName, setCvName] = useState("");
  const [cvRole, setCvRole] = useState("");
  const [cvFile, setCvFile] = useState(null);
  const [cvUploading, setCvUploading] = useState(false);
  const [cvUploadedName, setCvUploadedName] = useState(
    cvs.length > 0 ? cvs[0]?.name || `${cvs.length} CV on file` : ""
  );
  const [cvError, setCvError] = useState("");
  const cvInputRef = useRef(null);

  // Step 4: Email Alerts state
  const [emailEnabled, setEmailEnabled] = useState(Boolean(settings?.email_enabled));
  const [recipientEmails, setRecipientEmails] = useState(
    settings?.recipient_emails || user?.email || ""
  );
  const [emailDirty, setEmailDirty] = useState(false);
  const [emailTesting, setEmailTesting] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState("");

  // Step 5: Auto-Scan Timer state (Default OFF)
  const initialTimerSecs =
    settings?.auto_search_enabled && Number(settings?.scan_interval_seconds) > 0
      ? Number(settings.scan_interval_seconds)
      : 0;
  const [timerSeconds, setTimerSeconds] = useState(initialTimerSecs);
  const [timerDirty, setTimerDirty] = useState(false);

  // Step 6: Profile Picture state
  const [avatarPreview, setAvatarPreview] = useState(initialAvatar || "");
  const [avatarUrlInput, setAvatarUrlInput] = useState("");
  const [avatarStatusMsg, setAvatarStatusMsg] = useState("");

  // Step 7: Field & Category Selection (IT vs Non-IT) state
  const [filterBlock, setFilterBlock] = useState(
    settings?.active_filter_block === "non_it" ? "non_it" : "it"
  );
  const [itOption, setItOption] = useState(
    Array.isArray(settings?.it_selected_options) && settings.it_selected_options[0]
      ? settings.it_selected_options[0]
      : "it_all_jobs"
  );
  const [itCity, setItCity] = useState(settings?.it_city || "Overall Pakistan");
  const [paidInternshipsOnly, setPaidInternshipsOnly] = useState(
    Boolean(settings?.paid_internships_only)
  );
  const [nonItField, setNonItField] = useState(
    settings?.non_it_selected_field || NON_IT_TOP_FIELDS[0]
  );
  const [nonItCustomField, setNonItCustomField] = useState(
    settings?.non_it_custom_field || ""
  );
  const [nonItCity, setNonItCity] = useState(settings?.non_it_city || "Overall Pakistan");
  const [nonItRoleLevels, setNonItRoleLevels] = useState(
    Array.isArray(settings?.non_it_role_levels) && settings.non_it_role_levels.length > 0
      ? settings.non_it_role_levels.slice(0, 2)
      : ["regular", "freshers_internships"]
  );
  const [categoryDirty, setCategoryDirty] = useState(false);
  const [categoryError, setCategoryError] = useState("");

  // Step 8: AI / LLM state (Default OFF)
  const [aiEnabled, setAiEnabled] = useState(Boolean(settings?.ai_enabled));
  const [aiProvider, setAiProvider] = useState(settings?.ai_provider || "groq");
  const [aiApiKey, setAiApiKey] = useState(settings?.ai_api_key || "");
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiDirty, setAiDirty] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState("");
  const [aiStatusType, setAiStatusType] = useState("info");

  // Global save / skip state
  const [busyAction, setBusyAction] = useState("");
  const [savedLabels, setSavedLabels] = useState([]);
  const [globalError, setGlobalError] = useState("");

  const addSavedLabel = (label) => {
    setSavedLabels((prev) => (prev.includes(label) ? prev : [...prev, label]));
  };

  const mergedBasePayload = useMemo(() => {
    const base = settings ? buildSettingsPayload(settings) : {};
    return {
      ...base,
      enable_linkedin_public:
        base.enable_linkedin_public !== undefined ? base.enable_linkedin_public : true,
      enable_jobspy_public:
        base.enable_jobspy_public !== undefined ? base.enable_jobspy_public : true,
    };
  }, [settings, buildSettingsPayload]);

  const transitionToStep = (nextStep) => {
    if (isTransitioning || nextStep === step || nextStep < 1 || nextStep > TOTAL_STEPS) return;
    const isForward = nextStep > step;
    setGlobalError("");
    setIsTransitioning(true);
    setTransitionPhase(isForward ? "exit-next" : "exit-prev");

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const exitDelay = prefersReduced ? 0 : 220;

    setTimeout(() => {
      setStep(nextStep);
      setTransitionPhase(isForward ? "enter-next" : "enter-prev");
      setIsTransitioning(false);
    }, exitDelay);
  };

  const persistPendingSettings = async ({
    includeEmail,
    includeTimer,
    includeCategory = false,
    includeAi,
  }) => {
    const updates = {};
    const newlySaved = [];

    if (includeEmail) {
      updates.email_enabled = Boolean(emailEnabled);
      updates.recipient_emails = recipientEmails.trim();
      newlySaved.push("Email Alerts");
    }

    if (includeTimer) {
      const matched =
        TIMER_PRESETS.find((p) => p.seconds === Number(timerSeconds)) || TIMER_PRESETS[0];
      updates.auto_search_enabled = matched.seconds > 0;
      updates.auto_scan_preset = matched.preset;
      updates.scan_interval_seconds = matched.seconds;
      newlySaved.push("Auto-Scan Timer");
    }

    if (includeCategory) {
      const isIt = filterBlock !== "non_it";
      if (isIt) {
        const chosenIt = ["it_all_jobs", "it_internships_freshers", "it_global_remote"].includes(
          itOption
        )
          ? itOption
          : "it_all_jobs";
        const isGlobalRemote = chosenIt === "it_global_remote";
        updates.active_filter_block = "it";
        updates.it_selected_options = [chosenIt];
        updates.it_city = itCity || "Overall Pakistan";
        updates.paid_internships_only = isGlobalRemote ? false : Boolean(paidInternshipsOnly);
        updates.karachi_it_jobs_only = !isGlobalRemote && (itCity || "") === "Karachi";
        updates.karachi_freshers_interns_only = false;
      } else {
        const cleanLevels =
          Array.isArray(nonItRoleLevels) && nonItRoleLevels.length > 0
            ? nonItRoleLevels.slice(0, 2)
            : ["regular"];
        updates.active_filter_block = "non_it";
        updates.non_it_selected_field = nonItField || NON_IT_TOP_FIELDS[0];
        updates.non_it_custom_field = nonItField === "Other" ? nonItCustomField.trim() : "";
        updates.non_it_city = nonItCity || "Overall Pakistan";
        updates.non_it_role_levels = cleanLevels;
        updates.karachi_it_jobs_only = false;
        updates.karachi_freshers_interns_only = false;
      }
      newlySaved.push("Field & Category");
    }

    if (includeAi) {
      updates.ai_enabled = Boolean(aiEnabled);
      updates.ai_provider = aiProvider;
      updates.ai_api_key = aiApiKey.trim();
      newlySaved.push("AI Settings");
    }

    if (Object.keys(updates).length === 0) return [];

    await updateSettings({
      ...mergedBasePayload,
      ...updates,
    });

    if (includeEmail) setEmailDirty(false);
    if (includeTimer) setTimerDirty(false);
    if (includeCategory) setCategoryDirty(false);
    if (includeAi) setAiDirty(false);
    newlySaved.forEach(addSavedLabel);
    return newlySaved;
  };

  // Step 2: Upload CV
  const handleWizardCVUpload = async (e) => {
    e.preventDefault();
    if (!cvFile) {
      setCvError("Please choose a .PDF or .DOCX file first.");
      return;
    }
    setCvError("");
    setCvUploading(true);
    try {
      const formData = new FormData();
      formData.append("name", cvName.trim() || cvFile.name.replace(/\.(pdf|docx)$/i, ""));
      formData.append("target_role", cvRole.trim() || "General");
      formData.append("file", cvFile);
      await uploadCV(formData);
      const uploadedLabel = cvName.trim() || cvFile.name;
      setCvUploadedName(uploadedLabel);
      setCvFile(null);
      if (cvInputRef.current) cvInputRef.current.value = "";
      addSavedLabel("CV");
    } catch (err) {
      setCvError(err?.response?.data?.detail || "Could not upload CV. Please check the file.");
    } finally {
      setCvUploading(false);
    }
  };

  // Step 4: Test Email
  const handleWizardTestEmail = async () => {
    setEmailStatusMsg("");
    setEmailTesting(true);
    try {
      await persistPendingSettings({ includeEmail: true, includeTimer: false, includeAi: false });
      const res = await testEmail();
      setEmailStatusMsg(res?.message || "Test email sent! Check your inbox.");
    } catch (err) {
      setEmailStatusMsg(err?.response?.data?.detail || "Could not send test email.");
    } finally {
      setEmailTesting(false);
    }
  };

  // Step 6: Avatar File / URL
  const handleAvatarUrlSave = () => {
    const trimmed = avatarUrlInput.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem(getAvatarStorageKey(user), trimmed);
      setAvatarPreview(trimmed);
      onAvatarChange?.(trimmed);
      setAvatarStatusMsg("Profile picture saved.");
      addSavedLabel("Profile Picture");
    } catch {
      setAvatarStatusMsg("Could not save avatar URL in browser storage.");
    }
  };

  const handleAvatarFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      setAvatarStatusMsg("Please select an image file (PNG, JPG, WebP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          try {
            localStorage.setItem(getAvatarStorageKey(user), dataUrl);
            setAvatarPreview(dataUrl);
            setAvatarUrlInput("");
            onAvatarChange?.(dataUrl);
            setAvatarStatusMsg("Profile picture uploaded.");
            addSavedLabel("Profile Picture");
          } catch {
            setAvatarStatusMsg("Image too large for browser storage. Try a smaller photo.");
          }
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleAvatarRemove = () => {
    try {
      localStorage.removeItem(getAvatarStorageKey(user));
    } catch {
      // ignore
    }
    setAvatarPreview("");
    setAvatarUrlInput("");
    onAvatarChange?.("");
    setAvatarStatusMsg("Profile picture removed.");
  };

  // Step 7: Test AI Connection
  const handleWizardTestAI = async () => {
    if (aiProvider !== "ollama" && !aiApiKey.trim()) {
      setAiStatusType("error");
      setAiStatusMsg("Please enter an API key before testing.");
      return;
    }
    setAiTesting(true);
    setAiStatusMsg("");
    try {
      const res = await testAI({
        ai_provider: aiProvider,
        ai_api_key: aiApiKey.trim(),
        ai_model: "auto",
      });
      setAiStatusType("success");
      setAiStatusMsg(res?.message || "AI connection verified!");
    } catch (err) {
      setAiStatusType("error");
      setAiStatusMsg(err?.response?.data?.detail || "AI connection test failed.");
    } finally {
      setAiTesting(false);
    }
  };

  // Toggle Non-IT role level (keep at least 1 selected)
  const toggleNonItRoleLevel = (levelKey) => {
    setNonItRoleLevels((prev) => {
      const has = prev.includes(levelKey);
      if (has) {
        if (prev.length <= 1) return prev;
        return prev.filter((k) => k !== levelKey);
      }
      return [...prev, levelKey].slice(0, 2);
    });
    setCategoryDirty(true);
    setCategoryError("");
  };

  // Next button handler (auto-saves current step's dirty settings cleanly)
  const handleNextStep = async () => {
    setGlobalError("");
    setCategoryError("");
    try {
      if (step === 4 && emailDirty) {
        setBusyAction("next");
        await persistPendingSettings({
          includeEmail: true,
          includeTimer: false,
          includeCategory: false,
          includeAi: false,
        });
      } else if (step === 5 && timerDirty) {
        setBusyAction("next");
        await persistPendingSettings({
          includeEmail: false,
          includeTimer: true,
          includeCategory: false,
          includeAi: false,
        });
      } else if (step === 7 && categoryDirty) {
        if (filterBlock === "non_it" && nonItField === "Other" && !nonItCustomField.trim()) {
          setCategoryError("Please enter your custom field name when 'Other' is selected.");
          return;
        }
        setBusyAction("next");
        await persistPendingSettings({
          includeEmail: false,
          includeTimer: false,
          includeCategory: true,
          includeAi: false,
        });
      }
      transitionToStep(step + 1);
    } catch (err) {
      const msg = err?.response?.data?.detail || "Could not save this step. Please try again.";
      if (step === 7) {
        setCategoryError(typeof msg === "string" ? msg : "Could not save category preferences.");
      } else {
        setGlobalError(msg);
      }
    } finally {
      setBusyAction("");
    }
  };

  // Top-right "Skip Setup" — partial-save any valid dirty/completed steps, then mark onboarding complete
  const handleSkipEntireSetup = async () => {
    setGlobalError("");
    setBusyAction("skip");
    try {
      const canPersistCategoryOnSkip =
        categoryDirty &&
        !(filterBlock === "non_it" && nonItField === "Other" && !nonItCustomField.trim());
      const canPersistAiOnSkip =
        aiDirty && (!aiEnabled || aiProvider === "ollama" || Boolean(aiApiKey.trim()));
      const extraSaved = await persistPendingSettings({
        includeEmail: emailDirty,
        includeTimer: timerDirty,
        includeCategory: canPersistCategoryOnSkip,
        includeAi: canPersistAiOnSkip,
      });
      await completeOnboarding();
      const allSaved = Array.from(new Set([...savedLabels, ...extraSaved]));
      await onComplete?.({ skipped: true, savedLabels: allSaved });
    } catch (err) {
      setGlobalError(err?.response?.data?.detail || "Could not complete skip. Please try again.");
    } finally {
      setBusyAction("");
    }
  };

  // Step 8: Skip & Finish (do NOT save unsaved AI form, keep earlier saved steps)
  const handleSkipFinalStepAndFinish = async () => {
    setGlobalError("");
    setBusyAction("skip-finish");
    try {
      const canPersistCategory =
        categoryDirty &&
        !(filterBlock === "non_it" && nonItField === "Other" && !nonItCustomField.trim());
      const extraSaved = await persistPendingSettings({
        includeEmail: emailDirty,
        includeTimer: timerDirty,
        includeCategory: canPersistCategory,
        includeAi: false,
      });
      await completeOnboarding();
      const allSaved = Array.from(new Set([...savedLabels, ...extraSaved]));
      await onComplete?.({ skipped: false, savedLabels: allSaved });
    } catch (err) {
      setGlobalError(err?.response?.data?.detail || "Could not finish setup. Please try again.");
    } finally {
      setBusyAction("");
    }
  };

  // Step 8: Save & Finish (with strict API key validation when AI / LLM is enabled)
  const handleSaveAndFinish = async () => {
    setGlobalError("");
    setAiStatusMsg("");

    const trimmedKey = aiApiKey.trim();
    if (aiEnabled && aiProvider !== "ollama" && !trimmedKey) {
      setAiStatusType("error");
      setAiStatusMsg(
        "Please enter an API key to enable AI / LLM, or turn AI off / skip this step."
      );
      return;
    }

    setBusyAction("save-finish");
    try {
      if (aiEnabled && aiProvider !== "ollama") {
        try {
          await testAI({
            ai_provider: aiProvider,
            ai_api_key: trimmedKey,
            ai_model: "auto",
          });
        } catch (testErr) {
          const msg =
            testErr?.response?.data?.detail ||
            "Invalid API key or AI connection failed. Please check your key or skip this step.";
          setAiStatusType("error");
          setAiStatusMsg(typeof msg === "string" ? msg : "AI API key validation failed.");
          return;
        }
      }

      const canPersistCategory =
        categoryDirty &&
        !(filterBlock === "non_it" && nonItField === "Other" && !nonItCustomField.trim());
      const extraSaved = await persistPendingSettings({
        includeEmail: emailDirty,
        includeTimer: timerDirty,
        includeCategory: canPersistCategory,
        includeAi: aiDirty || aiEnabled || Boolean(trimmedKey),
      });
      await completeOnboarding();
      const allSaved = Array.from(new Set([...savedLabels, ...extraSaved]));
      await onComplete?.({ skipped: false, savedLabels: allSaved });
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        "Could not save AI settings. Please verify your API key or skip this step.";
      setAiStatusType("error");
      setAiStatusMsg(typeof msg === "string" ? msg : "Could not save settings.");
    } finally {
      setBusyAction("");
    }
  };

  const progressPct = Math.round((step / TOTAL_STEPS) * 100);
  const animClass = `jh-wizard-${transitionPhase}`;
  const isBusy = Boolean(busyAction);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="JobHunter AI Setup Wizard"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      {/* Continuous Animated Sky-Blue & Mint-Green Full-Screen Backdrop */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden select-none"
        style={{
          background:
            "linear-gradient(145deg, #E0F2FE 0%, #BAE6FD 42%, #ECFDF5 78%, #E0F2FE 100%)",
        }}
      >
        <div
          className="jh-orb-drift-fast-a absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full blur-3xl opacity-75"
          style={{
            background:
              "radial-gradient(circle, rgba(56, 189, 248, 0.42) 0%, rgba(186, 230, 253, 0.20) 55%, transparent 75%)",
          }}
        />
        <div
          className="jh-orb-drift-fast-b absolute -bottom-28 -right-20 w-[540px] h-[540px] rounded-full blur-3xl opacity-75"
          style={{
            background:
              "radial-gradient(circle, rgba(52, 211, 153, 0.34) 0%, rgba(236, 253, 245, 0.25) 55%, transparent 75%)",
          }}
        />
        <svg
          className="jh-wave-slide-fast-a absolute top-[12%] left-0 w-[200%] h-56 opacity-70"
          viewBox="0 0 1440 220"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="jhWizWaveA" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#34d399" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.32" />
            </linearGradient>
          </defs>
          <path
            d="M0,115 C180,35 360,185 540,115 C720,35 900,185 1080,115 C1260,35 1350,155 1440,115 L1440,220 L0,220 Z"
            fill="url(#jhWizWaveA)"
          />
        </svg>
        <svg
          className="jh-wave-slide-fast-b absolute bottom-0 left-0 w-[200%] h-64 opacity-75"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="jhWizWaveB" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#7dd3fc" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#a7f3d0" stopOpacity="0.45" />
            </linearGradient>
          </defs>
          <path
            d="M0,135 C240,210 480,55 720,135 C960,210 1200,55 1440,135 L1440,240 L0,240 Z"
            fill="url(#jhWizWaveB)"
          />
        </svg>
      </div>

      {/* Elevated Pure White Main Wizard Card (NO X close button) */}
      <div className="relative z-10 w-full max-w-2xl bg-[#FFFFFF] rounded-3xl border border-sky-200/80 shadow-[0_24px_70px_-15px_rgba(15,23,42,0.18)] overflow-hidden my-auto">
        {/* Top Header Bar */}
        <div className="px-6 sm:px-8 pt-6 pb-4 border-b border-slate-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shadow-sm">
                <Briefcase size={18} />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#0F172A] leading-tight">
                  JobHunter <span className="text-sky-600">AI</span> Setup
                </p>
                <p className="text-[11px] font-bold text-slate-500">
                  Step {step} of {TOTAL_STEPS}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={handleSkipEntireSetup}
              className="px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-slate-600 hover:text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 border border-slate-200 transition cursor-pointer disabled:opacity-50"
            >
              {busyAction === "skip" ? "Saving & Skipping..." : "Skip Setup"}
            </button>
          </div>

          {/* Smooth Progress Bar */}
          <div className="mt-4 h-2 w-full rounded-full bg-sky-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Animated Step Body */}
        <div className="px-6 sm:px-8 py-6 min-h-[370px] overflow-x-hidden">
          {globalError && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-bold text-rose-700">
              {globalError}
            </div>
          )}

          <div key={step} className={animClass}>
            {/* STEP 1: WELCOME & QUICK GUIDE */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E0F2FE] text-sky-900 text-xs font-extrabold border border-sky-200">
                    <Sparkles size={13} /> Quick 1-Minute Setup
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
                    Welcome, {user?.full_name || "there"}!
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Let&apos;s get your workspace ready so JobHunter AI can match relevant roles to your skills automatically.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  <div className="p-4 rounded-2xl bg-[#E0F2FE]/80 border border-sky-200 flex items-start gap-3.5">
                    <div className="p-2.5 rounded-xl bg-white text-sky-700 shrink-0 shadow-xs">
                      <FileText size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0F172A]">Smart CV Matching</h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Upload your PDF or DOCX resume to score every job against your skills and target role.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#DCFCE7]/80 border border-emerald-200 flex items-start gap-3.5">
                    <div className="p-2.5 rounded-xl bg-white text-emerald-700 shrink-0 shadow-xs">
                      <Layers size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0F172A]">
                        2 Free Public Sources Ready Out of the Box
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        LinkedIn Public Jobs and JobSpy Public Jobs are already turned ON — no API keys required.
                      </p>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#FCE7F3]/75 border border-pink-200 flex items-start gap-3.5">
                    <div className="p-2.5 rounded-xl bg-white text-pink-700 shrink-0 shadow-xs">
                      <Mail size={18} />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0F172A]">
                        Email &amp; WhatsApp Job Alerts
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Get matched job digests delivered to your inbox or WhatsApp whenever you run or schedule scans.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: UPLOAD YOUR CV (OPTIONAL) */}
            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                    Upload Your CV / Resume
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    Optional — upload a PDF or DOCX resume now so JobHunter AI can calculate accurate match percentages.
                  </p>
                </div>

                {cvUploadedName && (
                  <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[#DCFCE7] border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-bold">
                    <CheckCircle size={17} className="text-emerald-700 shrink-0" />
                    <span>CV ready: {cvUploadedName}</span>
                  </div>
                )}

                <form onSubmit={handleWizardCVUpload} className="space-y-3.5 bg-[#E0F7FA]/60 p-4 sm:p-5 rounded-2xl border border-cyan-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        CV Profile Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Software Engineer CV"
                        value={cvName}
                        onChange={(e) => setCvName(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Target Role
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Frontend Developer, SQA Intern"
                        value={cvRole}
                        onChange={(e) => setCvRole(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Resume File (.PDF or .DOCX)
                    </label>
                    <input
                      ref={cvInputRef}
                      type="file"
                      accept=".pdf,.docx"
                      disabled={cvUploading}
                      onChange={(e) => {
                        setCvFile(e.target.files?.[0] || null);
                        setCvError("");
                      }}
                      className="w-full text-xs sm:text-sm text-slate-700 file:mr-3 file:py-2 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-sky-600 file:text-white hover:file:bg-sky-700 cursor-pointer"
                    />
                  </div>

                  {cvError && <p className="text-xs font-bold text-rose-600">{cvError}</p>}

                  <button
                    type="submit"
                    disabled={cvUploading || !cvFile}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer"
                  >
                    {cvUploading ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <Upload size={15} />
                    )}
                    {cvUploading ? "Uploading CV..." : "Upload CV"}
                  </button>
                </form>
              </div>
            )}

            {/* STEP 3: JOB SOURCES OVERVIEW (5 SOURCES) */}
            {step === 3 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                    Your 5 Job Sources
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    JobHunter AI scans multiple sources to find fresh opportunities. Two free sources are already active for you.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-[#DCFCE7]/85 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-emerald-900 text-xs font-extrabold uppercase tracking-wider">
                    <CheckCircle size={15} className="text-emerald-700" />
                    Already Enabled — Free (No API Key Needed)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-white border border-emerald-200">
                      <p className="text-sm font-extrabold text-[#0F172A]">
                        Source 4: LinkedIn Public Jobs
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Fetches public Pakistan &amp; local LinkedIn job listings automatically.
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-white border border-emerald-200">
                      <p className="text-sm font-extrabold text-[#0F172A]">
                        Source 5: JobSpy Public Jobs
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Aggregates public listings from major boards with zero setup.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-[#E0F2FE]/70 border border-sky-200 space-y-1.5">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-sky-900">
                    Optional Pro-Power Sources (Sources 1–3)
                  </p>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    <strong>Source 1 (JSearch RapidAPI)</strong>, <strong>Source 2 (Gemini Grounding)</strong>, and{" "}
                    <strong>Source 3 (LLM Web Search)</strong> are available anytime in{" "}
                    <strong>AI &amp; Sources</strong> when you add your API keys.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-100 border border-dashed border-slate-300 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-slate-600 text-xs font-bold">
                    <Lock size={15} className="shrink-0" />
                    <span>Source 6: Global Remote API (Remotive &amp; Arbeitnow)</span>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                    Currently Unavailable
                  </span>
                </div>
              </div>
            )}

            {/* STEP 4: EMAIL ALERTS */}
            {step === 4 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                    Email Job Alerts
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    Receive clean job digest emails automatically whenever new matching roles are discovered.
                  </p>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-[#FCE7F3]/70 border border-pink-200 space-y-4">
                  <label className="flex items-center justify-between gap-3 cursor-pointer bg-white px-4 py-3 rounded-xl border border-pink-200">
                    <div>
                      <p className="text-sm font-extrabold text-[#0F172A]">
                        Enable Email Job Digests
                      </p>
                      <p className="text-xs text-slate-500">
                        Email notifications for matched job digests.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={emailEnabled}
                      onChange={(e) => {
                        setEmailEnabled(e.target.checked);
                        setEmailDirty(true);
                      }}
                      className="w-5 h-5 accent-indigo-600 shrink-0"
                    />
                  </label>

                  <RecipientEmailsInput
                    value={recipientEmails}
                    onChange={(val) => {
                      setRecipientEmails(val);
                      setEmailDirty(true);
                    }}
                    maxEmails={5}
                  />

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={emailTesting || !recipientEmails.trim()}
                      onClick={handleWizardTestEmail}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Send size={14} />
                      {emailTesting ? "Sending..." : "Save & Send Test Email"}
                    </button>
                    {emailStatusMsg && (
                      <span className="text-xs font-bold text-emerald-800">{emailStatusMsg}</span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: AUTO-SCAN TIMER */}
            {step === 5 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                    <Timer size={22} className="text-sky-600" />
                    Auto-Scan Schedule
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    Choose how often JobHunter AI should scan in the background. It stays <strong>OFF</strong> by default until you pick an interval.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TIMER_PRESETS.map((opt) => {
                    const selected = Number(timerSeconds) === opt.seconds;
                    return (
                      <button
                        key={opt.preset}
                        type="button"
                        onClick={() => {
                          setTimerSeconds(opt.seconds);
                          setTimerDirty(true);
                        }}
                        className={`text-left p-3.5 rounded-2xl border transition cursor-pointer ${
                          selected
                            ? "bg-[#E0F2FE] border-sky-500 shadow-xs"
                            : "bg-white border-slate-200 hover:border-sky-300 hover:bg-sky-50/40"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-[#0F172A]">{opt.label}</span>
                          {selected && (
                            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-sky-600 text-white">
                              Selected
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 6: PROFILE PICTURE (OPTIONAL) */}
            {step === 6 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A]">
                    Add a Profile Picture
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    Optional — personalize your workspace avatar with an uploaded photo or image URL.
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-[#F3E8FF]/70 border border-purple-200 space-y-4">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-2xl bg-white border border-purple-200 overflow-hidden flex items-center justify-center text-xl font-extrabold text-indigo-700 shrink-0 shadow-xs">
                      {avatarPreview ? (
                        <img
                          src={avatarPreview}
                          alt="Profile preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (user?.full_name || "U").charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer transition">
                        <Camera size={14} /> Upload Photo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarFileUpload}
                          className="hidden"
                        />
                      </label>
                      {avatarPreview && (
                        <button
                          type="button"
                          onClick={handleAvatarRemove}
                          className="px-3 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      placeholder="Or paste an image URL (https://...)"
                      value={avatarUrlInput}
                      onChange={(e) => setAvatarUrlInput(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0F172A]"
                    />
                    <button
                      type="button"
                      onClick={handleAvatarUrlSave}
                      disabled={!avatarUrlInput.trim()}
                      className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                    >
                      Save URL
                    </button>
                  </div>

                  {avatarStatusMsg && (
                    <p className="text-xs font-bold text-purple-900">{avatarStatusMsg}</p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 7: FIELD & CATEGORY SELECTION (IT vs NON-IT) */}
            {step === 7 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                    <Compass size={22} className="text-sky-600" />
                    Field &amp; Category Selection
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    Choose whether you want <strong>IT &amp; Computer Science</strong> jobs or{" "}
                    <strong>Non-IT</strong> fields. Only one block is active at a time.
                  </p>
                </div>

                {/* Mutually Exclusive Block Toggle */}
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterBlock("it");
                      setCategoryDirty(true);
                      setCategoryError("");
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left transition cursor-pointer ${
                      filterBlock === "it"
                        ? "bg-[#E0F2FE] border-sky-500 shadow-xs"
                        : "bg-white border-slate-200 hover:border-sky-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                      <Cpu size={16} className="text-sky-700 shrink-0" />
                      IT &amp; CS
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Software, QA, Data, DevOps, AI &amp; Tech
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFilterBlock("non_it");
                      setCategoryDirty(true);
                      setCategoryError("");
                    }}
                    className={`p-3.5 rounded-2xl border-2 text-left transition cursor-pointer ${
                      filterBlock === "non_it"
                        ? "bg-[#DCFCE7] border-emerald-500 shadow-xs"
                        : "bg-white border-slate-200 hover:border-emerald-300"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#0F172A]">
                      <Compass size={16} className="text-emerald-700 shrink-0" />
                      Non-IT Fields
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Engineering, Medical, Finance, HR &amp; 35+ fields
                    </p>
                  </button>
                </div>

                {/* IT Block Options */}
                {filterBlock === "it" ? (
                  <div className="p-4 rounded-2xl bg-[#E0F2FE]/55 border border-sky-200 space-y-3.5">
                    <div className="space-y-2">
                      {IT_OPTION_KEYS.map((opt) => {
                        const active = itOption === opt.key;
                        return (
                          <label
                            key={opt.key}
                            className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition ${
                              active
                                ? "bg-white border-sky-400 shadow-xs"
                                : "bg-white/75 border-slate-200 hover:border-sky-300"
                            }`}
                          >
                            <input
                              type="radio"
                              name="wizard_it_opt"
                              checked={active}
                              onChange={() => {
                                setItOption(opt.key);
                                setCategoryDirty(true);
                              }}
                              className="w-4 h-4 accent-sky-600 mt-0.5 shrink-0"
                            />
                            <div>
                              <p className="text-xs sm:text-sm font-extrabold text-[#0F172A]">
                                {opt.label}
                              </p>
                              <p className="text-[11px] text-slate-600">{opt.desc}</p>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className={itOption === "it_global_remote" ? "opacity-50" : ""}>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                          City / Pakistan Scope
                        </label>
                        <select
                          disabled={itOption === "it_global_remote"}
                          value={itCity}
                          onChange={(e) => {
                            setItCity(e.target.value);
                            setCategoryDirty(true);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                        >
                          {CITY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label
                        className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white self-end ${
                          itOption === "it_global_remote"
                            ? "opacity-50 cursor-not-allowed"
                            : "cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={itOption === "it_global_remote"}
                          checked={itOption !== "it_global_remote" && paidInternshipsOnly}
                          onChange={(e) => {
                            setPaidInternshipsOnly(e.target.checked);
                            setCategoryDirty(true);
                          }}
                          className="w-4 h-4 accent-sky-600 shrink-0"
                        />
                        <span className="text-xs font-bold text-slate-800">
                          Exclude Unpaid Internships
                        </span>
                      </label>
                    </div>
                  </div>
                ) : (
                  /* Non-IT Block Options */
                  <div className="p-4 rounded-2xl bg-[#DCFCE7]/55 border border-emerald-200 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                          Select Field
                        </label>
                        <select
                          value={nonItField}
                          onChange={(e) => {
                            setNonItField(e.target.value);
                            setCategoryDirty(true);
                            setCategoryError("");
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                        >
                          {NON_IT_TOP_FIELDS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-700 mb-1">
                          City / Pakistan Scope
                        </label>
                        <select
                          value={nonItCity}
                          onChange={(e) => {
                            setNonItCity(e.target.value);
                            setCategoryDirty(true);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]"
                        >
                          {CITY_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {nonItField === "Other" && (
                      <div>
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 mb-1">
                          Custom Field Name
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Actuarial Science, Aviation Management, Textile Design"
                          value={nonItCustomField}
                          onChange={(e) => {
                            setNonItCustomField(e.target.value);
                            setCategoryDirty(true);
                            setCategoryError("");
                          }}
                          className="w-full rounded-xl border-2 border-emerald-400 bg-white px-3.5 py-2 text-sm font-semibold text-[#0F172A]"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nonItRoleLevels.includes("regular")}
                          onChange={() => toggleNonItRoleLevel("regular")}
                          className="w-4 h-4 accent-emerald-600 shrink-0"
                        />
                        <div>
                          <p className="text-xs font-extrabold text-[#0F172A]">Regular Jobs</p>
                          <p className="text-[11px] text-slate-500">Full-time &amp; general roles</p>
                        </div>
                      </label>

                      <label className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={nonItRoleLevels.includes("freshers_internships")}
                          onChange={() => toggleNonItRoleLevel("freshers_internships")}
                          className="w-4 h-4 accent-emerald-600 shrink-0"
                        />
                        <div>
                          <p className="text-xs font-extrabold text-[#0F172A]">
                            Freshers &amp; Internships
                          </p>
                          <p className="text-[11px] text-slate-500">Trainee &amp; internship roles</p>
                        </div>
                      </label>
                    </div>
                  </div>
                )}

                {categoryError && (
                  <div
                    role="alert"
                    className="rounded-xl px-3.5 py-2.5 text-xs font-bold border bg-rose-50 border-rose-200 text-rose-700"
                  >
                    {categoryError}
                  </div>
                )}
              </div>
            )}

            {/* STEP 8: AI / LLM SETUP (OPTIONAL) */}
            {step === 8 && (
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] flex items-center gap-2">
                    <Cpu size={22} className="text-violet-600" />
                    AI / LLM Setup (Optional)
                  </h2>
                </div>

                {/* Required Top Callout */}
                <div className="p-4 rounded-2xl bg-[#DCFCE7]/85 border border-emerald-300 text-emerald-950 text-xs sm:text-sm font-semibold leading-relaxed flex items-start gap-2.5">
                  <Bot size={18} className="text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    If you don&apos;t want to set this up right now or don&apos;t have an API key, you can safely skip this option. JobHunter AI works smoothly without an API key.
                  </span>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-[#F5F3FF]/80 border border-violet-200 space-y-3.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer bg-white px-4 py-3 rounded-xl border border-violet-200">
                    <div>
                      <p className="text-sm font-extrabold text-[#0F172A]">Enable AI LLM Engine</p>
                      <p className="text-xs text-slate-500">
                        Optional — boosts semantic CV matching and AI cover letters.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={aiEnabled}
                      onChange={(e) => {
                        setAiEnabled(e.target.checked);
                        setAiDirty(true);
                      }}
                      className="w-5 h-5 accent-violet-600 shrink-0"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        AI Provider
                      </label>
                      <select
                        value={aiProvider}
                        onChange={(e) => {
                          setAiProvider(e.target.value);
                          setAiDirty(true);
                        }}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-[#0F172A]"
                      >
                        {AI_PROVIDERS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        API Key
                      </label>
                      <div className="relative">
                        <input
                          type={showAiKey ? "text" : "password"}
                          placeholder="Paste your API key (optional)"
                          value={aiApiKey}
                          onChange={(e) => {
                            setAiApiKey(e.target.value);
                            setAiDirty(true);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-10 py-2.5 text-sm text-[#0F172A]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAiKey((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                          aria-label={showAiKey ? "Hide API key" : "Show API key"}
                        >
                          {showAiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={aiTesting}
                      onClick={handleWizardTestAI}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Sparkles size={14} />
                      {aiTesting ? "Testing..." : "Test Connection"}
                    </button>
                  </div>

                  {aiStatusMsg && (
                    <div
                      role="alert"
                      className={`rounded-xl px-3.5 py-2.5 text-xs font-bold border ${
                        aiStatusType === "error"
                          ? "bg-rose-50 border-rose-200 text-rose-700"
                          : "bg-emerald-50 border-emerald-200 text-emerald-800"
                      }`}
                    >
                      {aiStatusMsg}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-6 sm:px-8 py-4 bg-slate-50/90 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            {step > 1 && (
              <button
                type="button"
                disabled={isBusy || isTransitioning}
                onClick={() => transitionToStep(step - 1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft size={15} /> Back
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Per-step Skip on optional steps 2, 4, 6, 7 */}
            {[2, 4, 6, 7].includes(step) && (
              <button
                type="button"
                disabled={isBusy || isTransitioning}
                onClick={() => transitionToStep(step + 1)}
                className="px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition cursor-pointer disabled:opacity-50"
              >
                Skip this step
              </button>
            )}

            {step < TOTAL_STEPS ? (
              <button
                type="button"
                disabled={isBusy || isTransitioning}
                onClick={handleNextStep}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-60"
              >
                {busyAction === "next" ? "Saving..." : "Next"}
                <ArrowRight size={15} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSkipFinalStepAndFinish}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs sm:text-sm font-bold transition cursor-pointer disabled:opacity-50"
                >
                  {busyAction === "skip-finish" ? "Finishing..." : "Skip & Finish"}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSaveAndFinish}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 hover:from-emerald-700 hover:to-sky-700 text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle size={15} />
                  {busyAction === "save-finish" ? "Saving..." : "Save & Finish"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
