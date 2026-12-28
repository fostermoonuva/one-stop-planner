import { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

export interface CustomDatePickerProps {
  value: string; // YYYY-MM-DD or ""
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  clearable?: boolean;
  compact?: boolean;
  className?: string;
}

const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateStr(str: string): Date | null {
  if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  const [y, m, d] = str.split("-").map(Number);
  const parsed = new Date(y, m - 1, d, 0, 0, 0, 0);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatReadableDate(str: string): string {
  const d = parseDateStr(str);
  if (!d) return "";
  return `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function CustomDatePicker({
  value,
  onChange,
  label,
  placeholder = "Select date",
  min,
  max,
  disabled = false,
  clearable = false,
  compact = false,
  className = "",
}: CustomDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const parsed = parseDateStr(value) ?? new Date();
    return new Date(parsed.getFullYear(), parsed.getMonth(), 1);
  });
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    isMobile: boolean;
  }>({ top: 0, left: 0, isMobile: false });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parsed = parseDateStr(value);
    if (parsed) {
      setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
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
    const popW = 296;
    const popH = 340;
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

  const todayStr = toDateStr(new Date());
  const year = viewMonth.getFullYear();
  const month = viewMonth.getMonth();
  const firstDayDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: (number | null)[] = [
    ...Array(firstDayDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const isDisabledDay = (dateStr: string): boolean => {
    if (min && dateStr < min) return true;
    if (max && dateStr > max) return true;
    return false;
  };

  const selectDate = (dateStr: string) => {
    if (isDisabledDay(dateStr)) return;
    onChange(dateStr);
    setOpen(false);
  };

  const formatted = formatReadableDate(value);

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
            : { position: "fixed", top: coords.top, left: coords.left, width: 296 }
        }
        className={[
          "pointer-events-auto rounded-2xl border border-[var(--divider)] shadow-2xl p-4 select-none",
          "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]",
          coords.isMobile ? "w-full max-w-[320px] animate-modal-pop" : "animate-modal-pop",
        ].join(" ")}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-3 mb-2 border-b border-[var(--divider)]">
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month - 1, 1))}
            aria-label="Previous month"
            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.95] transition-all"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="text-xs font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
            {MONTHS_FULL[month]} {year}
          </span>
          <button
            type="button"
            onClick={() => setViewMonth(new Date(year, month + 1, 1))}
            aria-label="Next month"
            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.95] transition-all"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 mb-1">
          {WEEKDAYS.map(w => (
            <div
              key={w}
              className="text-center text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] py-1"
            >
              {w}
            </div>
          ))}
        </div>

        {/* Day Grid */}
        <div className="grid grid-cols-7 gap-1">
          {cells.map((dayNum, idx) => {
            if (!dayNum) return <div key={`empty-${idx}`} className="h-8" />;
            const dateStr = toDateStr(new Date(year, month, dayNum));
            const isSelected = dateStr === value;
            const isTod = dateStr === todayStr;
            const outOfRange = isDisabledDay(dateStr);

            return (
              <button
                key={dateStr}
                type="button"
                disabled={outOfRange}
                onClick={() => selectDate(dateStr)}
                className={[
                  "h-8 w-full rounded-full text-xs tabular-nums flex items-center justify-center transition-all",
                  outOfRange
                    ? "opacity-25 cursor-not-allowed line-through text-[#5B6570]/60 dark:text-[#9AA5B1]/50"
                    : isSelected
                    ? "bg-[var(--accent-primary)] text-white font-bold shadow-sm"
                    : isTod
                    ? "ring-1.5 ring-[#76ABAE] text-[#76ABAE] font-bold hover:bg-[#76ABAE]/15"
                    : "text-[#303841] dark:text-[#EFE8DD] font-medium hover:bg-[#F7F3EC] dark:hover:bg-[#26303D]",
                ].join(" ")}
              >
                {dayNum}
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="mt-3 pt-2.5 border-t border-[var(--divider)] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isDisabledDay(todayStr)}
            onClick={() => {
              const t = new Date();
              setViewMonth(new Date(t.getFullYear(), t.getMonth(), 1));
              selectDate(todayStr);
            }}
            className="px-3 py-1 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/28 disabled:opacity-35 transition-colors"
          >
            Today
          </button>

          {clearable && value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
              className="px-3 py-1 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)] transition-colors"
            >
              Clear
            </button>
          )}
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
        <CalendarIcon
          size={compact ? 12 : 14}
          className="text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0"
        />
      </button>

      {typeof document !== "undefined" && popoverNode ? createPortal(popoverNode, document.body) : popoverNode}
    </div>
  );
}
