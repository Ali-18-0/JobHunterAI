import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Eye,
  FileText,
  Inbox,
  Mail,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import CompanyLogoAvatar from "./CompanyLogoAvatar";
import {
  deleteInboxMessage,
  fetchInbox,
  markInboxRead,
  markInboxUnread,
  syncInboxEvents,
} from "../api";
import { formatDateTimeInZone, formatRelativeTimeInZone } from "../utils/dateTimeFormat";

function formatRelativeTime(isoValue) {
  return formatRelativeTimeInZone(isoValue);
}

function formatFullTimestamp(isoValue) {
  return formatDateTimeInZone(isoValue);
}

function getStatusPillStyle(statusBadge) {
  const s = String(statusBadge || "").toLowerCase();
  if (s.includes("received") || s.includes("sent") || s.includes("applied")) {
    return {
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dot: "bg-emerald-500",
      useCheck: true,
    };
  }
  if (s.includes("interview")) {
    return {
      pill: "bg-violet-50 text-violet-700 border-violet-200",
      dot: "bg-violet-500",
      useCheck: false,
    };
  }
  if (s.includes("alert")) {
    return {
      pill: "bg-amber-50 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
      useCheck: false,
    };
  }
  return {
    pill: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-500",
    useCheck: false,
  };
}

function isSystemSender(msg) {
  const name = String(msg?.sender_name || "").toLowerCase();
  const company = String(msg?.company || "").toLowerCase();
  return (
    msg?.source === "system" &&
    (!company || company === "jobhunter ai" || name.includes("system") || name.includes("jobhunter"))
  );
}

function MessageAvatar({ msg, size = "sm", jobsById }) {
  if (isSystemSender(msg)) {
    const dim = size === "md" ? "w-11 h-11 rounded-2xl" : "w-10 h-10 rounded-xl";
    const iconSize = size === "md" ? 20 : 18;
    return (
      <div
        className={`${dim} bg-indigo-50 border border-indigo-200/80 text-[#5B4CE6] flex items-center justify-center shrink-0`}
      >
        <Bell size={iconSize} />
      </div>
    );
  }
  const linkedJob = msg?.job_id ? jobsById.get(msg.job_id) : null;
  const companyLabel = msg?.company || msg?.sender_name || "Company";
  return (
    <CompanyLogoAvatar
      job={{
        id: msg?.job_id || msg?.id,
        company: companyLabel,
        company_logo: linkedJob?.company_logo || linkedJob?.logo_url || linkedJob?.employer_logo,
        url: linkedJob?.url || linkedJob?.apply_url,
        apply_url: linkedJob?.apply_url || linkedJob?.url,
        contact_email: msg?.sender_email || linkedJob?.contact_email,
      }}
      size={size}
    />
  );
}

