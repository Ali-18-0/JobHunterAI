/**
 * Deterministic, role-aware formatter for Web Frontend Execution History.
 * - Normal users see short, plain-language English summaries and a capped (max 4-6 line)
 *   metric/bullet list with zero raw [DIAG ...], Pass-*, SQL/DB, or URL/query traces.
 * - Admin users retain the full raw step-by-step execution trace untouched.
 */

const FRIENDLY_SOURCES = [
  { rx: /\bsource_1\b|jsearch|rapidapi/i, label: "JSearch" },
  { rx: /\bsource_2\b|linkedin/i, label: "LinkedIn" },
  { rx: /\bsource_3\b|search api \+ groq|tavily|serper|ai[_\s-]?web/i, label: "AI Web Search" },
  { rx: /\bsource_4\b|web search \+ llm|llm[_\s-]?web/i, label: "Web Search + LLM" },
  { rx: /\bsource_5\b|jobspy|indeed|glassdoor/i, label: "JobSpy" },
  { rx: /\bsource_6\b|global remote/i, label: "Global Remote" },
];

function detectFriendlySources(step) {
  const found = [];
  const tag = String(step?.source_tag || "");
  const msg = String(step?.message || "");
  const combined = `${tag} ${msg}`;

  for (const s of FRIENDLY_SOURCES) {
    if (s.rx.test(combined)) {
      found.push(s.label);
    }
  }
  return found;
}

function extractMaxNum(text, patterns) {
  let best = null;
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1] !== undefined) {
      const val = Number(m[1]);
      if (!Number.isNaN(val)) {
        best = best === null ? val : Math.max(best, val);
      }
    }
  }
  return best;
}

function plural(n, singular, pluralWord) {
  return `${n} ${n === 1 ? singular : pluralWord || `${singular}s`}`;
}

/**
 * Formats a grouped execution run from groupAgentLogs() based on user role.
 * @param {object} run - Grouped run { key, runId, status, title, jobsBadgeText, timestamp, steps }
 * @param {{ isAdmin?: boolean }} options
 */
