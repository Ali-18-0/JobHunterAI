import React, { useMemo } from "react";
import { Lock, Plus, X } from "lucide-react";

const MAX_RECIPIENT_EMAILS = 5;

function buildNormalizedSlots(slotsProp, valueProp, loginEmail = "", maxCount = MAX_RECIPIENT_EMAILS) {
  const primary = String(loginEmail || "").trim();
  const primaryLow = primary.toLowerCase();

  let incoming = [];
  if (Array.isArray(slotsProp) && slotsProp.length > 0) {
    incoming = slotsProp.map((item) => ({
      email: String(item?.email ?? ""),
      enabled: item?.enabled !== undefined ? Boolean(item.enabled) : true,
      locked: Boolean(item?.locked),
    }));
  } else if (valueProp) {
    incoming = String(valueProp)
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((e) => ({ email: e, enabled: true, locked: false }));
  }

  // Ensure Slot 1 is locked to loginEmail when loginEmail is provided
  if (primary) {
    let slot1Enabled = true;
    for (const item of incoming) {
      if (item.email.trim().toLowerCase() === primaryLow) {
        slot1Enabled = item.enabled;
        break;
      }
    }
    const others = incoming
      .filter((item) => item.email.trim().toLowerCase() !== primaryLow)
      .slice(0, maxCount - 1)
      .map((item) => ({ ...item, locked: false }));
    return [{ email: primary, enabled: slot1Enabled, locked: true }, ...others];
  }

  return incoming.length > 0
    ? incoming.slice(0, maxCount)
    : [{ email: "", enabled: true, locked: false }];
}

/**
 * 5-slot email recipient manager:
 * - Slot 1 is locked to the authenticated user's login email (read-only + lock badge + ON/OFF toggle).
 * - Slots 2–5 are editable and removable, each with an independent ON/OFF toggle.
 */
export default function RecipientEmailsInput({
  value = "",
  onChange,
  slots,
  onSlotsChange,
  loginEmail = "",
  maxEmails = MAX_RECIPIENT_EMAILS,
}) {
  const resolvedSlots = useMemo(
    () => buildNormalizedSlots(slots, value, loginEmail, maxEmails),
    [slots, value, loginEmail, maxEmails]
  );

  const emitSlots = (nextSlots) => {
    const capped = nextSlots.slice(0, maxEmails);
    if (onSlotsChange) {
      onSlotsChange(capped);
      return;
    }
    const activeCsv = capped
      .filter((s) => s.enabled && s.email.trim().length > 0)
      .map((s) => s.email.trim())
      .join(", ");
    onChange?.(activeCsv);
  };

  const handleToggleSlot = (idx) => {
    const next = resolvedSlots.map((s, i) =>
      i === idx ? { ...s, enabled: !s.enabled } : s
    );
    emitSlots(next);
  };

  const handleEmailChange = (idx, rawText) => {
    if (resolvedSlots[idx]?.locked) return;
    if (/[,\n;]/.test(rawText)) {
      const pieces = rawText
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const before = resolvedSlots.slice(0, idx);
      const after = resolvedSlots.slice(idx + 1);
      const existingLow = new Set(
        [...before, ...after].map((s) => s.email.trim().toLowerCase()).filter(Boolean)
      );
      const inserted = [];
      for (const p of pieces) {
        const low = p.toLowerCase();
        if (!existingLow.has(low)) {
          existingLow.add(low);
          inserted.push({ email: p, enabled: true, locked: false });
        }
      }
      const combined = [...before, ...inserted, ...after].slice(0, maxEmails);
      emitSlots(combined);
      return;
    }

    const next = resolvedSlots.map((s, i) =>
      i === idx ? { ...s, email: rawText } : s
    );
    emitSlots(next);
  };

  const handleAddSlot = () => {
    if (resolvedSlots.length >= maxEmails) return;
    emitSlots([...resolvedSlots, { email: "", enabled: true, locked: false }]);
  };

  const handleRemoveSlot = (idx) => {
    if (resolvedSlots[idx]?.locked) return;
    emitSlots(resolvedSlots.filter((_, i) => i !== idx));
  };

  const filledCount = resolvedSlots.filter((s) => s.email.trim().length > 0).length;
  const activeCount = resolvedSlots.filter((s) => s.enabled && s.email.trim().length > 0).length;
  const canAddMore = resolvedSlots.length < maxEmails;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="block text-sm font-bold text-slate-800">
          Recipient Email Slots
        </label>
        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-white/90 text-slate-700 border border-slate-200">
          {filledCount} / {maxEmails} slots • {activeCount} active
        </span>
      </div>

      <p className="text-xs text-slate-600 -mt-1">
        Slot 1 is locked to your account email. Toggle any slot ON/OFF individually — alerts only send to enabled slots.
      </p>

      <div className="space-y-2">
        {resolvedSlots.map((slot, idx) => {
          const isLocked = Boolean(slot.locked);
          return (
            <div
              key={isLocked ? "slot-primary" : `slot-${idx}`}
              className={`flex items-center gap-2 p-2 rounded-xl border transition ${
                slot.enabled
                  ? "bg-white border-slate-200"
                  : "bg-slate-50/90 border-slate-200/70 opacity-75"
              }`}
            >
              <button
                type="button"
                role="switch"
                aria-checked={slot.enabled}
                onClick={() => handleToggleSlot(idx)}
                title={slot.enabled ? "Turn OFF alerts for this email" : "Turn ON alerts for this email"}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition cursor-pointer ${
                  slot.enabled ? "bg-emerald-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition ${
                    slot.enabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>

              <div className="flex-1 min-w-0">
                <input
                  type="email"
                  readOnly={isLocked}
                  placeholder={`additional-email-${idx + 1}@example.com`}
                  value={slot.email}
                  onChange={(e) => handleEmailChange(idx, e.target.value)}
                  className={`w-full rounded-lg px-3 py-1.5 text-sm text-slate-900 focus:outline-none ${
                    isLocked
                      ? "bg-slate-100/80 text-slate-700 font-semibold cursor-not-allowed"
                      : "bg-white border border-slate-200 focus:ring-2 focus:ring-indigo-500"
                  }`}
                />
              </div>

              {isLocked ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 text-[11px] font-extrabold shrink-0">
                  <Lock size={11} /> Locked
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRemoveSlot(idx)}
                  title="Remove email slot"
                  aria-label={`Remove email slot ${idx + 1}`}
                  className="p-2 rounded-lg bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        {canAddMore ? (
          <button
            type="button"
            onClick={handleAddSlot}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-extrabold transition cursor-pointer shadow-xs"
          >
            <Plus size={14} /> Add One More
          </button>
        ) : (
          <span className="text-xs font-bold text-slate-600">
            Maximum {maxEmails} recipient email slots reached.
          </span>
        )}
      </div>
    </div>
  );
}