export default function InboxWorkspace({
  jobs = [],
  onNavigateTab,
  onOpenJobModal,
  onUnreadCountChange,
  showToast,
}) {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ all: 0, message: 0, alert: 0, update: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [actingId, setActingId] = useState(null);

  const [categoryTab, setCategoryTab] = useState("all"); // all | message | alert | update
  const [dropdownFilter, setDropdownFilter] = useState("all"); // all | unread | message | alert | update
  const [searchText, setSearchText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [selectedId, setSelectedId] = useState(null);
  const [mobileReaderOpen, setMobileReaderOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [reminders, setReminders] = useState(() => {
    try {
      const raw = localStorage.getItem("jobhunter_inbox_reminders");
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const moreMenuRef = useRef(null);
  const showToastRef = useRef(showToast);
  const onUnreadCountChangeRef = useRef(onUnreadCountChange);
  const abortControllerRef = useRef(null);
  const requestIdRef = useRef(0);
  const hasLoadedOnceRef = useRef(false);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  useEffect(() => {
    onUnreadCountChangeRef.current = onUnreadCountChange;
  }, [onUnreadCountChange]);

  const jobsById = useMemo(() => {
    const map = new Map();
    for (const j of jobs || []) {
      if (j?.id != null) map.set(j.id, j);
    }
    return map;
  }, [jobs]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchText.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutsideClick);
    return () => document.removeEventListener("mousedown", onOutsideClick);
  }, []);

  const loadInbox = useCallback(
    async ({ silent = false } = {}) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqId = ++requestIdRef.current;

      setLoadError("");
      if (!hasLoadedOnceRef.current && !silent) {
        setIsInitialLoad(true);
      } else if (!silent) {
        setIsRefreshing(true);
      }

      try {
        const effectiveCategory =
          dropdownFilter === "message" || dropdownFilter === "alert" || dropdownFilter === "update"
            ? dropdownFilter
            : categoryTab !== "all"
            ? categoryTab
            : undefined;
        const unreadOnly = dropdownFilter === "unread" ? true : undefined;

        const data = await fetchInbox(
          {
            category: effectiveCategory,
            q: debouncedQuery || undefined,
            unread_only: unreadOnly,
            limit: 100,
            offset: 0,
          },
          { signal: controller.signal }
        );

        if (reqId !== requestIdRef.current || controller.signal.aborted) {
          return;
        }

        const list = Array.isArray(data?.items) ? data.items : [];
        const fallbackMessage = list.filter((m) => m.category === "message").length;
        const fallbackAlert = list.filter((m) => m.category === "alert").length;
        const fallbackUpdate = list.filter((m) => m.category === "update").length;
        const fallbackUnread = list.filter((m) => !m.is_read).length;

        setItems(list);
        setCounts({
          all: Number(data?.counts?.all ?? list.length),
          message: Number(data?.counts?.message ?? fallbackMessage),
          alert: Number(data?.counts?.alert ?? fallbackAlert),
          update: Number(data?.counts?.update ?? fallbackUpdate),
        });
        const nextUnread = Number(data?.unread_count ?? fallbackUnread);
        setUnreadCount(nextUnread);
        onUnreadCountChangeRef.current?.(nextUnread);
        hasLoadedOnceRef.current = true;

        setSelectedId((prev) => {
          if (prev && list.some((m) => m.id === prev)) return prev;
          return list.length > 0 ? list[0].id : null;
        });
      } catch (err) {
        const isCanceled =
          controller.signal.aborted ||
          err?.code === "ERR_CANCELED" ||
          err?.name === "CanceledError" ||
          err?.name === "AbortError";
        if (isCanceled || reqId !== requestIdRef.current) {
          return;
        }
        const errMsg =
          err?.response?.data?.detail ||
          err?.message ||
          "Failed to load Inbox messages. Please try again.";
        setLoadError(errMsg);
        if (!silent) {
          showToastRef.current?.("error", errMsg);
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setIsInitialLoad(false);
          setIsRefreshing(false);
        }
      }
    },
    [categoryTab, dropdownFilter, debouncedQuery]
  );

  useEffect(() => {
    loadInbox();
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [loadInbox]);

  const selectedMessage = useMemo(
    () => items.find((m) => m.id === selectedId) || items[0] || null,
    [items, selectedId]
  );

  const handleSelectTopPill = (pill) => {
    setCategoryTab(pill);
    if (dropdownFilter !== "unread") {
      setDropdownFilter(pill);
    }
  };

  const handleDropdownChange = (val) => {
    setDropdownFilter(val);
    if (val === "all" || val === "message" || val === "alert" || val === "update") {
      setCategoryTab(val);
    }
  };

  const handleSyncEvents = async () => {
    setSyncing(true);
    setMoreMenuOpen(false);
    try {
      const res = await syncInboxEvents();
      await loadInbox({ silent: true });
      const created = Number(res?.created || 0);
      showToast?.(
        "success",
        created > 0
          ? `Inbox synced — ${created} new update${created === 1 ? "" : "s"} added.`
          : "Inbox is already up to date."
      );
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Failed to sync inbox events.");
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleRead = async (msg, forceRead = null) => {
    if (!msg) return;
    const targetRead = forceRead !== null ? forceRead : !msg.is_read;
    setActingId(msg.id);
    setMoreMenuOpen(false);
    try {
      const updated = targetRead ? await markInboxRead(msg.id) : await markInboxUnread(msg.id);
      setItems((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, is_read: Boolean(updated?.is_read) } : m))
      );
      const delta = targetRead && !msg.is_read ? -1 : !targetRead && msg.is_read ? 1 : 0;
      const nextUnread = Math.max(0, unreadCount + delta);
      setUnreadCount(nextUnread);
      onUnreadCountChange?.(nextUnread);
      if (dropdownFilter === "unread" && targetRead) {
        await loadInbox({ silent: true });
      }
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Could not update message status.");
    } finally {
      setActingId(null);
    }
  };

  const handleSelectRow = async (msg) => {
    setSelectedId(msg.id);
    setMobileReaderOpen(true);
    setMoreMenuOpen(false);
  };

  const handleDelete = async (msg) => {
    if (!msg) return;
    setActingId(msg.id);
    setMoreMenuOpen(false);
    try {
      await deleteInboxMessage(msg.id);
      const remaining = items.filter((m) => m.id !== msg.id);
      setItems(remaining);
      if (!msg.is_read) {
        const nextUnread = Math.max(0, unreadCount - 1);
        setUnreadCount(nextUnread);
        onUnreadCountChange?.(nextUnread);
      }
      setCounts((prev) => ({
        ...prev,
        all: Math.max(0, (prev.all || 0) - 1),
        [msg.category]: Math.max(0, (prev[msg.category] || 0) - 1),
      }));
      if (selectedId === msg.id) {
        setSelectedId(remaining[0]?.id ?? null);
        if (remaining.length === 0) setMobileReaderOpen(false);
      }
      showToast?.("success", "Message removed from your inbox.");
    } catch (err) {
      showToast?.("error", err?.response?.data?.detail || "Failed to delete message.");
    } finally {
      setActingId(null);
    }
  };

  const handleCopyMessage = async (msg) => {
    if (!msg) return;
    setMoreMenuOpen(false);
    const text = `${msg.subject}\nFrom: ${msg.sender_name}${msg.sender_email ? ` (${msg.sender_email})` : ""}\n\n${msg.body_text}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast?.("success", "Message copied to clipboard.");
    } catch {
      showToast?.("error", "Unable to copy message.");
    }
  };

  const handleQuickAction = (action, msg) => {
    if (!msg) return;
    if (action === "view_job") {
      const linked = msg.job_id ? jobsById.get(msg.job_id) : null;
      if (linked && onOpenJobModal) {
        onOpenJobModal(linked);
      } else {
        onNavigateTab?.("jobs");
      }
      return;
    }
    if (action === "track_status") {
      onNavigateTab?.("ease-apply");
      return;
    }
    if (action === "similar_jobs") {
      onNavigateTab?.("jobs");
      return;
    }
    if (action === "set_reminder") {
      const next = { ...reminders };
      if (next[msg.id]) {
        delete next[msg.id];
        showToast?.("success", "Follow-up reminder cleared.");
      } else {
        const remindAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleString(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        });
        next[msg.id] = remindAt;
        showToast?.("success", `Follow-up reminder set for ${remindAt}.`);
      }
      setReminders(next);
      try {
        localStorage.setItem("jobhunter_inbox_reminders", JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
    }
  };

  const filterPills = [
    { id: "all", label: "All", count: counts.all },
    { id: "message", label: "Messages", count: counts.message },
    { id: "alert", label: "Alerts", count: counts.alert },
    { id: "update", label: "Updates", count: counts.update },
  ];

  const selectedStatusStyle = getStatusPillStyle(selectedMessage?.status_badge);
  const hasReminder = Boolean(selectedMessage && reminders[selectedMessage.id]);

  return (
    <div className="bg-white/90 backdrop-blur-md rounded-3xl border border-white/95 shadow-[0_4px_24px_rgba(15,23,42,0.06)] p-4 sm:p-5 lg:p-6 space-y-5">
      {/* TOP HEADER & CATEGORY FILTER PILLS */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0 shadow-sm">
            <MessageSquare size={21} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Inbox
              </h1>
              {unreadCount > 0 && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-[#5B4CE6] text-white">
                  {unreadCount} unread
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              View messages, application responses and job updates all in one place.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center bg-white border border-slate-200/90 rounded-2xl sm:rounded-full p-1 shadow-xs gap-1">
            {filterPills.map((pill) => {
              const active = categoryTab === pill.id && dropdownFilter !== "unread";
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => handleSelectTopPill(pill.id)}
                  className={`px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-[#5B4CE6] text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  {pill.label} ({pill.count})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleSyncEvents}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-white hover:bg-indigo-50 text-slate-700 hover:text-[#5B4CE6] border border-slate-200/90 shadow-xs transition cursor-pointer disabled:opacity-60"
            title="Sync Ease Apply, high-match alerts, and scan updates"
          >
            <RefreshCw size={14} className={syncing ? "animate-spin text-[#5B4CE6]" : ""} />
            <span>{syncing ? "Syncing..." : "Sync"}</span>
          </button>
        </div>
      </div>

      {/* SPLIT-VIEW MESSAGE LIST (LEFT) + READER (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* LEFT COLUMN: MESSAGE LIST */}
        <div
          className={`lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col ${
            mobileReaderOpen ? "hidden lg:flex" : "flex"
          }`}
        >
          {/* Search + Dropdown */}
          <div className="p-3.5 border-b border-slate-100 flex items-center gap-2.5 bg-slate-50/40">
            <div className="relative flex-1 min-w-0">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search in inbox..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#5B4CE6] focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div className="relative shrink-0">
              <select
                value={dropdownFilter}
                onChange={(e) => handleDropdownChange(e.target.value)}
                aria-label="Filter inbox messages"
                className="appearance-none bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-2 text-xs sm:text-sm font-semibold text-slate-700 focus:outline-none focus:border-[#5B4CE6] cursor-pointer"
              >
                <option value="all">All</option>
                <option value="unread">Unread</option>
                <option value="message">Messages</option>
                <option value="alert">Alerts</option>
                <option value="update">Updates</option>
              </select>
              <ChevronDown
                size={14}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>
          </div>

          {/* Inline Refreshing / Error Indicator (never wipes loaded list) */}
          {isRefreshing && items.length > 0 && (
            <div className="px-3.5 py-1.5 bg-indigo-50/70 border-b border-indigo-100 flex items-center gap-2 text-[11px] font-semibold text-[#5B4CE6]">
              <RefreshCw size={12} className="animate-spin shrink-0" />
              <span>Updating inbox...</span>
            </div>
          )}

          {loadError && items.length > 0 && (
            <div className="px-3.5 py-2 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2 text-xs text-rose-700">
              <span className="flex items-center gap-1.5 truncate font-semibold">
                <AlertTriangle size={13} className="shrink-0" />
                <span className="truncate">{loadError}</span>
              </span>
              <button
                type="button"
                onClick={() => loadInbox()}
                className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* Message Rows */}
          {isInitialLoad && items.length === 0 ? (
            <div className="p-10 text-center space-y-2.5">
              <RefreshCw size={22} className="animate-spin text-[#5B4CE6] mx-auto" />
              <p className="text-xs font-semibold text-slate-500">Loading inbox messages...</p>
            </div>
          ) : loadError && items.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
                <AlertTriangle size={22} />
              </div>
              <div>
                <p className="text-sm font-extrabold text-slate-800">Could not load inbox</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={() => loadInbox()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4A3CD1] text-white text-xs font-bold transition cursor-pointer"
              >
                <RefreshCw size={13} />
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center mx-auto">
                <Inbox size={22} />
              </div>
              <div>
                <p className="text-sm font-extrabold text-slate-800">No messages found</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
                  Application responses, high-match job alerts, and scan updates will appear here automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSyncEvents}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4A3CD1] text-white text-xs font-bold transition cursor-pointer"
              >
                <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
                Sync Activity Now
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {items.map((msg) => {
                const isSelected = selectedMessage?.id === msg.id;
                const previewText = String(msg.body_text || "")
                  .replace(/\s+/g, " ")
                  .trim();
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => handleSelectRow(msg)}
                    className={`w-full text-left px-3.5 py-3.5 flex items-start gap-3 transition cursor-pointer border-l-[3px] ${
                      isSelected
                        ? "bg-[#F5F3FF] border-l-[#5B4CE6]"
                        : "bg-white hover:bg-slate-50/90 border-l-transparent"
                    }`}
                  >
                    <MessageAvatar msg={msg} size="sm" jobsById={jobsById} />

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`text-sm truncate ${
                              !msg.is_read
                                ? "font-extrabold text-slate-900"
                                : "font-bold text-slate-800"
                            }`}
                          >
                            {msg.sender_name}
                          </span>
                          <BadgeCheck size={14} className="text-[#3B82F6] shrink-0" />
                        </div>
                        <span className="text-[11px] font-medium text-slate-400 shrink-0 whitespace-nowrap">
                          {formatRelativeTime(msg.created_at)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            !msg.is_read
                              ? "font-bold text-slate-800"
                              : "font-semibold text-slate-700"
                          }`}
                        >
                          {msg.subject}
                        </p>
                        {!msg.is_read ? (
                          <span
                            className="w-5 h-5 rounded-full bg-[#5B4CE6] text-white text-[10px] font-extrabold inline-flex items-center justify-center shrink-0"
                            title="Unread"
                          >
                            1
                          </span>
                        ) : (
                          <span
                            className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-600 inline-flex items-center justify-center shrink-0"
                            title="Read"
                          >
                            <Check size={11} strokeWidth={3} />
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-500 truncate pr-6">{previewText}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: MESSAGE READER */}
        <div
          className={`lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 lg:p-6 min-h-[520px] flex flex-col ${
            mobileReaderOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          {!selectedMessage ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-[#5B4CE6] flex items-center justify-center">
                <Mail size={26} />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">Select a message to read</h3>
              <p className="text-xs sm:text-sm text-slate-500 max-w-sm">
                Choose any application response, job match alert, or system update from the list on the left.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4 flex-1">
              {/* Mobile Back Bar */}
              <div className="flex lg:hidden items-center justify-between pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setMobileReaderOpen(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#5B4CE6] hover:text-[#4A3CD1] cursor-pointer"
                >
                  <ArrowLeft size={15} />
                  Back to Inbox
                </button>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {selectedMessage.category}
                </span>
              </div>

              {/* Sender Header + Action Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <MessageAvatar msg={selectedMessage} size="md" jobsById={jobsById} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h2 className="text-base font-extrabold text-slate-900 truncate">
                        {selectedMessage.sender_name}
                      </h2>
                      <BadgeCheck size={16} className="text-[#3B82F6] shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {selectedMessage.sender_email || `via ${selectedMessage.source}`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={actingId === selectedMessage.id}
                    onClick={() => handleToggleRead(selectedMessage)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                      selectedMessage.is_read
                        ? "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                        : "bg-white hover:bg-indigo-50 text-slate-700 hover:text-[#5B4CE6] border-slate-200"
                    }`}
                  >
                    <Check size={14} className="text-[#5B4CE6]" />
                    <span>{selectedMessage.is_read ? "Mark Unread" : "Mark as Read"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={actingId === selectedMessage.id}
                    onClick={() => handleDelete(selectedMessage)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={14} className="text-indigo-500" />
                    <span>Delete</span>
                  </button>

                  <div className="relative" ref={moreMenuRef}>
                    <button
                      type="button"
                      onClick={() => setMoreMenuOpen((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition cursor-pointer"
                    >
                      <span>More</span>
                      <ChevronDown size={13} />
                    </button>
                    {moreMenuOpen && (
                      <div className="absolute right-0 mt-1.5 w-44 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-20">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(selectedMessage)}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <Copy size={13} className="text-slate-400" />
                          Copy Message
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleRead(selectedMessage)}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <MoreHorizontal size={13} className="text-slate-400" />
                          {selectedMessage.is_read ? "Mark as Unread" : "Mark as Read"}
                        </button>
                        <button
                          type="button"
                          onClick={handleSyncEvents}
                          className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                        >
                          <RefreshCw size={13} className="text-slate-400" />
                          Sync Latest Events
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Subject + Status Badge + Timestamp */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
                    {selectedMessage.subject}
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border shrink-0 ${selectedStatusStyle.pill}`}
                  >
                    {selectedStatusStyle.useCheck ? (
                      <CheckCircle2 size={13} />
                    ) : (
                      <span className={`w-2 h-2 rounded-full ${selectedStatusStyle.dot}`} />
                    )}
                    {selectedMessage.status_badge || "Received"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Clock size={13} className="text-slate-400" />
                  <span>{formatRelativeTime(selectedMessage.created_at)}</span>
                  {selectedMessage.created_at && (
                    <>
                      <span>•</span>
                      <span>{formatFullTimestamp(selectedMessage.created_at)}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Message Body */}
              <div className="bg-[#F8F8FE] border border-indigo-100/85 rounded-2xl p-4 sm:p-5 text-sm leading-relaxed text-slate-700 whitespace-pre-line break-words">
                {selectedMessage.body_text}
              </div>

              {/* Application Details Card */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <FileText size={16} className="text-[#5B4CE6]" />
                  <span>Application Details</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-400">Job Title</p>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 break-words">
                      {selectedMessage.role_title || selectedMessage.subject}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-400">Applied On</p>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5">
                      {selectedMessage.applied_on ||
                        formatFullTimestamp(selectedMessage.created_at) ||
                        "Recent"}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-slate-400">Status</p>
                    <div className="mt-1">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${selectedStatusStyle.pill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${selectedStatusStyle.dot}`} />
                        {selectedMessage.status_badge || "Received"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Actions Card */}
              <div className="bg-[#F5F3FF]/90 border border-indigo-200/75 rounded-2xl p-4 space-y-3 mt-auto">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <Sparkles size={16} className="text-[#5B4CE6]" />
                    <span>Quick Actions</span>
                  </div>
                  {hasReminder && (
                    <span className="text-[11px] font-bold text-[#5B4CE6] bg-white px-2.5 py-0.5 rounded-full border border-indigo-200">
                      Reminder: {reminders[selectedMessage.id]}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleQuickAction("view_job", selectedMessage)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-xs font-bold text-slate-800 border border-indigo-100 shadow-2xs transition cursor-pointer"
                  >
                    <Briefcase size={14} className="text-[#5B4CE6] shrink-0" />
                    <span className="truncate">View Job</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAction("track_status", selectedMessage)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-xs font-bold text-slate-800 border border-indigo-100 shadow-2xs transition cursor-pointer"
                  >
                    <Eye size={14} className="text-[#5B4CE6] shrink-0" />
                    <span className="truncate">Track Status</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAction("similar_jobs", selectedMessage)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white hover:bg-indigo-50 text-xs font-bold text-slate-800 border border-indigo-100 shadow-2xs transition cursor-pointer"
                  >
                    <Target size={14} className="text-[#5B4CE6] shrink-0" />
                    <span className="truncate">Similar Jobs</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickAction("set_reminder", selectedMessage)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border shadow-2xs transition cursor-pointer ${
                      hasReminder
                        ? "bg-[#5B4CE6] text-white border-[#5B4CE6]"
                        : "bg-white hover:bg-indigo-50 text-slate-800 border-indigo-100"
                    }`}
                  >
                    <Calendar
                      size={14}
                      className={hasReminder ? "text-white shrink-0" : "text-[#5B4CE6] shrink-0"}
                    />
                    <span className="truncate">
                      {hasReminder ? "Reminder Set" : "Set Reminder"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
