import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { Clock, ChevronDown } from "lucide-react";
import { loadAppPreferences } from "../../lib/appPreferences";

export interface CustomTimePickerProps {
  value: string; // HH:mm (24-hour) or ""
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  compact?: boolean;
  className?: string;
}

function getTimeFormat(): "12h" | "24h" {
  try {
    return loadAppPreferences().timeFormat;
  } catch {
    return "12h";
  }
}

function formatTime24(str: string, fmt: "12h" | "24h"): string {
  if (!str || !/^\d{1,2}:\d{2}$/.test(str)) return "";
  const [hRaw, mRaw] = str.split(":").map(Number);
  const h24 = Math.max(0, Math.min(23, isNaN(hRaw) ? 0 : hRaw));
  const m = Math.max(0, Math.min(59, isNaN(mRaw) ? 0 : mRaw));
  if (fmt === "24h") {
    return `${String(h24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${period}`;
}

/**
 * Flexible parser for typed times:
 * "6:30 pm", "630pm", "18:30", "7:15 AM", "9am", "12", "1730"
 * Returns normalized "HH:mm" (24-hour) or null if invalid.
 */
function parseFlexibleTime(input: string): string | null {
  const raw = input.trim().toLowerCase().replace(/\s+/g, "");
  if (!raw) return "";

  const ampmMatch = raw.match(/(am|pm|a|p)$/);
  const period = ampmMatch
    ? ampmMatch[1].startsWith("p")
      ? "pm"
      : "am"
    : null;
  const numPart = ampmMatch ? raw.slice(0, -ampmMatch[0].length) : raw;

  let h = 0;
  let m = 0;

  if (numPart.includes(":")) {
    const [hStr, mStr] = numPart.split(":");
    if (!/^\d{1,2}$/.test(hStr) || !/^\d{1,2}$/.test(mStr)) return null;
    h = Number(hStr);
    m = Number(mStr);
  } else if (/^\d{3,4}$/.test(numPart)) {
    const padded = numPart.padStart(4, "0");
    h = Number(padded.slice(0, 2));
    m = Number(padded.slice(2, 4));
  } else if (/^\d{1,2}$/.test(numPart)) {
    h = Number(numPart);
    m = 0;
  } else {
    return null;
  }

  if (m < 0 || m > 59) return null;

  if (period) {
    if (h < 1 || h > 12) return null;
    if (period === "am") h = h === 12 ? 0 : h;
    else h = h === 12 ? 12 : h + 12;
  } else if (h < 0 || h > 23) {
    return null;
  }

  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function CustomTimePicker({
  value,
  onChange,
  label,
  placeholder = "e.g. 6:30 PM",
  disabled = false,
  clearable = false,
  compact = false,
  className = "",
}: CustomTimePickerProps) {
  const timeFmt = useMemo(() => getTimeFormat(), []);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatTime24(value, timeFmt));
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 180,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatTime24(value, timeFmt));
    }
  }, [value, timeFmt]);

  // 15-minute time slots across full 24h day
  const timeSlots = useMemo(() => {
    const slots: { value: string; label: string }[] = [];
    for (let h = 0; h < 24; h++) {
      for (const m of [0, 15, 30, 45]) {
        const val = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
        slots.push({ value: val, label: formatTime24(val, timeFmt) });
      }
    }
    return slots;
  }, [timeFmt]);

  const updatePosition = useCallback(() => {
    if (!containerRef.current || typeof window === "undefined") return;
    const rect = containerRef.current.getBoundingClientRect();
    const popH = 240;
    const width = Math.max(170, Math.min(240, rect.width));
    const spaceBelow = window.innerHeight - rect.bottom;
    let top = rect.bottom + 4;
    if (spaceBelow < popH && rect.top > spaceBelow) {
      top = Math.max(8, rect.top - popH - 4);
    }
    let left = rect.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    setCoords({ top, left, width });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        containerRef.current &&
        !containerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open, updatePosition]);

  const commitDraft = () => {
    if (!draft.trim()) {
      if (clearable) onChange("");
      else setDraft(formatTime24(value, timeFmt));
      return;
    }
    const parsed = parseFlexibleTime(draft);
    if (parsed !== null) {
      onChange(parsed);
      setDraft(formatTime24(parsed, timeFmt));
    } else {
      // Revert to last valid value
      setDraft(formatTime24(value, timeFmt));
    }
  };

  const popoverNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 140,
            }}
            className="rounded-xl border border-[#D6CEC2] dark:border-white/15 bg-white dark:bg-[#141A22] shadow-xl overflow-hidden"
          >
            <div className="max-h-56 overflow-y-auto py-1 divide-y divide-black/5 dark:divide-white/5">
              {timeSlots.map(slot => {
                const selected = slot.value === value;
                return (
                  <button
                    key={slot.value}
                    type="button"
                    onMouseDown={e => {
                      e.preventDefault();
                      onChange(slot.value);
                      setDraft(slot.label);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                      selected
                        ? "bg-[#76ABAE]/20 text-[#76ABAE] font-bold"
                        : "text-[#1C2421] dark:text-[#F3F4F6] hover:bg-[#EFE8DD] dark:hover:bg-[#26303D]"
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
            {clearable && value && (
              <button
                type="button"
                onMouseDown={e => {
                  e.preventDefault();
                  onChange("");
                  setDraft("");
                  setOpen(false);
                }}
                className="w-full py-1.5 text-[11px] font-semibold text-[var(--accent-tint-fg)] border-t border-[#D6CEC2] dark:border-white/15 hover:bg-[var(--accent-tint)]"
              >
                Clear
              </button>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div className={className}>
      {label && (
        <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
          {label}
        </label>
      )}
      <div
        ref={containerRef}
        className={`flex items-center rounded-lg border transition-colors bg-white text-[#1C2421] border-[#D6CEC2] focus-within:border-[#76ABAE] dark:bg-[#141A22] dark:text-[#F3F4F6] dark:border-white/15 dark:focus-within:border-[#76ABAE] ${
          disabled ? "opacity-50 pointer-events-none" : ""
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={e => {
            e.preventDefault();
            setOpen(o => !o);
          }}
          aria-label="Open time slot menu"
          className="ml-1.5 p-1 rounded text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] flex-shrink-0"
        >
          <Clock size={compact ? 12 : 14} />
        </button>
        <input
          type="text"
          value={draft}
          disabled={disabled}
          placeholder={placeholder}
          onChange={e => setDraft(e.target.value)}
          onFocus={() => {
            isFocusedRef.current = true;
          }}
          onBlur={() => {
            isFocusedRef.current = false;
            commitDraft();
          }}
          onKeyDown={e => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitDraft();
              setOpen(false);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className={`flex-1 min-w-0 bg-transparent outline-none tabular-nums font-medium caret-[var(--accent-primary)] text-[#1C2421] dark:text-[#F3F4F6] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60 ${
            compact ? "px-2 py-1.5 text-base md:text-xs" : "px-2.5 py-2 text-base md:text-sm"
          }`}
        />
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={e => {
            e.preventDefault();
            setOpen(o => !o);
          }}
          aria-label="Toggle time options"
          className="px-2 py-2 text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] flex-shrink-0"
        >
          <ChevronDown size={compact ? 12 : 14} />
        </button>
      </div>
      {popoverNode}
    </div>
  );
}
