import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, RefreshCw, Send, User } from "lucide-react";
import {
  fetchAdminSupportChats,
  fetchAdminSupportThread,
  replyAdminSupportChat,
} from "../api";
import { formatDateTimeInZone, formatRelativeTimeInZone } from "../utils/dateTimeFormat";

export default function AdminLiveChatPanel({ initialUserId = null, onReplySent }) {
  const [threads, setThreads] = useState([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState(initialUserId);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (initialUserId) {
      setSelectedUserId(initialUserId);
    }
  }, [initialUserId]);

  const loadThreads = async (silent = false) => {
    if (!silent) setLoadingThreads(true);
    try {
      const list = await fetchAdminSupportChats();
      const arr = Array.isArray(list) ? list : [];
      setThreads(arr);
      setSelectedUserId((prev) => {
        if (prev && arr.some((t) => t.user_id === prev)) return prev;
        return arr[0]?.user_id ?? null;
      });
    } catch {
      // ignore background poll errors
    } finally {
      if (!silent) setLoadingThreads(false);
    }
  };

  useEffect(() => {
    loadThreads(false);
    const id = setInterval(() => loadThreads(true), 5000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!selectedUserId) {
      setMessages([]);
      return;
    }
    let active = true;
    const loadThread = async (silent = false) => {
      if (!silent) setLoadingMsgs(true);
      try {
        const rows = await fetchAdminSupportThread(selectedUserId);
        if (active) {
          setMessages(Array.isArray(rows) ? rows : []);
          setError("");
          setThreads((prev) =>
            prev.map((t) => (t.user_id === selectedUserId ? { ...t, unread_count: 0 } : t))
          );
        }
      } catch (err) {
        if (active && !silent) {
          setError(err?.response?.data?.detail || "Failed to load user conversation.");
        }
      } finally {
        if (active && !silent) setLoadingMsgs(false);
      }
    };
    loadThread(false);
    const id = setInterval(() => loadThread(true), 4000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [selectedUserId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedUserId]);

  const handleSendReply = async (e) => {
    e.preventDefault();
    const text = replyText.trim();
    if (!text || !selectedUserId) return;
    setSending(true);
    setError("");
    try {
      const created = await replyAdminSupportChat(selectedUserId, text);
      setMessages((prev) => [...prev, created]);
      setReplyText("");
      await loadThreads(true);
      onReplySent?.();
    } catch (err) {
      setError(err?.response?.data?.detail || "Failed to send reply.");
    } finally {
      setSending(false);
    }
  };

  const selectedThread = threads.find((t) => t.user_id === selectedUserId) || null;
  const totalUnread = threads.reduce((sum, t) => sum + (Number(t.unread_count) || 0), 0);

  return (
    <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#5B4CE6] text-white flex items-center justify-center shrink-0">
            <MessageCircle size={18} />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              Live Support Chat Queue
              {totalUnread > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-rose-600 text-white">
                  {totalUnread} new
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-500">
              Real-time user chats from Help &amp; Support — reply directly to any user below.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => loadThreads(false)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
        >
          <RefreshCw size={13} className={loadingThreads ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[380px]">
        {/* Left Thread Queue */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200/80 max-h-[420px] overflow-y-auto divide-y divide-slate-100">
          {loadingThreads && threads.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading chat threads...</div>
          ) : threads.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <MessageCircle size={22} className="text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-700">No live chat requests yet</p>
              <p className="text-[11px] text-slate-500">
                When a user clicks Start Chat in Help &amp; Support, their conversation will appear here.
              </p>
            </div>
          ) : (
            threads.map((t) => {
              const active = t.user_id === selectedUserId;
              return (
                <button
                  key={t.user_id}
                  type="button"
                  onClick={() => setSelectedUserId(t.user_id)}
                  className={`w-full text-left p-3.5 transition cursor-pointer flex items-start justify-between gap-2 ${
                    active ? "bg-[#F5F3FF] border-l-[3px] border-l-[#5B4CE6]" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                        {t.user_name}
                      </span>
                      {t.unread_count > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[#5B4CE6] text-white shrink-0">
                          {t.unread_count}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 truncate">{t.user_email}</p>
                    <p className="text-xs text-slate-600 truncate mt-1">{t.last_message}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                    {formatRelativeTimeInZone(t.last_message_at)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Right Conversation View */}
        <div className="lg:col-span-8 flex flex-col max-h-[420px]">
          {!selectedThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-xs text-slate-500">
              Select a user conversation on the left to read and reply.
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-indigo-50 border border-indigo-200 text-[#5B4CE6] flex items-center justify-center shrink-0">
                    <User size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                      {selectedThread.user_name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {selectedThread.user_email}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-slate-500 shrink-0">
                  {selectedThread.total_messages} messages
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/50">
                {loadingMsgs ? (
                  <p className="text-xs text-slate-500 text-center py-6">Loading messages...</p>
                ) : (
                  messages.map((m) => {
                    const isAdmin = m.sender_role === "admin";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isAdmin ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                            isAdmin
                              ? "bg-[#5B4CE6] text-white rounded-br-sm"
                              : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                          }`}
                        >
                          <p className="whitespace-pre-line break-words">{m.message_text}</p>
                        </div>
                        <span className="text-[10px] text-slate-400 mt-0.5 px-1">
                          {formatDateTimeInZone(m.created_at)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {error && (
                <div className="px-4 py-1.5 bg-rose-50 border-t border-rose-200 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}

              <form
                onSubmit={handleSendReply}
                className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder={`Reply to ${selectedThread.user_name}...`}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs sm:text-sm text-slate-900 bg-white focus:outline-none focus:border-[#5B4CE6]"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B4CE6] hover:bg-[#4B3CD6] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send size={13} />
                  {sending ? "..." : "Reply"}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
