import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Clock } from "lucide-react";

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

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTES_STEP_5 = Array.from({ length: 12 }, (_, i) => i * 5);

function parseTime24(str: string): { hour12: number; minute: number; period: "AM" | "PM" } {
  if (!str || !/^\d{1,2}:\d{2}$/.test(str)) {
    return { hour12: 12, minute: 0, period: "PM" };
  }
  const [hRaw, mRaw] = str.split(":").map(Number);
  const h24 = Math.max(0, Math.min(23, isNaN(hRaw) ? 12 : hRaw));
  const minute = Math.max(0, Math.min(59, isNaN(mRaw) ? 0 : mRaw));
  const period: "AM" | "PM" = h24 >= 12 ? "PM" : "AM";
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, period };
}

function toTime24(hour12: number, minute: number, period: "AM" | "PM"): string {
  const clampedH = Math.max(1, Math.min(12, hour12));
  const clampedM = Math.max(0, Math.min(59, minute));
  let h24 = clampedH % 12;
  if (period === "PM") h24 += 12;
  return `${String(h24).padStart(2, "0")}:${String(clampedM).padStart(2, "0")}`;
}

function formatReadableTime(str: string): string {
  if (!str || !/^\d{1,2}:\d{2}$/.test(str)) return "";
  const { hour12, minute, period } = parseTime24(str);
  return `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
}

export function CustomTimePicker({
  value,
  onChange,
  label,
  placeholder = "Select time",
  disabled = false,
  clearable = false,
  compact = false,
  className = "",
}: CustomTimePickerProps) {
  const [open, setOpen] = useState(false);
  const initial = parseTime24(value);
  const [hour12, setHour12] = useState<number>(initial.hour12);
  const [minute, setMinute] = useState<number>(initial.minute);
  const [period, setPeriod] = useState<"AM" | "PM">(initial.period);
  const [exactMinInput, setExactMinInput] = useState<string>(
    String(initial.minute).padStart(2, "0")
  );
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    isMobile: boolean;
  }>({ top: 0, left: 0, isMobile: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) {
      const parsed = parseTime24(value);
      setHour12(parsed.hour12);
      setMinute(parsed.minute);
      setPeriod(parsed.period);
      setExactMinInput(String(parsed.minute).padStart(2, "0"));
    }
  }, [value]);

  const updatePosition = useCallback(() => {
    if (typeof window === "undefined") return;
    const isMobile = window.innerWidth < 640;
    if (isMobile || !triggerRef.current) {
      setCoords({ top: 0, left: 0, isMobile });
      return;
    }

    const rect = triggerRef.current.getBoundingClientRect();
    const popW = 280;
    const popH = 310;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    let top = rect.bottom + 6;
    if (spaceBelow < popH && spaceAbove > spaceBelow) {
      top = Math.max(12, rect.top - popH - 6);
    } else if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - popH - 12);
    }

    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }
    if (left < 12) left = 12;

    setCoords({ top, left, isMobile: false });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onResizeOrScroll = () => updatePosition();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open, updatePosition]);

  const applyTime = (nextH: number, nextM: number, nextP: "AM" | "PM") => {
    setHour12(nextH);
    setMinute(nextM);
    setPeriod(nextP);
    setExactMinInput(String(nextM).padStart(2, "0"));
    onChange(toTime24(nextH, nextM, nextP));
  };

  const handleSetNow = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const str = `${hh}:${mm}`;
    const parsed = parseTime24(str);
    setHour12(parsed.hour12);
    setMinute(parsed.minute);
    setPeriod(parsed.period);
    setExactMinInput(mm);
    onChange(str);
  };

  const formatted = formatReadableTime(value);

  const popoverNode = open ? (
    <div
      className={
        coords.isMobile
          ? "fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          : "fixed inset-0 z-[120] pointer-events-none"
      }
      onClick={() => {
        if (coords.isMobile) setOpen(false);
      }}
    >
      <div
        ref={popoverRef}
        onClick={e => e.stopPropagation()}
        style={
          coords.isMobile
            ? undefined
            : { position: "fixed", top: coords.top, left: coords.left, width: 280 }
        }
        className={[
          "pointer-events-auto rounded-2xl border border-[var(--divider)] shadow-2xl p-4 select-none",
          "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]",
          coords.isMobile ? "w-full max-w-[300px] animate-modal-pop" : "animate-modal-pop",
        ].join(" ")}
      >
        {/* Header Preview */}
        <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[var(--divider)]">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Select Time
          </span>
          <span className="text-sm font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
            {hour12}:{String(minute).padStart(2, "0")} {period}
          </span>
        </div>

        {/* 3-Column Selector: Hour | Minute | AM/PM */}
        <div className="grid grid-cols-3 gap-2">
          {/* Hours */}
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-center text-[#5B6570] dark:text-[#9AA5B1]">
              Hour
            </p>
            <div
              className="h-44 overflow-y-auto space-y-1 pr-0.5"
              style={{ scrollbarWidth: "none" }}
            >
              {HOURS_12.map(h => {
                const active = hour12 === h && Boolean(value || open);
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => applyTime(h, minute, period)}
                    className={[
                      "w-full py-1.5 rounded-full text-xs font-semibold tabular-nums transition-colors",
                      active
                        ? "bg-[#76ABAE] text-white"
                        : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] hover:bg-[#E5DDD0] dark:hover:bg-[#303841]",
                    ].join(" ")}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Minutes */}
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-center text-[#5B6570] dark:text-[#9AA5B1]">
              Min
            </p>
            <div
              className="h-36 overflow-y-auto space-y-1 pr-0.5"
              style={{ scrollbarWidth: "none" }}
            >
              {MINUTES_STEP_5.map(m => {
                const active = minute === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => applyTime(hour12, m, period)}
                    className={[
                      "w-full py-1.5 rounded-full text-xs font-semibold tabular-nums transition-colors",
                      active
                        ? "bg-[#76ABAE] text-white"
                        : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] hover:bg-[#E5DDD0] dark:hover:bg-[#303841]",
                    ].join(" ")}
                  >
                    :{String(m).padStart(2, "0")}
                  </button>
                );
              })}
            </div>
            {/* Direct numeric minute input for exact :07 / :42 */}
            <input
              type="number"
              min={0}
              max={59}
              aria-label="Exact minute"
              value={exactMinInput}
              onChange={e => {
                const raw = e.target.value;
                setExactMinInput(raw);
                const parsed = Number(raw);
                if (raw !== "" && !isNaN(parsed) && parsed >= 0 && parsed <= 59) {
                  setMinute(parsed);
                  onChange(toTime24(hour12, parsed, period));
                }
              }}
              onBlur={() => setExactMinInput(String(minute).padStart(2, "0"))}
              placeholder=":00"
              className="w-full rounded-full px-2 py-1 text-center text-[11px] font-semibold tabular-nums bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
            />
          </div>

          {/* Period AM / PM */}
          <div className="space-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-center text-[#5B6570] dark:text-[#9AA5B1]">
              Period
            </p>
            <div className="space-y-1.5 pt-1">
              {(["AM", "PM"] as const).map(p => {
                const active = period === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyTime(hour12, minute, p)}
                    className={[
                      "w-full py-2.5 rounded-full text-xs font-bold transition-colors border",
                      active
                        ? "bg-[#FF5722] border-[#FF5722] text-white"
                        : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                    ].join(" ")}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-3 pt-2.5 border-t border-[var(--divider)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSetNow}
              className="px-3 py-1 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/28 transition-colors"
            >
              Now
            </button>
            {clearable && value && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="px-2.5 py-1 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#FF5722] transition-colors"
              >
                Clear
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!value) onChange(toTime24(hour12, minute, period));
              setOpen(false);
            }}
            className="px-4 py-1 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className={className}>
      {label && (
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
          {label}
        </p>
      )}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen(o => !o);
        }}
        className={[
          "w-full flex items-center justify-between gap-2 text-left border border-[var(--divider)] transition-all duration-150 outline-none",
          "bg-[#F7F3EC] dark:bg-[#26303D] hover:border-[#76ABAE]/70 focus:border-[#76ABAE]",
          compact ? "rounded-full px-3 py-1.5 text-xs font-semibold" : "rounded-xl px-3.5 py-2.5 text-sm",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        ].join(" ")}
      >
        <span
          className={[
            "truncate tabular-nums",
            formatted
              ? "text-[#303841] dark:text-[#EFE8DD]"
              : "text-[#5B6570]/70 dark:text-[#9AA5B1]/70",
          ].join(" ")}
        >
          {formatted || placeholder}
        </span>
        <Clock
          size={compact ? 12 : 14}
          className="text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0"
        />
      </button>

      {typeof document !== "undefined" && popoverNode ? createPortal(popoverNode, document.body) : popoverNode}
    </div>
  );
}
