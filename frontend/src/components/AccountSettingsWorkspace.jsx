import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  Briefcase,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  Crown,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Headphones,
  Info,
  Key,
  LayoutGrid,
  Lock,
  Mail,
  MapPin,
  Moon,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
  Save,
  Scale,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Upload,
  User,
  UserCircle,
  X,
} from "lucide-react";
import {
  changePassword,
  clearAgentLogs,
  deleteUserAccount,
  exportUserData,
  fetchEaseApply,
  selectEaseApplyCV,
  toggleUser2FA,
  updateEaseApplySettings,
  updateUserProfile,
} from "../api";
import {
  DATE_FORMAT_OPTIONS,
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_ZONE,
  TIME_ZONE_OPTIONS,
  formatDateOnly,
  formatDateTimeInZone,
  saveGlobalRegionPrefs,
} from "../utils/dateTimeFormat";
import { AboutJobHuntTab, HelpAndSupportTab } from "./SupportAndAboutTabs";
import {
  AutoApplySettingsTab,
  IntegrationsSettingsTab,
  NotificationsSettingsTab,
} from "./SettingsExtraTabs";

const SETTINGS_SUBTABS = [
  { id: "account", label: "Account Settings", icon: UserCircle, populated: true },
  { id: "preferences", label: "Preferences", icon: SlidersHorizontal, populated: true },
  { id: "auto-apply", label: "Auto Apply Settings", icon: Play, populated: true },
  { id: "notifications", label: "Notifications", icon: Bell, populated: true },
  { id: "integrations", label: "Integrations", icon: Puzzle, populated: true },
  { id: "privacy", label: "Privacy & Security", icon: Shield, populated: true },
  { id: "billing", label: "Billing & Plan", icon: CreditCard, populated: true },
  { id: "help", label: "Help & Support", icon: Headphones, populated: true },
  { id: "about", label: "About JobHunt AI", icon: Info, populated: true },
];

const LANGUAGE_OPTIONS = ["English", "Urdu", "Roman English", "English (US / Global)"];
const ACCENT_COLORS = [
  { id: "indigo", hex: "#5B4CE6", label: "Indigo" },
  { id: "blue", hex: "#3B82F6", label: "Royal Blue" },
  { id: "sky", hex: "#0EA5E9", label: "Sky" },
  { id: "emerald", hex: "#10B981", label: "Emerald" },
  { id: "amber", hex: "#F59E0B", label: "Amber" },
  { id: "pink", hex: "#EC4899", label: "Pink" },
  { id: "rose", hex: "#EF4444", label: "Coral" },
];
const ITEMS_PER_PAGE_OPTIONS = [6, 10, 20, 30];
const DEFAULT_VIEW_OPTIONS = [
  { value: "dashboard", label: "Overview", icon: BarChart3 },
  { value: "analytics", label: "Analytics", icon: Target },
  { value: "jobs", label: "Jobs", icon: Briefcase },
];
const DEFAULT_JOB_TYPE_OPTIONS = [
  { value: "", label: "All Jobs" },
  { value: "full-time", label: "Full-time" },
  { value: "internship", label: "Internship" },
  { value: "part-time", label: "Part-time" },
  { value: "contract", label: "Contract" },
];
const MATCH_SCORE_OPTIONS = [50, 60, 70, 75, 80, 85, 90];
const LOCATION_OPTIONS = [
  "Karachi",
  "Lahore",
  "Islamabad",
  "Rawalpindi",
  "Faisalabad",
  "Multan",
  "Peshawar",
  "Quetta",
  "Hyderabad",
  "Sialkot",
  "Gujranwala",
  "Bahawalpur",
  "Overall Pakistan",
];
const VISIBILITY_OPTIONS = [
  { value: "recommended", label: "Recommended", desc: "Your profile is visible to recommended employers." },
  { value: "public", label: "Public", desc: "Your profile is discoverable by verified recruiters." },
  { value: "private", label: "Private", desc: "Only you can see your profile and career details." },
];

function formatMemberSince(iso, opts = {}) {
  if (!iso) return "Active Member";
  return formatDateOnly(iso, opts) || "Active Member";
}

function formatDateTime(iso, opts = {}) {
  if (!iso) return "Not recorded yet";
  return formatDateTimeInZone(iso, opts) || "Not recorded yet";
}

