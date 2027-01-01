export function getJobApplyEligibility(job, cvCount = null) {
  const srv = job?.apply_eligibility;
  if (srv && srv.badge) {
    return srv;
  }
  const url = String(job?.apply_url || job?.url || "").trim();
  const lowUrl = url.toLowerCase();
  if (lowUrl.includes("linkedin.com") || lowUrl.includes("indeed.com")) {
    return {
      channel: "blocked_portal",
      code: "blocked_portal",
      badge: "🚫 Blocked (Indeed / LinkedIn)",
      detail: "Auto-login disabled (Coming Soon) — open the external link manually to apply.",
      can_auto_queue: false,
      playwright_active: false,
    };
  }
  if (cvCount !== null && cvCount <= 0) {
    return {
      channel: "needs_cv",
      code: "needs_cv",
      badge: "⚠️ Needs CV / Check",
      detail: "Upload a CV first to enable Ease Apply.",
      can_auto_queue: false,
      playwright_active: false,
    };
  }
  if (lowUrl.startsWith("mailto:")) {
    return {
      channel: "gmail",
      code: "email_apply",
      badge: "✉️ Email Apply",
      detail: "Direct hiring email found.",
      can_auto_queue: true,
      playwright_active: false,
    };
  }
  if (!url) {
    return {
      channel: "needs_cv",
      code: "needs_cv",
      badge: "⚠️ Needs CV / Check",
      detail: "No direct application URL or hiring email found.",
      can_auto_queue: false,
      playwright_active: false,
    };
  }
  return {
    channel: "http_form",
    code: "form_playwright_off",
    badge: "🌐 Form / Playwright",
    detail: "Public ATS or external web application form.",
    can_auto_queue: true,
    playwright_active: false,
  };
}

export function getEligibilityBadgeClasses(code) {
  switch (code) {
    case "email_apply":
      return "bg-emerald-100 text-emerald-900 border-emerald-300";
    case "email_consent_off":
      return "bg-teal-50 text-teal-900 border-teal-300";
    case "form_playwright_on":
      return "bg-sky-100 text-sky-900 border-sky-300";
    case "form_playwright_off":
      return "bg-slate-100 text-slate-800 border-slate-300";
    case "blocked_portal":
      return "bg-rose-100 text-rose-900 border-rose-300";
    default:
      return "bg-amber-100 text-amber-900 border-amber-300";
  }
}

export function getChannelBadgeInfo(channel) {
  const ch = String(channel || "").toLowerCase();
  if (ch === "gmail") {
    return { label: "✉️ Email Apply", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" };
  }
  if (ch === "playwright") {
    return { label: "🌐 Playwright", cls: "bg-sky-100 text-sky-900 border-sky-200" };
  }
  if (ch === "http_form") {
    return { label: "🌐 Form / Playwright", cls: "bg-slate-100 text-slate-700 border-slate-200" };
  }
  if (ch === "blocked_portal") {
    return { label: "🚫 Blocked (Indeed / LinkedIn)", cls: "bg-rose-100 text-rose-800 border-rose-200" };
  }
  return { label: "⚠️ Check", cls: "bg-amber-100 text-amber-900 border-amber-200" };
}
