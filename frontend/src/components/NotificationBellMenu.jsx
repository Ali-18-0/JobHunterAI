import React, { useEffect, useRef, useState } from "react";
import { Bell, Briefcase, CheckCheck, MessageCircle, Sparkles } from "lucide-react";
import {
  fetchInAppNotifications,
  markAllNotificationsRead,
  markInAppNotificationRead,
  markInboxRead,
} from "../api";
import { formatRelativeTimeInZone } from "../utils/dateTimeFormat";

export default function NotificationBellMenu({
  user,
  isAdminUser = false,
  unreadBadgeOverride = 0,
  onUnreadSummaryChange,
  onOpenAdminChat,
  onOpenUserSupportChat,
  onOpenInbox,
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(unreadBadgeOverride);
  const [loading, setLoading] = useState(false);
  const menuRef = useRef(null);

  const loadNotifications = async (silent = true) => {
    if (!user?.id) return;
    if (!silent) setLoading(true);
    try {
      const res = await fetchInAppNotifications();
      const list = Array.isArray(res?.items) ? res.items : [];
      const totalUnread = Number(res?.unread_count ?? 0);
      setItems(list);
      setUnreadCount(totalUnread);
      onUnreadSummaryChange?.({
        totalUnread,
        unreadInbox: Number(res?.unread_inbox_count ?? 0),
        unreadSupport: Number(res?.unread_support_count ?? 0),
      });
    } catch {
      // ignore silent poll errors
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    loadNotifications(true);
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      loadNotifications(true);
    }, 8000);
    return () => clearInterval(id);
  }, [user?.id]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleItemClick = async (item) => {
    setOpen(false);
    if (!item.is_read) {
      try {
        if (item.source_type === "inbox") {
          await markInboxRead(item.id);
        } else {
          await markInAppNotificationRead(item.id);
        }
        setItems((prev) =>
          prev.map((n) =>
            n.id === item.id && n.source_type === item.source_type ? { ...n, is_read: true } : n
          )
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore mark-read errors
      }
    }

    if (item.kind === "support_chat" || item.kind === "support_ticket") {
      if (isAdminUser) {
        onOpenAdminChat?.(item.related_user_id || null);
      } else {
        onOpenUserSupportChat?.();
      }
    } else {
      onOpenInbox?.();
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      onUnreadSummaryChange?.({ totalUnread: 0, unreadInbox: 0, unreadSupport: 0 });
    } catch {
      // ignore
    }
  };

  const displayBadge = Math.max(unreadCount, unreadBadgeOverride || 0);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications(false);
        }}
        title={displayBadge > 0 ? `${displayBadge} unread notifications` : "Notifications"}
        aria-label="In-app notifications"
        className="inline-flex relative items-center justify-center w-9 h-9 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 transition cursor-pointer shrink-0"
      >
        <Bell size={16} />
        {displayBadge > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
            {displayBadge > 99 ? "99+" : displayBadge}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[320px] sm:w-[360px] max-w-[90vw] bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden z-50">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-slate-900">Notifications</p>
              <p className="text-[11px] text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread updates` : "All caught up"}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5B4CE6] hover:underline cursor-pointer"
              >
                <CheckCheck size={13} />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[360px] overflow-y-auto divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">Loading notifications...</p>
            ) : items.length === 0 ? (
              <div className="p-6 text-center space-y-1">
                <Sparkles size={18} className="text-slate-400 mx-auto" />
                <p className="text-xs font-bold text-slate-700">No notifications yet</p>
                <p className="text-[11px] text-slate-500">
                  Job matches and live chat notifications appear here.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const isChat = item.kind === "support_chat" || item.kind === "support_ticket";
                return (
                  <button
                    key={`${item.source_type}-${item.id}`}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition cursor-pointer ${
                      !item.is_read ? "bg-[#F5F3FF]/70 hover:bg-[#F5F3FF]" : "hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        isChat
                          ? "bg-indigo-50 text-[#5B4CE6] border border-indigo-200"
                          : "bg-emerald-50 text-emerald-600 border border-emerald-200"
                      }`}
                    >
                      {isChat ? <MessageCircle size={15} /> : <Briefcase size={15} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            !item.is_read
                              ? "font-extrabold text-slate-900"
                              : "font-semibold text-slate-700"
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.is_read && (
                          <span className="w-2 h-2 rounded-full bg-[#5B4CE6] shrink-0 mt-1" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{item.body}</p>
                      <p className="text-[10px] text-slate-400 mt-1">
                        {formatRelativeTimeInZone(item.created_at)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenInbox?.();
              }}
              className="font-bold text-[#5B4CE6] hover:underline cursor-pointer"
            >
              Open Inbox →
            </button>
            {isAdminUser && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenAdminChat?.(null);
                }}
                className="font-bold text-slate-700 hover:text-[#5B4CE6] cursor-pointer"
              >
                Admin Live Chat
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