function getInitials(name, email) {
  const src = String(name || email || "U").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function ToggleSwitch({ checked, disabled = false, loading = false, onChange, ariaLabel }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={ariaLabel}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? "bg-[#5B4CE6]" : "bg-slate-300"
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

function evaluatePwRules(pw) {
  const v = String(pw || "");
  return {
    minLen: v.length >= 8,
    hasUpper: /[A-Z]/.test(v),
    hasNum: /\d/.test(v),
    hasSpec: /[^A-Za-z0-9]/.test(v),
  };
}

export default function AccountSettingsWorkspace({
  user,
  isAdminUser = false,
  settings,
  stats = {},
  jobs = [],
  cvs = [],
  logs = [],
  initialSubTab = null,
  openLiveChatSignal = 0,
  waAvailability = { available: true },
  profileAvatar = "",
  avatarUrlInput = "",
  setAvatarUrlInput,
  onSaveAvatarUrl,
  onAvatarFileUpload,
  onRemoveAvatar,
  dashboardTheme = "light",
  onChangeDashboardTheme,
  defaultJobType = "",
  onChangeDefaultJobType,
  onPatchSettings,
  onUpdateUserState,
  onNavigateTab,
  onRefreshLogs,
  onLogout,
  onRegisterUnsavedGuard,
  showToast,
}) {
  const [activeSubTab, setActiveSubTab] = useState(initialSubTab || "account");
  const subTabGuardRef = useRef(null);
  const [pendingSubTab, setPendingSubTab] = useState(null);
  const [savingBeforeSubTab, setSavingBeforeSubTab] = useState(false);
  const prefKey = `jobhunter_account_prefs_${user?.id || "anon"}`;

  const handleRegisterSubTabGuard = (guardObj) => {
    subTabGuardRef.current = guardObj;
    onRegisterUnsavedGuard?.(guardObj);
  };

  useEffect(() => {
    return () => {
      subTabGuardRef.current = null;
      onRegisterUnsavedGuard?.(null);
    };
  }, []);

  const handleRequestSubTabSwitch = (nextSubId) => {
    if (nextSubId === activeSubTab) return;
    if (subTabGuardRef.current?.dirty) {
      setPendingSubTab(nextSubId);
      return;
    }
    setActiveSubTab(nextSubId);
  };

  useEffect(() => {
    if (initialSubTab && SETTINGS_SUBTABS.some((t) => t.id === initialSubTab)) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab, openLiveChatSignal]);

  // Per-user UI, notification, regional & privacy preferences persisted in localStorage
  const [localPrefs, setLocalPrefs] = useState(() => {
    const defaults = {
      language: "English",
      accentColor: "#5B4CE6",
      defaultView: "dashboard",
      itemsPerPage: 10,
      showQuickActions: true,
      excludeKeywords: "",
      timeZone: DEFAULT_TIME_ZONE,
      dateFormat: DEFAULT_DATE_FORMAT,
      notifJobMatches: true,
      notifAppUpdates: true,
      notifInterviews: true,
      notifWeeklyReports: true,
      profileVisibility: "recommended",
      activityVisibility: true,
      showResume: true,
      inAppNotifications: true,
    };
    try {
      const raw = localStorage.getItem(prefKey);
      const parsed = raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
      if (!LANGUAGE_OPTIONS.includes(parsed.language)) {
        parsed.language = "English";
      }
      return parsed;
    } catch {
      return defaults;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(prefKey, JSON.stringify(localPrefs));
      saveGlobalRegionPrefs(localPrefs.timeZone, localPrefs.dateFormat);
      if (typeof document !== "undefined" && localPrefs.accentColor) {
        document.documentElement.style.setProperty("--jh-accent", localPrefs.accentColor);
      }
    } catch {
      // ignore storage quota
    }
  }, [prefKey, localPrefs]);

  // Inline feedback banner state per card
  const [cardStatus, setCardStatus] = useState({});
  const setStatus = (card, type, text) => {
    setCardStatus((prev) => ({ ...prev, [card]: { type, text, at: Date.now() } }));
  };

  // Profile Edit modal state
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editFullName, setEditFullName] = useState(user?.full_name || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [avatarImgError, setAvatarImgError] = useState(false);
  const avatarFileInputRef = useRef(null);

  useEffect(() => {
    setEditFullName(user?.full_name || "");
  }, [user?.full_name]);

  useEffect(() => {
    setAvatarImgError(false);
  }, [profileAvatar]);

  // Ease Apply state fetched directly from /ease-apply
  const [eaState, setEaState] = useState(null);
  const [eaLoading, setEaLoading] = useState(true);
  const [eaSaving, setEaSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setEaLoading(true);
    fetchEaseApply()
      .then((res) => {
        if (active) setEaState(res);
      })
      .catch(() => {
        if (active) setEaState(null);
      })
      .finally(() => {
        if (active) setEaLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, cvs.length]);

  // 2FA state
  const [toggling2FA, setToggling2FA] = useState(false);

  // Change Password modal state
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: "", next: "", confirm: "" });
  const [pwShow, setPwShow] = useState({ current: false, next: false, confirm: false });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");

  // Login Activity modal
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  // Data Export & Clear History & Delete Account modals
  const [exportingData, setExportingData] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Legal Modals
  const [legalModal, setLegalModal] = useState(null); // "privacy" | "terms" | null

  // Communication saving state
  const [commSavingKey, setCommSavingKey] = useState("");

  const activeSubTabMeta = useMemo(
    () => SETTINGS_SUBTABS.find((t) => t.id === activeSubTab) || SETTINGS_SUBTABS[0],
    [activeSubTab]
  );

  // Active city & match score derived from live backend settings
  const activeBlock = settings?.active_filter_block === "non_it" ? "non_it" : "it";
  const currentTargetLocation =
    activeBlock === "non_it"
      ? settings?.non_it_city || "Karachi"
      : settings?.it_city || "Karachi";
  const currentMinMatch = Number(settings?.min_match_score ?? 0) || 80;
  const eaSettings = eaState?.settings || {};
  const hasNoCV = cvs.length === 0;
  const needsCVChoice = cvs.length > 1 && !eaSettings.selected_cv_id;

  // --- Handlers ---

  const handleValidatedAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      const msg = "Please select a valid image file (PNG, JPG, or WebP).";
      setStatus("profile", "error", msg);
      showToast?.("error", msg);
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      const msg = "Profile photo must be 5 MB or smaller.";
      setStatus("profile", "error", msg);
      showToast?.("error", msg);
      e.target.value = "";
      return;
    }
    onAvatarFileUpload?.(e);
    setStatus("profile", "success", "Profile photo updated.");
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileError("");
    const cleaned = (editFullName || "").trim();
    if (cleaned.length < 2) {
      setProfileError("Display name must be at least 2 characters.");
      return;
    }
    setSavingProfile(true);
    try {
      const updatedUser = await updateUserProfile({ full_name: cleaned });
      onUpdateUserState?.(updatedUser);
      if ((avatarUrlInput || "").trim()) {
        onSaveAvatarUrl?.();
      }
      setEditProfileOpen(false);
      setStatus("profile", "success", "Profile saved.");
      showToast?.("success", "Profile updated successfully.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to update profile.";
      setProfileError(msg);
      setStatus("profile", "error", msg);
      showToast?.("error", msg);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLanguageChange = (val) => {
    setLocalPrefs((prev) => ({ ...prev, language: val }));
    setStatus("preferences", "success", `Language set to ${val}.`);
    setStatus("prefsRegion", "success", `Language set to ${val}.`);
  };

  const handleSaveAllPreferences = () => {
    try {
      localStorage.setItem(prefKey, JSON.stringify(localPrefs));
      saveGlobalRegionPrefs(localPrefs.timeZone, localPrefs.dateFormat);
      if (user?.id) {
        localStorage.setItem(`jobhunter_default_view_${user.id}`, localPrefs.defaultView || "dashboard");
      }
      setStatus("prefsFooter", "success", "All preferences saved.");
      showToast?.("success", "Preferences saved (including Asia/Karachi timezone & layout).");
    } catch {
      const msg = "Could not save preferences to browser storage.";
      setStatus("prefsFooter", "error", msg);
      showToast?.("error", msg);
    }
  };

  const activeCvTopSkills = useMemo(() => {
    const activeCv = (cvs || []).find((c) => c.is_active) || (cvs || [])[0];
    if (!activeCv?.skills) return [];
    return String(activeCv.skills)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
  }, [cvs]);

  const handleThemeChange = (mode) => {
    onChangeDashboardTheme?.(mode);
    const accentMeta = ACCENT_COLORS.find((c) => c.id === mode);
    const label =
      mode === "dark"
        ? "Dark"
        : mode === "light"
        ? "Light"
        : accentMeta
        ? `${accentMeta.label} Theme`
        : "Light";
    setStatus("preferences", "success", `Switched to ${label}.`);
    setStatus("prefsAppearance", "success", `${label} active.`);
  };

  const handleDefaultJobTypeChange = (val) => {
    onChangeDefaultJobType?.(val);
    const label = DEFAULT_JOB_TYPE_OPTIONS.find((o) => o.value === val)?.label || "All Jobs";
    setStatus("preferences", "success", `Default job type set to ${label}.`);
  };

  const handleEaseApplyUpdate = async (patch, successMsg) => {
    if (hasNoCV && patch.enabled) {
      const msg = "You cannot enable Ease Apply because no CV is uploaded. Please upload a CV first.";
      setStatus("autoApply", "error", msg);
      showToast?.("error", msg);
      return;
    }
    setEaSaving(true);
    setStatus("autoApply", "loading", "Saving Ease Apply settings...");
    try {
      const res = await updateEaseApplySettings(patch);
      setEaState((prev) => ({ ...(prev || {}), ...(res || {}), settings: res?.settings || { ...(prev?.settings || {}), ...patch } }));
      setStatus("autoApply", "success", successMsg || "Auto Apply settings saved.");
      showToast?.("success", successMsg || "Auto Apply settings updated.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to update Ease Apply settings.";
      setStatus("autoApply", "error", msg);
      showToast?.("error", msg);
    } finally {
      setEaSaving(false);
    }
  };

  const handleSelectEaseApplyCV = async (cvIdStr) => {
    const cvId = Number(cvIdStr);
    if (!cvId) return;
    setEaSaving(true);
    setStatus("autoApply", "loading", "Updating selected CV...");
    try {
      const res = await selectEaseApplyCV(cvId);
      setEaState((prev) => ({ ...(prev || {}), ...(res || {}), settings: res?.settings || { ...(prev?.settings || {}), selected_cv_id: cvId } }));
      setStatus("autoApply", "success", "Selected CV saved for Ease Apply.");
      showToast?.("success", "Ease Apply CV updated.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to select CV.";
      setStatus("autoApply", "error", msg);
      showToast?.("error", msg);
    } finally {
      setEaSaving(false);
    }
  };

  const handleBackendPreferencePatch = async (cardKey, patch, successMsg) => {
    if (!onPatchSettings) return;
    setStatus(cardKey, "loading", "Saving...");
    try {
      await onPatchSettings(patch);
      setStatus(cardKey, "success", successMsg);
      showToast?.("success", successMsg);
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to save preference.";
      setStatus(cardKey, "error", msg);
      showToast?.("error", msg);
    }
  };

  const handleToggle2FAClick = async () => {
    if (isAdminUser) {
      showToast?.("error", "Admin 2FA is mandatory and cannot be disabled.");
      return;
    }
    setToggling2FA(true);
    const nextVal = !user?.two_fa_enabled;
    try {
      const updatedUser = await toggleUser2FA(nextVal);
      onUpdateUserState?.(updatedUser);
      const msg = updatedUser.two_fa_enabled
        ? "Two-Factor Authentication (2FA) enabled."
        : "Two-Factor Authentication (2FA) disabled.";
      setStatus("security", "success", msg);
      setStatus("securityQuick", "success", msg);
      showToast?.("success", msg);
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to update 2FA setting.";
      setStatus("security", "error", msg);
      setStatus("securityQuick", "error", msg);
      showToast?.("error", msg);
    } finally {
      setToggling2FA(false);
    }
  };

  const handleSubmitPasswordChange = async (e) => {
    e.preventDefault();
    setPwError("");
    const rules = evaluatePwRules(pwForm.next);
    if (!pwForm.current.trim()) {
      setPwError("Please enter your current password.");
      return;
    }
    if (!rules.minLen || !rules.hasUpper || !rules.hasNum || !rules.hasSpec) {
      setPwError("New password must be 8+ chars with an uppercase letter, number, and special character.");
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      setPwError("New password and confirm password do not match.");
      return;
    }
    setPwSaving(true);
    try {
      await changePassword({
        current_password: pwForm.current,
        new_password: pwForm.next,
      });
      setPwForm({ current: "", next: "", confirm: "" });
      setPwModalOpen(false);
      setStatus("security", "success", "Password updated successfully.");
      setStatus("securityQuick", "success", "Password updated successfully.");
      showToast?.("success", "Password changed successfully.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Could not change password.";
      setPwError(msg);
    } finally {
      setPwSaving(false);
    }
  };

  const handleExportData = async () => {
    setExportingData(true);
    setStatus("dataPrivacy", "loading", "Preparing your data export...");
    try {
      const data = await exportUserData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `jobhunter-ai-export-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus("dataPrivacy", "success", "Account data exported (JSON).");
      setStatus("securityQuick", "success", "Account data exported (JSON).");
      showToast?.("success", "Your account data export has been downloaded.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to export account data.";
      setStatus("dataPrivacy", "error", msg);
      setStatus("securityQuick", "error", msg);
      showToast?.("error", msg);
    } finally {
      setExportingData(false);
    }
  };

  const handleConfirmClearHistory = async () => {
    setClearingHistory(true);
    setStatus("dataPrivacy", "loading", "Clearing scan & search history...");
    try {
      await clearAgentLogs();
      try {
        localStorage.removeItem("jobhunter_inbox_reminders");
      } catch {
        // ignore
      }
      await onRefreshLogs?.();
      setClearConfirmOpen(false);
      setStatus("dataPrivacy", "success", "Search and scan history cleared.");
      showToast?.("success", "Search & scan history cleared successfully.");
    } catch (err) {
      const msg = err?.response?.data?.detail || "Failed to clear search history.";
      setStatus("dataPrivacy", "error", msg);
      showToast?.("error", msg);
    } finally {
      setClearingHistory(false);
    }
  };

  const handleConfirmDeleteAccount = async (e) => {
    e.preventDefault();
    setDeleteError("");
    if (isAdminUser) {
      setDeleteError("System Administrator accounts cannot be self-deleted.");
      return;
    }
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      setDeleteError("Type DELETE in uppercase to confirm.");
      return;
    }
    if (!deletePassword.trim()) {
      setDeleteError("Please enter your current password to confirm deletion.");
      return;
    }
    setDeletingAccount(true);
    try {
      await deleteUserAccount({
        password: deletePassword,
        confirmation: deleteConfirmText.trim(),
      });
      setDeleteModalOpen(false);
      showToast?.("success", "Your account has been permanently deleted.");
      onLogout?.();
    } catch (err) {
      const msg = err?.response?.data?.detail || "Account deletion failed.";
      setDeleteError(msg);
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleCommToggle = async (channel, nextVal) => {
    if (channel === "in_app") {
      setLocalPrefs((prev) => ({ ...prev, inAppNotifications: nextVal }));
      setStatus("comm", "success", `In-app notifications ${nextVal ? "enabled" : "muted"}.`);
      return;
    }
    setCommSavingKey(channel);
    try {
      if (channel === "email") {
        await handleBackendPreferencePatch(
          "comm",
          { email_enabled: nextVal },
          `Email notifications ${nextVal ? "enabled" : "disabled"}.`
        );
      } else if (channel === "telegram_whatsapp") {
        const hasWa = Boolean((settings?.whatsapp_number || "").trim()) && waAvailability.available;
        if (hasWa) {
          await handleBackendPreferencePatch(
            "comm",
            { whatsapp_alerts_enabled: nextVal },
            `WhatsApp alerts ${nextVal ? "enabled" : "disabled"}.`
          );
        } else {
          await handleBackendPreferencePatch(
            "comm",
            { telegram_enabled: nextVal },
            `Telegram notifications ${nextVal ? "enabled" : "disabled"}.`
          );
        }
      }
    } finally {
      setCommSavingKey("");
    }
  };

  const renderStatusPill = (cardKey) => {
    const st = cardStatus[cardKey];
    if (!st) return null;
    if (st.type === "loading") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5B4CE6] bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
          <RefreshCw size={11} className="animate-spin" />
          {st.text}
        </span>
      );
    }
    if (st.type === "error") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
          <AlertTriangle size={11} />
          {st.text}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
        <CheckCircle2 size={11} />
        {st.text}
      </span>
    );
  };

  const pwRules = evaluatePwRules(pwForm.next);
  const waOrTelegramEnabled =
    Boolean((settings?.whatsapp_number || "").trim()) && waAvailability.available
      ? Boolean(settings?.whatsapp_alerts_enabled)
      : Boolean(settings?.telegram_enabled);

  return (
    <div className="bg-white/90 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5 pb-10">
      {/* TOP HEADER BANNER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
            {activeSubTab === "privacy" ? (
              <ShieldCheck size={22} />
            ) : activeSubTab === "preferences" ? (
              <SlidersHorizontal size={22} />
            ) : activeSubTab === "auto-apply" ? (
              <Play size={22} />
            ) : activeSubTab === "notifications" ? (
              <Bell size={22} />
            ) : activeSubTab === "integrations" ? (
              <Puzzle size={22} />
            ) : activeSubTab === "billing" ? (
              <CreditCard size={22} />
            ) : activeSubTab === "help" ? (
              <Headphones size={22} />
            ) : activeSubTab === "about" ? (
              <Info size={22} />
            ) : (
              <Settings size={22} />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {activeSubTab === "privacy"
                ? "Privacy & Security"
                : activeSubTab === "preferences"
                ? "Preferences"
                : activeSubTab === "auto-apply"
                ? "Auto Apply Settings"
                : activeSubTab === "notifications"
                ? "Notifications"
                : activeSubTab === "integrations"
                ? "Integrations"
                : activeSubTab === "billing"
                ? "Billing & Plan"
                : activeSubTab === "help"
                ? "Help & Support"
                : activeSubTab === "about"
                ? "About JobHunt AI"
                : "Settings"}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {activeSubTab === "privacy"
                ? "Keep your account and data safe with advanced security options."
                : activeSubTab === "preferences"
                ? "Customize your JobHunter AI appearance, layout, language, and Pakistan timezone."
                : activeSubTab === "auto-apply"
                ? "Configure automated job application rules, CV gating, daily limits, and portal guards."
                : activeSubTab === "notifications"
                ? "Manage job match digests, application updates, WhatsApp alerts, and weekly reports."
                : activeSubTab === "integrations"
                ? "Monitor and manage WhatsApp AI Agent, Groq LLM, RapidAPI JSearch, and Email connections."
                : activeSubTab === "billing"
                ? "Choose the right plan and view subscription availability."
                : activeSubTab === "help"
                ? "We're here to help! Find answers, get support, or chat with our team."
                : activeSubTab === "about"
                ? "Learn about JobHunt AI, our mission, features, and developer contact."
                : "Manage your account, preferences and JobHunter AI settings."}
            </p>
          </div>
        </div>
      </div>

      {/* MAIN 2-COLUMN SHELL: LEFT SUB-NAV + RIGHT CONTENT */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT SUB-NAVIGATION (Horizontal scrollable strip on < lg, vertical rail on lg+) */}
        <aside className="lg:col-span-3 min-w-0">
          <nav
            aria-label="Settings sections"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible"
          >
            {SETTINGS_SUBTABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleRequestSubTabSwitch(tab.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap shrink-0 lg:w-full text-left cursor-pointer border ${
                    isActive
                      ? "bg-[#F3F1FE] text-[#5B4CE6] border-[#DDD6FE] shadow-2xs"
                      : "bg-transparent text-slate-700 hover:bg-slate-50 hover:text-slate-900 border-transparent"
                  }`}
                >
                  <Icon
                    size={16}
                    className={isActive ? "text-[#5B4CE6] shrink-0" : "text-[#5B4CE6]/85 shrink-0"}
                  />
                  <span className="truncate flex-1">{tab.label}</span>
                  {tab.id === "auto-apply" && (
                    <Lock size={12} className="text-amber-600 shrink-0" title="Working in Process — Coming Soon" />
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* RIGHT CONTENT AREA */}
        <div className="lg:col-span-9 min-w-0">
          {/* STRICT EMPTY-TAB RULE: Blank container for all 7 non-populated sub-tabs */}
          {!activeSubTabMeta.populated && (
            <div
              aria-label={activeSubTabMeta.label}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-xs min-h-[480px] w-full"
            />
          )}

          {/* ======================== TAB 1: ACCOUNT SETTINGS (IMAGE 1) ======================== */}
          {activeSubTab === "account" && (
            <div className="space-y-4">
              {/* TOP PROFILE CARD */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {/* Avatar + Camera Upload Badge */}
                    <div className="relative shrink-0">
                      {profileAvatar && !avatarImgError ? (
                        <img
                          src={profileAvatar}
                          alt={user?.full_name || "Profile"}
                          onError={() => setAvatarImgError(true)}
                          className="w-20 h-20 rounded-full object-cover border-2 border-indigo-100 shadow-xs"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-full bg-indigo-50 border-2 border-indigo-100 text-[#5B4CE6] flex items-center justify-center text-xl font-extrabold shadow-xs">
                          {getInitials(user?.full_name, user?.email)}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        title="Upload profile photo"
                        className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white border-2 border-white shadow-sm flex items-center justify-center transition cursor-pointer"
                      >
                        <Camera size={14} />
                      </button>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleValidatedAvatarUpload}
                        className="hidden"
                      />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                        Account Settings
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-500">
                        Update your profile and account information.
                      </p>
                      <div className="pt-1 space-y-1 text-xs sm:text-sm text-slate-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <User size={14} className="text-slate-400 shrink-0" />
                          <span className="font-bold text-slate-900">{user?.full_name}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-[#5B4CE6] border border-indigo-100">
                            {isAdminUser ? "Administrator" : "Member"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-600">
                          <Mail size={14} className="text-slate-400 shrink-0" />
                          <span className="truncate">{user?.email}</span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-500 text-xs">
                          <Calendar size={14} className="text-slate-400 shrink-0" />
                          <span>
                            Member since:{" "}
                            {formatMemberSince(user?.created_at, {
                              timeZone: localPrefs.timeZone,
                              dateFormat: localPrefs.dateFormat,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                    {renderStatusPill("profile")}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileError("");
                        setEditFullName(user?.full_name || "");
                        setEditProfileOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-indigo-50 text-[#5B4CE6] border border-[#DDD6FE] text-xs sm:text-sm font-bold transition cursor-pointer shadow-2xs"
                    >
                      <Edit3 size={14} />
                      Edit Profile
                    </button>
                  </div>
                </div>
              </div>

              {/* 2x2 GRID OF SETTINGS CARDS */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* CARD 1: PREFERENCES */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <SlidersHorizontal size={18} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">Preferences</h3>
                        <p className="text-xs text-slate-500">
                          Customize how JobHunter AI works for you.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("preferences")}
                  </div>

                  <div className="space-y-3.5 pt-1">
                    {/* Language */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Globe size={15} className="text-[#5B4CE6]" />
                        Language
                      </label>
                      <select
                        value={localPrefs.language}
                        onChange={(e) => handleLanguageChange(e.target.value)}
                        className="w-full sm:w-44 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {LANGUAGE_OPTIONS.map((lang) => (
                          <option key={lang} value={lang}>
                            {lang}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Dashboard Theme (Light / Dark) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Palette size={15} className="text-[#5B4CE6]" />
                        Dashboard Theme
                      </span>
                      <div className="inline-flex items-center gap-1.5 bg-slate-100/90 border border-slate-200 p-1 rounded-xl w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => handleThemeChange("light")}
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            dashboardTheme === "light"
                              ? "bg-[#5B4CE6] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Sun size={13} />
                          Light
                        </button>
                        <button
                          type="button"
                          onClick={() => handleThemeChange("dark")}
                          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            dashboardTheme === "dark"
                              ? "bg-[#5B4CE6] text-white shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Moon size={13} />
                          Dark
                        </button>
                      </div>
                    </div>

                    {/* Default Job Type */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Briefcase size={15} className="text-[#5B4CE6]" />
                        Default Job Type
                      </label>
                      <select
                        value={defaultJobType}
                        onChange={(e) => handleDefaultJobTypeChange(e.target.value)}
                        className="w-full sm:w-44 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {DEFAULT_JOB_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value || "all"} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* CARD 2: AUTO APPLY SETTINGS (CURRENTLY LOCKED — WORKING IN PROCESS, COMING SOON) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4 opacity-85">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Lock size={18} className="text-amber-600 mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Auto Apply Settings
                        </h3>
                        <p className="text-xs text-slate-500">
                          Currently locked while automation is being finalized.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                      <Lock size={10} /> Coming Soon
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center space-y-2">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-800">
                      Working in Process — Coming Soon
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Auto Apply controls are temporarily locked. Manual job links, CV ATS checks, and WhatsApp/Email alerts remain fully active.
                    </p>
                    <div className="pt-1 flex items-center justify-center">
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-200 text-slate-500 border border-slate-300 text-xs font-extrabold cursor-not-allowed"
                      >
                        <Lock size={12} />
                        <span>Locked</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* CARD 3: NOTIFICATIONS */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Bell size={18} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">Notifications</h3>
                        <p className="text-xs text-slate-500">
                          Choose what notifications you want to receive.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("notifications")}
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Sparkles size={15} className="text-[#5B4CE6]" />
                        New Job Matches
                      </span>
                      <ToggleSwitch
                        checked={Boolean(settings?.email_enabled && localPrefs.notifJobMatches)}
                        ariaLabel="Toggle New Job Matches notifications"
                        onChange={async (next) => {
                          setLocalPrefs((prev) => ({ ...prev, notifJobMatches: next }));
                          await handleBackendPreferencePatch(
                            "notifications",
                            { email_enabled: next },
                            `New Job Matches alerts ${next ? "enabled" : "paused"}.`
                          );
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <FileText size={15} className="text-[#5B4CE6]" />
                        Application Updates
                      </span>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.notifAppUpdates)}
                        ariaLabel="Toggle Application Updates notifications"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, notifAppUpdates: next }));
                          setStatus(
                            "notifications",
                            "success",
                            `Application updates ${next ? "enabled" : "muted"}.`
                          );
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Mail size={15} className="text-[#5B4CE6]" />
                        Interview Invitations
                      </span>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.notifInterviews)}
                        ariaLabel="Toggle Interview Invitations notifications"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, notifInterviews: next }));
                          setStatus(
                            "notifications",
                            "success",
                            `Interview alerts ${next ? "enabled" : "muted"}.`
                          );
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <BarChart3 size={15} className="text-[#5B4CE6]" />
                        Weekly Reports
                      </span>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.notifWeeklyReports)}
                        ariaLabel="Toggle Weekly Reports"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, notifWeeklyReports: next }));
                          setStatus(
                            "notifications",
                            "success",
                            `Weekly reports ${next ? "enabled" : "muted"}.`
                          );
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* CARD 4: PRIVACY & SECURITY QUICK SHORTCUTS */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Shield size={18} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Privacy &amp; Security
                        </h3>
                        <p className="text-xs text-slate-500">Keep your account secure.</p>
                      </div>
                    </div>
                    {renderStatusPill("securityQuick")}
                  </div>

                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Lock size={15} className="text-[#5B4CE6]" />
                        Change Password
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPwError("");
                          setPwModalOpen(true);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer"
                      >
                        Change
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <ShieldCheck size={15} className="text-[#5B4CE6]" />
                        Two-Factor Authentication
                      </span>
                      {isAdminUser ? (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          Always On
                        </span>
                      ) : (
                        <ToggleSwitch
                          checked={Boolean(user?.two_fa_enabled)}
                          loading={toggling2FA}
                          ariaLabel="Toggle Two-Factor Authentication"
                          onChange={handleToggle2FAClick}
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Download size={15} className="text-[#5B4CE6]" />
                        Data Export
                      </span>
                      <button
                        type="button"
                        disabled={exportingData}
                        onClick={handleExportData}
                        className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        {exportingData ? "Exporting..." : "Export Data"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ======================== TAB: PREFERENCES ======================== */}
          {activeSubTab === "preferences" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* CARD 1: APPEARANCE */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Palette size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">Appearance</h3>
                        <p className="text-xs text-slate-500">Choose your preferred look.</p>
                      </div>
                    </div>
                    {renderStatusPill("prefsAppearance")}
                  </div>

                  {/* Theme Preview Cards (Dark / Light) */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-700">Theme</p>
                    <div className="grid grid-cols-2 gap-3">
                      {/* Dark Theme Preview */}
                      <button
                        type="button"
                        onClick={() => {
                          handleThemeChange("dark");
                          setStatus("prefsAppearance", "success", "Dark theme active.");
                        }}
                        className={`relative rounded-2xl border-2 p-2.5 text-left transition cursor-pointer ${
                          dashboardTheme === "dark"
                            ? "border-[#5B4CE6] ring-2 ring-[#5B4CE6]/20"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="rounded-xl bg-[#0F172A] border border-slate-700 p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="w-8 h-1.5 rounded-full bg-emerald-500/70" />
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center ${
                                dashboardTheme === "dark"
                                  ? "bg-[#5B4CE6] text-white"
                                  : "border border-slate-500"
                              }`}
                            >
                              {dashboardTheme === "dark" && <Check size={10} strokeWidth={3} />}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="h-2 w-3/4 rounded bg-slate-700" />
                            <div className="h-2 w-1/2 rounded bg-slate-800" />
                          </div>
                          <div className="pt-1 flex items-center justify-center gap-1 text-[11px] font-bold text-slate-100">
                            <Moon size={12} className="text-indigo-300" />
                            Dark
                          </div>
                        </div>
                      </button>

                      {/* Light Theme Preview */}
                      <button
                        type="button"
                        onClick={() => {
                          handleThemeChange("light");
                          setStatus("prefsAppearance", "success", "Light theme active.");
                        }}
                        className={`relative rounded-2xl border-2 p-2.5 text-left transition cursor-pointer ${
                          dashboardTheme === "light"
                            ? "border-[#5B4CE6] ring-2 ring-[#5B4CE6]/20"
                            : "border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="jh-theme-preview-light rounded-xl bg-[#F8FAFC] border border-slate-200 p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="w-8 h-1.5 rounded-full bg-emerald-600/70" />
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center ${
                                dashboardTheme === "light"
                                  ? "bg-[#5B4CE6] text-white"
                                  : "border border-slate-400"
                              }`}
                            >
                              {dashboardTheme === "light" && <Check size={10} strokeWidth={3} />}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="h-2 w-3/4 rounded bg-slate-300" />
                            <div className="h-2 w-1/2 rounded bg-slate-200" />
                          </div>
                          <div className="pt-1 flex items-center justify-center gap-1 text-[11px] font-bold text-slate-800">
                            <Sun size={12} className="text-amber-500" />
                            Light
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Accent Color Swatches (Mutually exclusive with Dark / Light — applies full color theme system-wide) */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-700">Accent Color Theme</p>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {ACCENT_COLORS.find((c) => c.id === dashboardTheme)
                          ? `${ACCENT_COLORS.find((c) => c.id === dashboardTheme).label} active`
                          : `${dashboardTheme === "dark" ? "Dark" : "Light"} mode active`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      {ACCENT_COLORS.map((swatch) => {
                        const selected = dashboardTheme === swatch.id;
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            title={`Apply ${swatch.label} theme across workspace`}
                            aria-label={`Apply ${swatch.label} theme`}
                            aria-pressed={selected}
                            onClick={() => {
                              setLocalPrefs((prev) => ({ ...prev, accentColor: swatch.hex }));
                              handleThemeChange(swatch.id);
                            }}
                            style={{ backgroundColor: swatch.hex }}
                            className={`jh-accent-swatch w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer ${
                              selected
                                ? "ring-2 ring-offset-2 ring-slate-900 scale-110 shadow-sm"
                                : "hover:scale-105 opacity-90 hover:opacity-100"
                            }`}
                          >
                            {selected && <Check size={13} className="text-white" strokeWidth={3} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* CARD 2: JOB SEARCH PREFERENCES (Compact + Direct Link to AI & Sources) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <Search size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div>
                          <h3 className="text-base font-extrabold text-slate-900">
                            Job Search Preferences
                          </h3>
                          <p className="text-xs text-slate-500">
                            Quick defaults synced with your active AI &amp; Sources filters.
                          </p>
                        </div>
                      </div>
                      {renderStatusPill("prefsJobSearch")}
                    </div>

                    <div className="space-y-3">
                      {/* Default Job Type */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                          <Briefcase size={15} className="text-[#5B4CE6]" />
                          Default Job Type
                        </label>
                        <select
                          value={defaultJobType}
                          onChange={(e) => {
                            handleDefaultJobTypeChange(e.target.value);
                            setStatus("prefsJobSearch", "success", "Default job type saved.");
                          }}
                          className="w-full sm:w-48 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                        >
                          {DEFAULT_JOB_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value || "all"} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Compact Active Track & Location Summary */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                          <MapPin size={15} className="text-[#5B4CE6]" />
                          Active Scope
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-bold">
                            {activeBlock === "non_it" ? "Non-IT Track" : "IT / CS Track"}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                            {currentTargetLocation}
                          </span>
                        </div>
                      </div>

                      {/* Compact Skills Summary */}
                      {activeCvTopSkills.length > 0 && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                            <Sparkles size={15} className="text-[#5B4CE6]" />
                            CV Skills
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            {activeCvTopSkills.map((skill) => (
                              <span
                                key={skill}
                                className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Exclude Keywords */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                          <AlertTriangle size={15} className="text-[#5B4CE6]" />
                          Exclude Keywords
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. sales, unpaid (optional)"
                          value={localPrefs.excludeKeywords || ""}
                          onChange={(e) => {
                            setLocalPrefs((prev) => ({ ...prev, excludeKeywords: e.target.value }));
                            setStatus("prefsJobSearch", "success", "Exclusion note saved.");
                          }}
                          className="w-full sm:w-48 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Direct Navigation Link to AI & Sources */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      Manage cities, IT/Non-IT fields, and job sources:
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateTab?.("ai")}
                      className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#5B4CE6] hover:underline cursor-pointer shrink-0"
                    >
                      For more changes, click here
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                {/* CARD 3: DASHBOARD LAYOUT */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <LayoutGrid size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Dashboard Layout
                        </h3>
                        <p className="text-xs text-slate-500">Customize your dashboard view.</p>
                      </div>
                    </div>
                    {renderStatusPill("prefsLayout")}
                  </div>

                  <div className="space-y-3.5">
                    {/* Default View */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-slate-700">Default View</p>
                      <div className="grid grid-cols-3 gap-2">
                        {DEFAULT_VIEW_OPTIONS.map((opt) => {
                          const Icon = opt.icon;
                          const active = (localPrefs.defaultView || "dashboard") === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setLocalPrefs((prev) => ({ ...prev, defaultView: opt.value }));
                                if (user?.id) {
                                  try {
                                    localStorage.setItem(
                                      `jobhunter_default_view_${user.id}`,
                                      opt.value
                                    );
                                  } catch {
                                    // ignore
                                  }
                                }
                                setStatus("prefsLayout", "success", `Default view: ${opt.label}`);
                              }}
                              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                active
                                  ? "bg-[#5B4CE6] text-white border-[#5B4CE6] shadow-xs"
                                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              <Icon size={13} />
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Items per Page */}
                    <div className="flex items-center justify-between gap-3">
                      <label className="text-xs sm:text-sm font-bold text-slate-800">
                        Items per Page
                      </label>
                      <select
                        value={Number(localPrefs.itemsPerPage) || 10}
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          setLocalPrefs((prev) => ({ ...prev, itemsPerPage: n }));
                          setStatus("prefsLayout", "success", `Showing ${n} items per page.`);
                        }}
                        className="w-36 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {ITEMS_PER_PAGE_OPTIONS.map((n) => (
                          <option key={n} value={n}>
                            {n} items
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Show Quick Actions */}
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs sm:text-sm font-bold text-slate-800">
                        Show Quick Actions
                      </span>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.showQuickActions)}
                        ariaLabel="Toggle Show Quick Actions"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, showQuickActions: next }));
                          setStatus(
                            "prefsLayout",
                            "success",
                            `Quick actions ${next ? "visible" : "hidden"}.`
                          );
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* CARD 4: LANGUAGE & REGION (Pakistan-Focused + Accurate Asia/Karachi PKT) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Globe size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Language &amp; Region
                        </h3>
                        <p className="text-xs text-slate-500">
                          Set your language preference and Pakistan Standard Time formatting.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("prefsRegion")}
                  </div>

                  <div className="space-y-3">
                    {/* Language (EXACTLY 4 options) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Globe size={15} className="text-[#5B4CE6]" />
                        Language
                      </label>
                      <select
                        value={localPrefs.language || "English"}
                        onChange={(e) => handleLanguageChange(e.target.value)}
                        className="w-full sm:w-56 rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {LANGUAGE_OPTIONS.map((lang) => (
                          <option key={lang} value={lang}>
                            {lang}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Time Zone (Default Asia/Karachi PKT UTC+05:00) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Clock size={15} className="text-[#5B4CE6]" />
                        Time Zone
                      </label>
                      <select
                        value={localPrefs.timeZone || DEFAULT_TIME_ZONE}
                        onChange={(e) => {
                          const tz = e.target.value;
                          setLocalPrefs((prev) => ({ ...prev, timeZone: tz }));
                          saveGlobalRegionPrefs(tz, localPrefs.dateFormat);
                          setStatus("prefsRegion", "success", `Timezone set to ${tz}.`);
                        }}
                        className="w-full sm:w-56 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {TIME_ZONE_OPTIONS.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Date Format */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                        <Calendar size={15} className="text-[#5B4CE6]" />
                        Date Format
                      </label>
                      <select
                        value={localPrefs.dateFormat || DEFAULT_DATE_FORMAT}
                        onChange={(e) => {
                          const fmt = e.target.value;
                          setLocalPrefs((prev) => ({ ...prev, dateFormat: fmt }));
                          saveGlobalRegionPrefs(localPrefs.timeZone, fmt);
                          setStatus("prefsRegion", "success", `Date format updated.`);
                        }}
                        className="w-full sm:w-56 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6]"
                      >
                        {DATE_FORMAT_OPTIONS.map((fmt) => (
                          <option key={fmt.value} value={fmt.value}>
                            {fmt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Live Timezone Verification Readout */}
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-slate-600">Current Formatted Time</span>
                      <span className="font-mono font-bold text-[#5B4CE6]">
                        {formatDateTimeInZone(new Date(), {
                          timeZone: localPrefs.timeZone,
                          dateFormat: localPrefs.dateFormat,
                        })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* BOTTOM INFO BAR + SAVE PREFERENCES BUTTON */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F5F3FF] border border-indigo-200/75 rounded-2xl px-4 py-3.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Sparkles size={16} className="text-[#5B4CE6] shrink-0" />
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    Your preferences help us provide a more personalized and efficient job search experience.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {renderStatusPill("prefsFooter")}
                  <button
                    type="button"
                    onClick={handleSaveAllPreferences}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs sm:text-sm font-extrabold shadow-xs transition cursor-pointer whitespace-nowrap"
                  >
                    <Save size={15} />
                    Save Preferences
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ======================== TAB: BILLING & PLAN (PKR + LOCKED) ======================== */}
          {activeSubTab === "billing" && (
            <div className="space-y-4">
              {/* TOP FREE-APP NOTICE BANNER */}
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <Info size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-emerald-900">
                    Currently this app is completely free to use; in the future it may move to a subscription model.
                  </p>
                  <p className="text-xs text-emerald-700 mt-0.5">
                    All core job scanning, CV intelligence, ATS checks, Ease Apply, and WhatsApp controls are unlocked on your Free Plan today.
                  </p>
                </div>
              </div>

              {/* CURRENT PLAN BANNER CARD */}
              <div className="rounded-2xl bg-gradient-to-r from-[#EDE9FE] via-[#F5F3FF] to-[#EEF2FF] border border-[#DDD6FE] p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-amber-100 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0 shadow-xs">
                      <Crown size={24} />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        Current Plan
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-extrabold text-slate-900">Free Plan</h2>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Active
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Enjoy all essential JobHunter AI features free of charge.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-1.5 text-xs font-semibold text-slate-700">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-[#5B4CE6] shrink-0" />
                      AI Job Matching &amp; ATS Check
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-[#5B4CE6] shrink-0" />
                      Ease Apply &amp; WhatsApp Controls
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 size={14} className="text-[#5B4CE6] shrink-0" />
                      Standard Support Included
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/80 text-slate-500 border border-slate-200 text-xs font-bold cursor-not-allowed shrink-0"
                  >
                    <Lock size={13} />
                    Upgrades Coming Soon
                  </button>
                </div>
              </div>

              {/* PLANS GRID (PKR — FREE ACTIVE, PRO & BUSINESS LOCKED) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                      <Sparkles size={16} className="text-[#5B4CE6]" />
                      Plans &amp; Pricing (PKR)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Free Plan is currently active for everyone. Paid tiers are locked until launch.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* FREE PLAN — ENABLED / ACTIVE */}
                  <div className="bg-white rounded-2xl border-2 border-[#5B4CE6] shadow-xs p-5 flex flex-col justify-between gap-5">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
                            <Send size={18} />
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-slate-900">Free Plan</h4>
                            <p className="text-[11px] text-slate-500">Currently active for all users</p>
                          </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Active
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-black text-slate-900">PKR 0</span>
                        <span className="text-xs font-semibold text-slate-500">/ month</span>
                      </div>

                      <ul className="space-y-2 text-xs text-slate-700">
                        {[
                          "AI Job Matching & 5 Job Sources",
                          "CV Upload & ATS Readiness Check",
                          "Ease Apply Queue & Eligibility Guards",
                          "Email & WhatsApp AI Controls",
                        ].map((feat) => (
                          <li key={feat} className="flex items-center gap-2">
                            <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="w-full py-2.5 px-4 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs font-extrabold text-center">
                      Current Plan
                    </div>
                  </div>

                  {/* PRO PLAN — PKR 1,500 / MONTH (LOCKED) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-5 opacity-80">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                            <Crown size={18} />
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-slate-900">Pro Plan</h4>
                            <p className="text-[11px] text-slate-500">For active job seekers</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                          <Lock size={10} />
                          Coming Soon
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-black text-slate-900">PKR 1,500</span>
                        <span className="text-xs font-semibold text-slate-500">/ month</span>
                      </div>

                      <ul className="space-y-2 text-xs text-slate-600">
                        {[
                          "Higher Daily Scan Priority",
                          "Extended Auto-Apply Daily Cap",
                          "Detailed Match & Skill Analytics",
                          "Priority Email & WhatsApp Support",
                        ].map((feat) => (
                          <li key={feat} className="flex items-center gap-2">
                            <CheckCircle2 size={14} className="text-slate-400 shrink-0" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <Lock size={13} />
                      Locked — Coming Soon
                    </button>
                  </div>

                  {/* BUSINESS PLAN — PKR 4,500 / MONTH (LOCKED) */}
                  <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 flex flex-col justify-between gap-5 opacity-80">
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                            <Briefcase size={18} />
                          </div>
                          <div>
                            <h4 className="text-base font-extrabold text-slate-900">
                              Business Plan
                            </h4>
                            <p className="text-[11px] text-slate-500">For professionals &amp; teams</p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                          <Lock size={10} />
                          Coming Soon
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-black text-slate-900">PKR 4,500</span>
                        <span className="text-xs font-semibold text-slate-500">/ month</span>
                      </div>

                      <ul className="space-y-2 text-xs text-slate-600">
                        {[
                          "Everything in Pro Plan",
                          "Multi-Profile & Team Management",
                          "Custom Hiring Pipeline Analytics",
                          "Dedicated Account Support",
                        ].map((feat) => (
                          <li key={feat} className="flex items-center gap-2">
                            <CheckCircle2 size={14} className="text-slate-400 shrink-0" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-100 border border-slate-200 text-slate-500 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <Lock size={13} />
                      Locked — Coming Soon
                    </button>
                  </div>
                </div>
              </div>

              {/* BOTTOM ROW: LOCKED BILLING HISTORY & PAYMENT METHODS */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* Billing History (Locked) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock size={17} className="text-[#5B4CE6]" />
                      <div>
                        <h4 className="text-sm font-extrabold text-slate-900">Billing History</h4>
                        <p className="text-[11px] text-slate-500">
                          Your recent payments and invoices.
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase bg-slate-100 text-slate-600 border border-slate-200">
                      <Lock size={10} />
                      Locked
                    </span>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800">No invoices available</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Billing history will unlock automatically if paid subscriptions launch.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-200 text-slate-500 border border-slate-300 text-[11px] font-bold cursor-not-allowed shrink-0"
                    >
                      <Download size={12} />
                      Invoices
                    </button>
                  </div>
                </div>

                {/* Payment Methods (Locked) */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CreditCard size={17} className="text-[#5B4CE6]" />
                      <div>
                        <h4 className="text-sm font-extrabold text-slate-900">Payment Methods</h4>
                        <p className="text-[11px] text-slate-500">
                          Manage your saved payment methods.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-500 border border-slate-200 text-xs font-bold cursor-not-allowed shrink-0"
                    >
                      <Lock size={12} />
                      Add New Card
                    </button>
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-center gap-3">
                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">
                      <Lock size={16} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800">No card required</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Payment methods are disabled while JobHunter AI is completely free to use.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ======================== TAB: AUTO APPLY SETTINGS ======================== */}
          {activeSubTab === "auto-apply" && (
            <AutoApplySettingsTab
              user={user}
              settings={settings}
              cvs={cvs}
              eaState={eaState}
              setEaState={setEaState}
              eaLoading={eaLoading}
              localPrefs={localPrefs}
              setLocalPrefs={setLocalPrefs}
              defaultJobType={defaultJobType}
              onChangeDefaultJobType={onChangeDefaultJobType}
              onPatchSettings={onPatchSettings}
              onNavigateTab={onNavigateTab}
              onRegisterUnsavedGuard={handleRegisterSubTabGuard}
              showToast={showToast}
            />
          )}

          {/* ======================== TAB: NOTIFICATIONS ======================== */}
          {activeSubTab === "notifications" && (
            <NotificationsSettingsTab
              settings={settings}
              waAvailability={waAvailability}
              localPrefs={localPrefs}
              setLocalPrefs={setLocalPrefs}
              onPatchSettings={onPatchSettings}
              onNavigateTab={onNavigateTab}
              onRegisterUnsavedGuard={handleRegisterSubTabGuard}
              showToast={showToast}
            />
          )}

          {/* ======================== TAB: INTEGRATIONS ======================== */}
          {activeSubTab === "integrations" && (
            <IntegrationsSettingsTab
              user={user}
              settings={settings}
              waAvailability={waAvailability}
              onNavigateTab={onNavigateTab}
            />
          )}

          {/* ======================== TAB: HELP & SUPPORT ======================== */}
          {activeSubTab === "help" && (
            <HelpAndSupportTab
              user={user}
              openLiveChatSignal={openLiveChatSignal}
              onOpenLegalModal={(kind) => setLegalModal(kind)}
              showToast={showToast}
            />
          )}

          {/* ======================== TAB: ABOUT JOBHUNT AI ======================== */}
          {activeSubTab === "about" && (
            <AboutJobHuntTab
              stats={stats}
              jobs={jobs}
              onOpenLegalModal={(kind) => setLegalModal(kind)}
            />
          )}

          {/* ======================== TAB 2: PRIVACY & SECURITY (IMAGE 2) ======================== */}
          {activeSubTab === "privacy" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* CARD 1: ACCOUNT PRIVACY */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Lock size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">Account Privacy</h3>
                        <p className="text-xs text-slate-500">
                          Control who can see your information.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("accountPrivacy")}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {/* Profile Visibility */}
                    <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Eye size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Profile Visibility
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {VISIBILITY_OPTIONS.find((v) => v.value === localPrefs.profileVisibility)
                              ?.desc || "Control profile visibility."}
                          </p>
                        </div>
                      </div>
                      <select
                        value={localPrefs.profileVisibility}
                        onChange={(e) => {
                          setLocalPrefs((prev) => ({
                            ...prev,
                            profileVisibility: e.target.value,
                          }));
                          setStatus("accountPrivacy", "success", "Profile visibility saved.");
                        }}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-[#5B4CE6] shrink-0"
                      >
                        {VISIBILITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Activity Visibility */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <BarChart3 size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Activity Visibility
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Allow others to see your activity (applications, etc).
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.activityVisibility)}
                        ariaLabel="Toggle Activity Visibility"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, activityVisibility: next }));
                          setStatus(
                            "accountPrivacy",
                            "success",
                            `Activity visibility ${next ? "ON" : "OFF"}.`
                          );
                        }}
                      />
                    </div>

                    {/* Show Resume */}
                    <div className="pt-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <ShieldCheck size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">Show Resume</p>
                          <p className="text-[11px] text-slate-500">
                            Let employers view your uploaded resume.
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.showResume)}
                        ariaLabel="Toggle Show Resume"
                        onChange={(next) => {
                          setLocalPrefs((prev) => ({ ...prev, showResume: next }));
                          setStatus(
                            "accountPrivacy",
                            "success",
                            `Resume visibility ${next ? "ON" : "OFF"}.`
                          );
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* CARD 2: SECURITY SETTINGS */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Security Settings
                        </h3>
                        <p className="text-xs text-slate-500">Strengthen your account security.</p>
                      </div>
                    </div>
                    {renderStatusPill("security")}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {/* Change Password */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Key size={16} className="text-[#5B4CE6] shrink-0" />
                        <p className="text-xs sm:text-sm font-bold text-slate-900">
                          Change Password
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPwError("");
                          setPwModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        Change
                        <ChevronRight size={13} />
                      </button>
                    </div>

                    {/* Two-Factor Authentication */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Shield size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Two-Factor Authentication
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {isAdminUser
                              ? "Mandatory email OTP protection for Admin accounts."
                              : "Add an extra layer of email OTP security on login."}
                          </p>
                        </div>
                      </div>
                      {isAdminUser ? (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                          Always On
                        </span>
                      ) : (
                        <ToggleSwitch
                          checked={Boolean(user?.two_fa_enabled)}
                          loading={toggling2FA}
                          ariaLabel="Toggle Two-Factor Authentication"
                          onChange={handleToggle2FAClick}
                        />
                      )}
                    </div>

                    {/* Login Activity */}
                    <div className="pt-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Clock size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Login Activity
                          </p>
                          <p className="text-[11px] text-slate-500">
                            View recent session and scan audit logs.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActivityModalOpen(true)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        View Logs
                        <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* CARD 3: DATA & PRIVACY */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Database size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Data &amp; Privacy
                        </h3>
                        <p className="text-xs text-slate-500">
                          Manage your data and privacy preferences.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("dataPrivacy")}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {/* Data Export */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">Data Export</p>
                          <p className="text-[11px] text-slate-500">
                            Download your data (jobs, profile, activity).
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={exportingData}
                        onClick={handleExportData}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <span>{exportingData ? "Exporting..." : "Export Data"}</span>
                        <Download size={13} className="text-[#5B4CE6]" />
                      </button>
                    </div>

                    {/* Delete Account */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Trash2 size={16} className="text-rose-500 mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Delete Account
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Permanently delete your account and data.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteStep(1);
                          setDeleteConfirmText("");
                          setDeletePassword("");
                          setDeleteError("");
                          setDeleteModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-50/70 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        <span>Delete Account</span>
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {/* Clear Search History */}
                    <div className="pt-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <RefreshCw size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Clear Search History
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Remove your scan &amp; search activity history.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setClearConfirmOpen(true)}
                        className="px-3.5 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        Clear History
                      </button>
                    </div>
                  </div>
                </div>

                {/* CARD 4: COMMUNICATION PREFERENCES */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <Bell size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Communication Preferences
                        </h3>
                        <p className="text-xs text-slate-500">
                          Choose how you want to be notified.
                        </p>
                      </div>
                    </div>
                    {renderStatusPill("comm")}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {/* Email Notifications */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Mail size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            Email Notifications
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Job alerts, application updates, etc.
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={Boolean(settings?.email_enabled)}
                        loading={commSavingKey === "email"}
                        ariaLabel="Toggle Email Notifications"
                        onChange={(next) => handleCommToggle("email", next)}
                      />
                    </div>

                    {/* WhatsApp / Telegram Notifications */}
                    <div className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Send size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            WhatsApp / Telegram Alerts
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {Boolean((settings?.whatsapp_number || "").trim()) &&
                            waAvailability.available
                              ? "Synced with your connected WhatsApp number."
                              : "Get instant job updates on Telegram."}
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={waOrTelegramEnabled}
                        loading={commSavingKey === "telegram_whatsapp"}
                        ariaLabel="Toggle WhatsApp or Telegram Alerts"
                        onChange={(next) => handleCommToggle("telegram_whatsapp", next)}
                      />
                    </div>

                    {/* In-App Notifications */}
                    <div className="pt-3 flex items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Bell size={16} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900">
                            In-App Notifications
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Show alerts and status updates inside the app.
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={Boolean(localPrefs.inAppNotifications)}
                        ariaLabel="Toggle In-App Notifications"
                        onChange={(next) => handleCommToggle("in_app", next)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* BOTTOM FULL-WIDTH: PRIVACY POLICY & TERMS CARD */}
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Scale size={19} className="text-[#5B4CE6] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-base font-extrabold text-slate-900">
                          Privacy Policy &amp; Terms
                        </h3>
                        <p className="text-xs text-slate-500">
                          Learn about how we handle your data and terms of service.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setLegalModal("privacy")}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs sm:text-sm font-bold transition cursor-pointer"
                      >
                        <FileText size={14} className="text-[#5B4CE6]" />
                        View Privacy Policy
                        <ChevronRight size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLegalModal("terms")}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-indigo-50 text-slate-800 hover:text-[#5B4CE6] border border-slate-200 hover:border-[#DDD6FE] text-xs sm:text-sm font-bold transition cursor-pointer"
                      >
                        <FileText size={14} className="text-[#5B4CE6]" />
                        View Terms of Service
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="lg:col-span-5">
                    <div className="rounded-2xl bg-[#F5F3FF] border border-indigo-200/75 p-4 flex items-center gap-3.5 relative overflow-hidden">
                      <div className="w-10 h-10 rounded-xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-xs">
                        <ShieldCheck size={20} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                          Your privacy is our priority
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                          We never share your personal data or uploaded CVs without your consent.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ======================== MODAL: UNSAVED SUB-TAB CHANGES ======================== */}
      {pendingSubTab && (
        <div className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Unsaved Changes in {subTabGuardRef.current?.sectionLabel || "Settings"}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                  You have unsaved changes. Save your new changes before leaving, or discard them to keep your previous settings.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={savingBeforeSubTab}
                onClick={() => setPendingSubTab(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBeforeSubTab}
                onClick={() => {
                  const target = pendingSubTab;
                  subTabGuardRef.current?.discard?.();
                  setPendingSubTab(null);
                  setActiveSubTab(target);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold cursor-pointer"
              >
                Discard Changes
              </button>
              <button
                type="button"
                disabled={savingBeforeSubTab}
                onClick={async () => {
                  const target = pendingSubTab;
                  setSavingBeforeSubTab(true);
                  const ok = await subTabGuardRef.current?.save?.();
                  setSavingBeforeSubTab(false);
                  if (ok) {
                    setPendingSubTab(null);
                    setActiveSubTab(target);
                  } else {
                    setPendingSubTab(null);
                  }
                }}
                className="save-gradient-btn px-4 py-2 rounded-xl text-white text-xs font-extrabold border border-white/25 cursor-pointer disabled:opacity-60"
              >
                {savingBeforeSubTab ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL: EDIT PROFILE ======================== */}
      {editProfileOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Edit3 size={16} className="text-[#5B4CE6]" />
                Edit Profile
              </h3>
              <button
                type="button"
                onClick={() => setEditProfileOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="p-5 space-y-4">
              {profileError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{profileError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#5B4CE6]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Email Address (Read-only)
                </label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ""}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-500 bg-slate-50"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">
                  Profile Photo URL or Upload
                </label>
                <input
                  type="text"
                  placeholder="https://example.com/photo.jpg"
                  value={avatarUrlInput}
                  onChange={(e) => setAvatarUrlInput?.(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-[#5B4CE6]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <Upload size={13} />
                    Upload Photo
                  </button>
                  {profileAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveAvatar?.();
                        setStatus("profile", "success", "Profile photo removed.");
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================== MODAL: CHANGE PASSWORD ======================== */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Key size={16} className="text-[#5B4CE6]" />
                Change Password
              </h3>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSubmitPasswordChange} className="p-5 space-y-3.5">
              {pwError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{pwError}</span>
                </div>
              )}

              {[
                { key: "current", label: "Current Password" },
                { key: "next", label: "New Password" },
                { key: "confirm", label: "Confirm New Password" },
              ].map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {field.label}
                  </label>
                  <div className="relative">
                    <input
                      type={pwShow[field.key] ? "text" : "password"}
                      required
                      value={pwForm[field.key]}
                      onChange={(e) =>
                        setPwForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full rounded-xl border border-slate-200 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#5B4CE6]"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPwShow((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {pwShow[field.key] ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              ))}

              <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-3">
                {[
                  { ok: pwRules.minLen, label: "8+ characters" },
                  { ok: pwRules.hasUpper, label: "1 uppercase" },
                  { ok: pwRules.hasNum, label: "1 number" },
                  { ok: pwRules.hasSpec, label: "1 special char" },
                ].map((r) => (
                  <span
                    key={r.label}
                    className={`inline-flex items-center gap-1 font-semibold ${
                      r.ok ? "text-emerald-700" : "text-slate-500"
                    }`}
                  >
                    <Check size={12} />
                    {r.label}
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                >
                  {pwSaving ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================== MODAL: LOGIN ACTIVITY LOGS ======================== */}
      {activityModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Clock size={16} className="text-[#5B4CE6]" />
                Login &amp; Session Activity
              </h3>
              <button
                type="button"
                onClick={() => setActivityModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <p className="font-bold text-emerald-800">Current Session</p>
                  <p className="text-emerald-700 mt-0.5">Active • Live Sync Enabled</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-slate-800">Last Active</p>
                  <p className="text-slate-600 mt-0.5">
                    {formatDateTime(user?.last_active_at, {
                      timeZone: localPrefs.timeZone,
                      dateFormat: localPrefs.dateFormat,
                    })}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-slate-800">Last Job Scan</p>
                  <p className="text-slate-600 mt-0.5">
                    {formatDateTime(user?.last_scan_at, {
                      timeZone: localPrefs.timeZone,
                      dateFormat: localPrefs.dateFormat,
                    })}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="font-bold text-slate-800">Account Created</p>
                  <p className="text-slate-600 mt-0.5">
                    {formatDateTime(user?.created_at, {
                      timeZone: localPrefs.timeZone,
                      dateFormat: localPrefs.dateFormat,
                    })}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Recent Audit Trail ({logs.length})
                </p>
                {logs.length === 0 ? (
                  <p className="text-xs text-slate-500 p-4 text-center bg-slate-50 rounded-xl border border-slate-200">
                    No recent activity logs recorded yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {logs.slice(0, 12).map((lg) => (
                      <div key={lg.id} className="p-3 text-xs flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 break-words">
                            {lg.message || "Scan event"}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatDateTime(lg.created_at, {
                              timeZone: localPrefs.timeZone,
                              dateFormat: localPrefs.dateFormat,
                            })}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600 shrink-0">
                          {lg.level || "info"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL: CLEAR SEARCH HISTORY ======================== */}
      {clearConfirmOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Clear Search History?</h3>
                <p className="text-xs text-slate-600 mt-1">
                  This clears your saved scan &amp; search history logs. Your uploaded CVs, tracked jobs, and account settings will remain intact.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clearingHistory}
                onClick={handleConfirmClearHistory}
                className="px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
              >
                {clearingHistory ? "Clearing..." : "Confirm Clear"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL: DELETE ACCOUNT (2-STEP GUARD) ======================== */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-rose-100 bg-rose-50/70 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-rose-900 flex items-center gap-2">
                <Trash2 size={16} className="text-rose-600" />
                Delete Account Permanently
              </h3>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {isAdminUser ? (
              <div className="p-5 space-y-4">
                <p className="text-xs sm:text-sm text-slate-700">
                  System Administrator accounts are protected and cannot be self-deleted from this screen.
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : deleteStep === 1 ? (
              <div className="p-5 space-y-4">
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  Deleting your account permanently removes your profile, uploaded CVs, tracked jobs, Ease Apply history, inbox messages, and preferences. <strong>This action cannot be undone.</strong>
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteStep(2)}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Continue to Confirmation
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmDeleteAccount} className="p-5 space-y-3.5">
                {deleteError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                    <AlertTriangle size={14} className="shrink-0" />
                    <span>{deleteError}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Type <code>DELETE</code> to confirm
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="DELETE"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Enter your current password
                  </label>
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deletingAccount}
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {deletingAccount ? "Deleting..." : "Permanently Delete"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ======================== MODAL: PRIVACY POLICY / TERMS ======================== */}
      {legalModal && (
        <div className="fixed inset-0 z-[70] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[80vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Scale size={16} className="text-[#5B4CE6]" />
                {legalModal === "privacy" ? "Privacy Policy" : "Terms of Service"}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
              {legalModal === "privacy" ? (
                <>
                  <p>
                    <strong className="text-slate-900">1. Data Scoped to Your Account:</strong> Your uploaded CVs, tracked jobs, Ease Apply logs, inbox messages, and alert preferences are strictly isolated to your authenticated user ID.
                  </p>
                  <p>
                    <strong className="text-slate-900">2. Zero Unauthorized Sharing:</strong> JobHunter AI never sells or shares your personal contact details, API keys, or resume content with third parties without your explicit action.
                  </p>
                  <p>
                    <strong className="text-slate-900">3. Control &amp; Portability:</strong> You may export your account data in JSON format or permanently delete your account at any time from Privacy &amp; Security.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong className="text-slate-900">1. Responsible Automation:</strong> Ease Apply respects portal restrictions (blocked portals such as Indeed/LinkedIn require manual submission) and enforces retry caps and user-email consent before sending applications.
                  </p>
                  <p>
                    <strong className="text-slate-900">2. Account Security:</strong> Keep your credentials and optional LLM/source API keys confidential. Enabling Two-Factor Authentication (2FA) is strongly recommended.
                  </p>
                  <p>
                    <strong className="text-slate-900">3. Accuracy of Applications:</strong> You are responsible for reviewing your active CV and match thresholds prior to enabling automated applications.
                  </p>
                </>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModal(null)}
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
