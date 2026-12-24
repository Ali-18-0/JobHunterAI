import React, { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";

const MAX_RECIPIENT_EMAILS = 5;

function parseEmailsToRows(rawValue = "", maxCount = MAX_RECIPIENT_EMAILS) {
  const parts = String(rawValue || "")
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, maxCount);
  return parts.length > 0 ? parts : [""];
}

function serializeRows(rows, maxCount = MAX_RECIPIENT_EMAILS) {
  const seen = new Set();
  const cleaned = [];
  for (const raw of rows) {
    const pieces = String(raw || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const item of pieces) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        cleaned.push(item);
        if (cleaned.length >= maxCount) break;
      }
    }
    if (cleaned.length >= maxCount) break;
  }
  return cleaned.join(", ");
}

/**
 * Multi-recipient email input with up to 5 email boxes, comma-separated paste/split support,
 * and an "+ Add One More" button. Serializes cleanly to a comma-separated string for `recipient_emails`.
 */
export default function RecipientEmailsInput({
  value = "",
  onChange,
  maxEmails = MAX_RECIPIENT_EMAILS,
}) {
  const [rows, setRows] = useState(() => parseEmailsToRows(value, maxEmails));
  const lastEmittedRef = useRef(serializeRows(parseEmailsToRows(value, maxEmails), maxEmails));

  // Sync from external value changes (e.g. initial loadAll() from backend)
  useEffect(() => {
    const incomingNormalized = serializeRows([value], maxEmails);
    if (incomingNormalized !== lastEmittedRef.current) {
      const nextRows = parseEmailsToRows(value, maxEmails);
      setRows(nextRows);
      lastEmittedRef.current = serializeRows(nextRows, maxEmails);
    }
  }, [value, maxEmails]);

  const commitRows = (nextRows) => {
    const capped = nextRows.slice(0, maxEmails);
    const safeRows = capped.length > 0 ? capped : [""];
    setRows(safeRows);
    const serialized = serializeRows(safeRows, maxEmails);
    lastEmittedRef.current = serialized;
    onChange?.(serialized);
  };

  const handleRowChange = (idx, rawText) => {
    // If user types or pastes comma-separated emails, split into separate boxes up to maxEmails
    if (/[,\n;]/.test(rawText)) {
      const pieces = rawText
        .split(/[,;\n]+/)
        .map((s) => s.trim());
      const before = rows.slice(0, idx);
      const after = rows.slice(idx + 1);
      const combined = [...before, ...pieces, ...after];
      // Remove extra empties except keep trailing empty if user just typed a comma
      const trailingEmpty = rawText.trimEnd().endsWith(",");
      const nonEmpty = combined.filter(Boolean);
      const next = nonEmpty.slice(0, maxEmails);
      if (trailingEmpty && next.length < maxEmails) {
        next.push("");
      }
      commitRows(next.length > 0 ? next : [""]);
      return;
    }

    const updated = rows.map((item, i) => (i === idx ? rawText : item));
    commitRows(updated);
  };

  const handleAddRow = () => {
    if (rows.length >= maxEmails) return;
    commitRows([...rows, ""]);
  };

  const handleRemoveRow = (idx) => {
    if (rows.length <= 1) {
      commitRows([""]);
      return;
    }
    commitRows(rows.filter((_, i) => i !== idx));
  };

  const filledCount = rows.filter((r) => r.trim().length > 0).length;
  const canAddMore = rows.length < maxEmails;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-bold text-slate-800">
          Recipient Email(s)
        </label>
        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-white/90 text-slate-700 border border-slate-200">
          Max {maxEmails} emails ({filledCount} / {maxEmails})
        </span>
      </div>

      <p className="text-xs text-slate-600 -mt-1">
        Enter up to {maxEmails} recipient emails (you can add boxes below or paste comma-separated emails).
      </p>

      <div className="space-y-2">
        {rows.map((emailVal, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <input
              type="email"
              placeholder={
                idx === 0
                  ? "primary@gmail.com"
                  : `additional-email-${idx + 1}@example.com`
              }
              value={emailVal}
              onChange={(e) => handleRowChange(idx, e.target.value)}
              className="flex-1 border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => handleRemoveRow(idx)}
                title="Remove email"
                aria-label={`Remove email ${idx + 1}`}
                className="p-2.5 rounded-xl bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        {canAddMore ? (
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-extrabold transition cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Add One More
          </button>
        ) : (
          <span className="text-xs font-bold text-slate-600">
            Maximum {maxEmails} recipient emails reached.
          </span>
        )}
      </div>
    </div>
  );
}
