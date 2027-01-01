export const DEFAULT_TIME_ZONE = "Asia/Karachi";
export const DEFAULT_DATE_FORMAT = "MMM DD, YYYY";

export const TIME_ZONE_OPTIONS = [
  { value: "Asia/Karachi", label: "(GMT +05:00) Pakistan Standard Time (Asia/Karachi)" },
  { value: "Asia/Dubai", label: "(GMT +04:00) Gulf Standard Time (Asia/Dubai)" },
  { value: "Europe/London", label: "(GMT +00:00) London (Europe/London)" },
  { value: "America/New_York", label: "(GMT -05:00) Eastern Time (America/New_York)" },
  { value: "UTC", label: "(GMT +00:00) Coordinated Universal Time (UTC)" },
];

export const DATE_FORMAT_OPTIONS = [
  { value: "MMM DD, YYYY", label: "MMM DD, YYYY (e.g., Dec 31, 2026)" },
  { value: "DD/MM/YYYY", label: "DD/MM/YYYY (e.g., 31/12/2026)" },
  { value: "YYYY-MM-DD", label: "YYYY-MM-DD (e.g., 2026-12-31)" },
];

export function getStoredRegionPrefs(userId = null) {
  const keys = userId
    ? [`jobhunter_account_prefs_${userId}`, "jobhunter_region_prefs"]
    : ["jobhunter_region_prefs"];
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          timeZone: parsed.timeZone || DEFAULT_TIME_ZONE,
          dateFormat: parsed.dateFormat || DEFAULT_DATE_FORMAT,
        };
      }
    } catch {
      // ignore storage errors
    }
  }
  return { timeZone: DEFAULT_TIME_ZONE, dateFormat: DEFAULT_DATE_FORMAT };
}

export function saveGlobalRegionPrefs(timeZone, dateFormat) {
  try {
    localStorage.setItem(
      "jobhunter_region_prefs",
      JSON.stringify({
        timeZone: timeZone || DEFAULT_TIME_ZONE,
        dateFormat: dateFormat || DEFAULT_DATE_FORMAT,
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function parseBackendDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  let str = String(value).trim();
  if (!str) return null;
  // Normalize naive ISO timestamps from backend DB (stored in UTC) by appending Z
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(str)) {
    str = str.replace(" ", "T") + "Z";
  }
  const dt = new Date(str);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export function formatDateOnly(value, options = {}) {
  const dt = parseBackendDate(value);
  if (!dt) return "";
  const stored = getStoredRegionPrefs(options.userId);
  const timeZone = options.timeZone || stored.timeZone || DEFAULT_TIME_ZONE;
  const dateFormat = options.dateFormat || stored.dateFormat || DEFAULT_DATE_FORMAT;

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(dt);
    const map = {};
    for (const p of parts) map[p.type] = p.value;

    if (dateFormat === "DD/MM/YYYY") {
      return `${map.day}/${map.month}/${map.year}`;
    }
    if (dateFormat === "YYYY-MM-DD") {
      return `${map.year}-${map.month}-${map.day}`;
    }
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(dt);
  } catch {
    return dt.toLocaleDateString();
  }
}

export function formatDateTimeInZone(value, options = {}) {
  const dt = parseBackendDate(value);
  if (!dt) return "";
  const stored = getStoredRegionPrefs(options.userId);
  const timeZone = options.timeZone || stored.timeZone || DEFAULT_TIME_ZONE;
  const dateFormat = options.dateFormat || stored.dateFormat || DEFAULT_DATE_FORMAT;

  try {
    const datePart = formatDateOnly(dt, { timeZone, dateFormat });
    const timePart = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(dt);
    const tzShort =
      timeZone === "Asia/Karachi"
        ? "PKT"
        : timeZone === "UTC"
        ? "UTC"
        : new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
            .formatToParts(dt)
            .find((p) => p.type === "timeZoneName")?.value || "";
    return `${datePart} at ${timePart}${tzShort ? ` ${tzShort}` : ""}`;
  } catch {
    return dt.toLocaleString();
  }
}

export function formatRelativeTimeInZone(value, options = {}) {
  const dt = parseBackendDate(value);
  if (!dt) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
  return formatDateOnly(dt, options);
}
