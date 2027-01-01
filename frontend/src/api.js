import axios from "axios";

const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:8000`
).replace(/\/+$/, "");

const API = axios.create({
  baseURL: API_BASE_URL,
});

API.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("jobhunter_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

API.interceptors.response.use(
  (response) => {
    const refreshed = response.headers["x-refreshed-token"];
    if (refreshed) {
      sessionStorage.setItem("jobhunter_token", refreshed);
    }
    return response;
  },
  (error) => {
    if (error?.response?.status === 401) {
      sessionStorage.removeItem("jobhunter_token");
    }
    return Promise.reject(error);
  }
);

// Auth APIs
export const verifyRegisterOTP = (data) => API.post("/auth/verify-register-otp", data).then((r) => r.data);
export const verifyUserOTP = (data) => API.post("/auth/verify-user-otp", data).then((r) => r.data);
export const requestForgotPassword = (email) =>
  API.post("/auth/forgot-password", { email }).then((r) => r.data);

export const confirmResetPassword = (data) =>
  API.post("/auth/reset-password", data).then((r) => r.data);
export const changePassword = (data) => API.post("/auth/change-password", data).then((r) => r.data);
export const toggleUser2FA = (enabled) => API.post("/auth/toggle-2fa", { enabled }).then((r) => r.data);
export const updateUserProfile = (data) => API.patch("/auth/profile", data).then((r) => r.data);
export const exportUserData = () => API.get("/auth/export-data").then((r) => r.data);
export const deleteUserAccount = (data) => API.delete("/auth/account", { data }).then((r) => r.data);
export const verifyAdminOTP = (data) => API.post("/auth/verify-admin-otp", data).then((r) => r.data);
export const registerUser = (data) => API.post("/auth/register", data).then((r) => r.data);
export const fetchRegistrationStatus = () => API.get("/auth/registration-status").then((r) => r.data);
export const submitAccessRequest = (data) => API.post("/auth/access-request", data).then((r) => r.data);
export const loginUser = (data) => API.post("/auth/login", data).then((r) => r.data);
export const fetchCurrentUser = () => API.get("/auth/me").then((r) => r.data);
export const completeOnboarding = () => API.post("/auth/complete-onboarding").then((r) => r.data);
export const sendHeartbeat = (data = {}) =>
  API.post("/auth/heartbeat", data).then((r) => r.data);
export const sendAwayBeacon = (activeTab = null) => {
  try {
    const token = sessionStorage.getItem("jobhunter_token");
    if (!token) return;
    fetch(`${API_BASE_URL}/auth/heartbeat`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: "away", active_tab: activeTab }),
    }).catch(() => {});
  } catch {
    // ignore best-effort beacon errors
  }
};

// Admin APIs
export const fetchAdminStats = () => API.get("/admin/stats").then((r) => r.data);
export const fetchAdminUsers = () => API.get("/admin/users").then((r) => r.data);
export const toggleAdminUser = (id) => API.patch(`/admin/users/${id}/toggle-active`).then((r) => r.data);
export const unlockAdminUser = (id) => API.post(`/admin/users/${id}/unlock`).then((r) => r.data);
export const deleteAdminUser = (id) => API.delete(`/admin/users/${id}`).then((r) => r.data);

// User Dashboard APIs
export const fetchStats = () => API.get("/stats").then((r) => r.data);
export const fetchJobs = (params) => API.get("/jobs", { params }).then((r) => r.data);
export const fetchGroupedJobs = (params) => API.get("/jobs/grouped", { params }).then((r) => r.data);
export const clearAllJobs = () => API.delete("/jobs").then((r) => r.data);
export const updateJobStatus = (id, status) =>
  API.patch(`/jobs/${id}/status`, null, { params: { status } }).then((r) => r.data);

export const generateJobApplication = (jobId, payload = {}) =>
  API.post(`/jobs/${jobId}/generate-application`, payload).then((r) => r.data);

export const fetchCVs = () => API.get("/cvs").then((r) => r.data);
export const uploadCV = (formData) =>
  API.post("/cvs", formData, { headers: { "Content-Type": "multipart/form-data" } }).then((r) => r.data);
export const reanalyzeCV = (id) => API.post(`/cvs/${id}/reanalyze`).then((r) => r.data);
export const activateCV = (id) => API.patch(`/cvs/${id}/activate`).then((r) => r.data);
export const atsCheckCV = (id) => API.post(`/cvs/${id}/ats-check`).then((r) => r.data);
export const deleteCV = (id) => API.delete(`/cvs/${id}`).then((r) => r.data);

export const fetchSettings = () => API.get("/settings").then((r) => r.data);
export const updateSettings = (data) => API.put("/settings", data).then((r) => r.data);
export const testTelegram = (message) => API.post("/settings/test-telegram", { message }).then((r) => r.data);
export const testEmail = () => API.post("/email/test").then((r) => r.data);
export const fetchWhatsAppAvailability = (force = false) =>
  API.get("/api/whatsapp/availability", {
    params: force ? { force: true } : undefined,
  }).then((r) => r.data);
export const ackWhatsAppBackOnline = () =>
  API.post("/api/whatsapp/ack-back-online").then((r) => r.data);
export const fetchSyncRevision = () => API.get("/api/sync/revision").then((r) => r.data);
export const testAI = (data) => API.post("/ai/test", data).then((r) => r.data);
export const testJSearch = (data) => API.post("/jsearch/test", data).then((r) => r.data);
export const testGeminiGrounding = (data) =>
  API.post("/gemini-grounding/test", data).then((r) => r.data);

export const runAgentNow = (forceRefresh = false) =>
  API.post("/agent/run-now", null, {
    params: forceRefresh ? { force_refresh: true } : undefined,
  }).then((r) => r.data);
export const fetchAgentLogs = () => API.get("/agent/logs").then((r) => r.data);
export const clearAgentLogs = () => API.delete("/agent/logs").then((r) => r.data);

// 30-Hour Milestone Feedback APIs (Non-Admin Users)
export const fetchFeedbackMilestone = () => API.get("/api/feedback/milestone").then((r) => r.data);
export const submitFeedbackMilestone = (data) =>
  API.post("/api/feedback/milestone", data).then((r) => r.data);

// Ease Apply APIs
export const fetchEaseApply = () => API.get("/ease-apply").then((r) => r.data);
export const updateEaseApplySettings = (data) =>
  API.put("/ease-apply/settings", data).then((r) => r.data);
export const selectEaseApplyCV = (cv_id) =>
  API.post("/ease-apply/select-cv", { cv_id }).then((r) => r.data);
export const queueEaseApplyJobs = (payload) =>
  API.post("/ease-apply/queue", payload).then((r) => r.data);
export const approveEaseApplyApp = (appId) =>
  API.post(`/ease-apply/${appId}/approve`).then((r) => r.data);
export const retryEaseApplyApp = (appId) =>
  API.post(`/ease-apply/${appId}/retry`).then((r) => r.data);
export const deleteEaseApplyApp = (appId) =>
  API.delete(`/ease-apply/${appId}`).then((r) => r.data);
export const clearEaseApplyApps = (scope, confirm = false) =>
  API.post("/ease-apply/clear", { scope, confirm }).then((r) => r.data);
export const fetchEaseApplyLogs = () => API.get("/ease-apply/logs").then((r) => r.data);

// Inbox APIs
export const fetchInbox = (params, config = {}) =>
  API.get("/inbox", { params, timeout: 15000, ...config }).then((r) => r.data);
export const fetchInboxUnreadCount = () => API.get("/inbox/unread-count").then((r) => r.data);
export const markInboxRead = (id) => API.post(`/inbox/${id}/read`).then((r) => r.data);
export const markInboxUnread = (id) => API.post(`/inbox/${id}/unread`).then((r) => r.data);
export const deleteInboxMessage = (id) => API.delete(`/inbox/${id}`).then((r) => r.data);
export const syncInboxEvents = () => API.post("/inbox/sync-events").then((r) => r.data);

// Support, Live Chat & In-App Notification APIs
export const submitSupportContact = (data) =>
  API.post("/support/contact", data).then((r) => r.data);
export const submitBugReport = (data) =>
  API.post("/support/bug-report", data).then((r) => r.data);
export const fetchUserSupportChat = (markRead = true) =>
  API.get("/support/chat", { params: { mark_read: markRead } }).then((r) => r.data);
export const sendUserSupportChat = (message) =>
  API.post("/support/chat", { message }).then((r) => r.data);
export const fetchAdminSupportChats = () =>
  API.get("/admin/support/chats").then((r) => r.data);
export const fetchAdminSupportThread = (userId) =>
  API.get(`/admin/support/chats/${userId}`).then((r) => r.data);
export const replyAdminSupportChat = (userId, message) =>
  API.post(`/admin/support/chats/${userId}`, { message }).then((r) => r.data);
export const fetchInAppNotifications = () =>
  API.get("/notifications").then((r) => r.data);
export const markInAppNotificationRead = (id) =>
  API.post(`/notifications/${id}/read`).then((r) => r.data);
export const markAllNotificationsRead = () =>
  API.post("/notifications/read-all").then((r) => r.data);

export default API;