export function formatWebExecutionLog(run, { isAdmin = false } = {}) {
  const steps = Array.isArray(run?.steps) ? run.steps : [];

  // Admin retains full raw step-by-step execution trace and diagnostic lines
  if (isAdmin) {
    return {
      isAdmin: true,
      friendlyTitle: run?.title || "Agent Scan Run",
      collapsedSummary: null,
      jobsBadgeText: run?.jobsBadgeText || null,
      expandedBullets: [],
    };
  }

  const sourcesSet = new Set();
  let fetchedFromSummary = null;
  let fetchedSumPerSource = 0;
  let hasPerSourceFetch = false;

  let savedFromSummary = null;
  let savedSumPerSource = 0;
  let hasPerSourceSave = false;

  let duplicatesTotal = 0;
  let filteredTotal = 0;
  let expiredOrInvalidTotal = 0;
  let notifiedCount = null;
  let hasRateLimit = false;
  let hasTempError = false;
  let hasAuthKeyError = false;

  for (const step of steps) {
    const msg = String(step?.message || "");
    const lvl = String(step?.level || "INFO").toUpperCase();

    for (const label of detectFriendlySources(step)) {
      sourcesSet.add(label);
    }

    // Overall scan completion metrics take precedence if present
    if (/scan completed/i.test(msg)) {
      const f = extractMaxNum(msg, [
        /fetched\s+(\d+)\s+(?:fresh\s+)?(?:listings|jobs?)/i,
        /total_fetched\s*=\s*(\d+)/i,
      ]);
      if (f !== null) fetchedFromSummary = f;

      const s = extractMaxNum(msg, [
        /saved\s+\+?(\d+)\s+new/i,
        /total_added\s*=\s*(\d+)/i,
        /(\d+)\s+new\s+jobs?/i,
      ]);
      if (s !== null) savedFromSummary = s;
    } else {
      // Per-source persistence / funnel metrics
      const f = extractMaxNum(msg, [
        /\bfetched\s*=\s*(\d+)/i,
        /\braw_fetched\s*=\s*(\d+)/i,
        /succeeded with\s+(\d+)\s+job/i,
      ]);
      if (f !== null && /DIAG\s+S5-PERSIST|Funnel:|succeeded with/i.test(msg)) {
        fetchedSumPerSource += f;
        hasPerSourceFetch = true;
      }

      const s = extractMaxNum(msg, [
        /\bsaved_to_db\s*=\s*(\d+)/i,
        /\bsaved_new\s*=\s*(\d+)/i,
      ]);
      if (s !== null) {
        savedSumPerSource += s;
        hasPerSourceSave = true;
      }
    }

    // Skipped / duplicate / filtered metrics
    const dup = extractMaxNum(msg, [/\bduplicate_skipped\s*=\s*(\d+)/i, /\bduplicate_id\s*=\s*(\d+)/i]);
    if (dup !== null) duplicatesTotal = Math.max(duplicatesTotal, dup);

    const filt = extractMaxNum(msg, [/\bfilter_dropped\s*=\s*(\d+)/i, /\bfilter_mismatch\s*=\s*(\d+)/i]);
    if (filt !== null) filteredTotal = Math.max(filteredTotal, filt);

    const exp = extractMaxNum(msg, [/\bexpired_deadline\s*=\s*(\d+)/i]);
    const inv = extractMaxNum(msg, [/\binvalid_url\s*=\s*(\d+)/i, /\bmissing_url\s*=\s*(\d+)/i]);
    if (exp !== null) expiredOrInvalidTotal = Math.max(expiredOrInvalidTotal, exp);
    if (inv !== null) expiredOrInvalidTotal += inv;

    // Notifications / alerts
    const notif = extractMaxNum(msg, [
      /sent\s+(\d+)\s+(?:job\s+)?alert/i,
      /notified\s+(\d+)/i,
      /digest.*?\b(\d+)\s+job/i,
    ]);
    if (notif !== null) notifiedCount = notif;

    // Error classification without leaking raw stack traces / HTTP codes
    if (lvl === "ERROR" || /status=EXCEPTION/i.test(msg)) {
      if (/429|quota|rate\s*limit/i.test(msg)) {
        hasRateLimit = true;
      } else if (/401|403|unauthorized|invalid.*key/i.test(msg)) {
        hasAuthKeyError = true;
      } else {
        hasTempError = true;
      }
    }
  }

  const sourcesList = Array.from(sourcesSet);
  const totalFound =
    fetchedFromSummary !== null
      ? fetchedFromSummary
      : hasPerSourceFetch
      ? fetchedSumPerSource
      : null;

  const totalNew =
    savedFromSummary !== null
      ? savedFromSummary
      : hasPerSourceSave
      ? savedSumPerSource
      : null;

  let skippedTotal = duplicatesTotal + filteredTotal + expiredOrInvalidTotal;
  if (totalFound !== null && totalNew !== null && skippedTotal === 0 && totalFound > totalNew) {
    skippedTotal = totalFound - totalNew;
  }

  // Friendly title (sources or fallback)
  const friendlyTitle =
    sourcesList.length > 0 ? sourcesList.join(" • ") : "Job Discovery Scan";

  // Concise 1-line collapsed summary
  const summaryParts = [];
  if (totalFound !== null) {
    summaryParts.push(`${plural(totalFound, "job")} found`);
  }
  if (totalNew !== null) {
    summaryParts.push(`${totalNew} new/refreshed`);
  }
  if (skippedTotal > 0) {
    summaryParts.push(`${skippedTotal} filtered out or duplicates`);
  }

  let collapsedSummary = summaryParts.join(" • ");
  if (!collapsedSummary) {
    if (run?.status === "ERROR") {
      collapsedSummary = "Scan encountered a temporary source issue — please try again.";
    } else if (run?.status === "WARNING") {
      collapsedSummary = "Scan finished with some listings skipped.";
    } else {
      collapsedSummary = "Scan completed — your Inbox is up to date.";
    }
  }

  // Compact badge for header pill
  const jobsBadgeText =
    totalFound !== null
      ? totalNew !== null
        ? `${totalFound} found • ${totalNew} new`
        : `${totalFound} found`
      : null;

  // Expanded view: clean capped list (max 4-6 short plain-language lines)
  const expandedBullets = [];

  if (sourcesList.length > 0) {
    expandedBullets.push({
      label: "Sources Checked",
      text: sourcesList.join(", "),
      tone: "info",
    });
  }

  if (totalFound !== null) {
    expandedBullets.push({
      label: "Jobs Found",
      text: `${plural(totalFound, "listing")} reviewed across selected job boards.`,
      tone: "info",
    });
  }

  if (totalNew !== null) {
    expandedBullets.push({
      label: "New / Refreshed",
      text:
        totalNew > 0
          ? `${plural(totalNew, "job")} added or refreshed in your Inbox.`
          : "No brand-new openings were added during this scan.",
      tone: totalNew > 0 ? "success" : "info",
    });
  }

  if (skippedTotal > 0) {
    const reasons = [];
    if (duplicatesTotal > 0) reasons.push(`${plural(duplicatesTotal, "duplicate")}`);
    if (filteredTotal > 0) reasons.push(`${plural(filteredTotal, "preference mismatch", "preference mismatches")}`);
    if (expiredOrInvalidTotal > 0) reasons.push(`${plural(expiredOrInvalidTotal, "expired or incomplete listing")}`);
    expandedBullets.push({
      label: "Filtered / Skipped",
      text:
        reasons.length > 0
          ? `${plural(skippedTotal, "listing")} skipped (${reasons.join(", ")}).`
          : `${plural(skippedTotal, "duplicate or non-matching listing")} filtered out.`,
      tone: "warning",
    });
  }

  if (notifiedCount !== null && notifiedCount > 0) {
    expandedBullets.push({
      label: "Alerts",
      text: `Alert digest sent for ${plural(notifiedCount, "matched job")}.`,
      tone: "success",
    });
  }

  // Single concise status guidance line
  if (hasAuthKeyError) {
    expandedBullets.push({
      label: "Status Note",
      text: "One source API key could not be verified — review your keys in Settings.",
      tone: "error",
    });
  } else if (hasRateLimit) {
    expandedBullets.push({
      label: "Status Note",
      text: "One job source temporarily reached its request limit — try again later.",
      tone: "warning",
    });
  } else if (hasTempError) {
    expandedBullets.push({
      label: "Status Note",
      text: "A job source was temporarily unavailable — other enabled sources still ran.",
      tone: "warning",
    });
  } else {
    expandedBullets.push({
      label: "Status Note",
      text:
        totalNew && totalNew > 0
          ? "Scan completed cleanly. Check your Inbox for the newest matches."
          : "Scan completed cleanly. Your job list is up to date.",
      tone: "success",
    });
  }

  return {
    isAdmin: false,
    friendlyTitle,
    collapsedSummary,
    jobsBadgeText,
    expandedBullets: expandedBullets.slice(0, 6),
  };
}
