import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Calendar,
  Command,
  Droplets,
  Dumbbell,
  Heart,
  ScanBarcode,
  Utensils,
  Wallet,
  X,
  Check,
} from "lucide-react";
import type { Category } from "./BudgetView";
import { parseQuickCapture, type ParsedQuickCapture } from "../lib/quickCaptureParser";

export interface MobileQuickLogSheetProps {
  categories: Category[];
  onQuickCaptureConfirm: (parsed: ParsedQuickCapture) => void;
  onLogMeal: () => void;
  onScanBarcode: () => void;
  onLogExpense: () => void;
  onStartWorkout: () => void;
  onAddEventOrTask: () => void;
  onQuickWater: () => void;
  onOpenHealth: () => void;
  onClose: () => void;
}

export function MobileQuickLogSheet({
  categories,
  onQuickCaptureConfirm,
  onLogMeal,
  onScanBarcode,
  onLogExpense,
  onStartWorkout,
  onAddEventOrTask,
  onQuickWater,
  onOpenHealth,
  onClose,
}: MobileQuickLogSheetProps) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseQuickCapture(text, categories), [text, categories]);

  const submitQuickCapture = () => {
    if (!parsed) return;
    onQuickCaptureConfirm(parsed);
    onClose();
  };

  const actions = [
    {
      id: "meal",
      label: "Log Meal",
      sub: "Search or describe",
      Icon: Utensils,
      color: "#5B8DEF",
      onClick: () => {
        onClose();
        onLogMeal();
      },
    },
    {
      id: "barcode",
      label: "Scan Barcode",
      sub: "Instant food lookup",
      Icon: ScanBarcode,
      color: "#D99B43",
      onClick: () => {
        onClose();
        onScanBarcode();
      },
    },
    {
      id: "expense",
      label: "Log Expense",
      sub: "Open Budget entry",
      Icon: Wallet,
      color: "#76ABAE",
      onClick: () => {
        onClose();
        onLogExpense();
      },
    },
    {
      id: "workout",
      label: "Workout",
      sub: "Start or log session",
      Icon: Dumbbell,
      color: "#3B6FD8",
      onClick: () => {
        onClose();
        onStartWorkout();
      },
    },
    {
      id: "event",
      label: "Event / Task",
      sub: "Schedule your day",
      Icon: Calendar,
      color: "#4D6D82",
      onClick: () => {
        onClose();
        onAddEventOrTask();
      },
    },
    {
      id: "checkin",
      label: "Quick Check-In",
      sub: "Sleep, mood & vitals",
      Icon: Heart,
      color: "#7B6D8D",
      onClick: () => {
        onClose();
        onOpenHealth();
      },
    },
  ];

  const intentMeta = parsed
    ? parsed.intent === "expense"
      ? { label: "Expense", color: "#3B6FD8", Icon: Wallet }
      : parsed.intent === "event"
      ? { label: "Event", color: "#4D6D82", Icon: Calendar }
      : parsed.intent === "food"
      ? { label: "Food", color: "#5B8DEF", Icon: Utensils }
      : { label: "Task", color: "#76ABAE", Icon: Check }
    : null;

  const sheet = (
    <div
      className="md:hidden fixed inset-0 z-[115] flex items-end bg-black/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full rounded-t-3xl bg-[#EFE8DD] dark:bg-[#1B222C] border-t border-[var(--divider)] shadow-2xl animate-sheet-up max-h-[88dvh] overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]"
        onClick={e => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3 border-b border-[var(--divider)]">
          <div>
            <h2 className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">Quick Log</h2>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
              Type naturally or tap an action
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick log"
            className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-95 transition-transform"
          >
            <X size={16} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Smart Quick-Capture Input */}
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] focus-within:border-[var(--accent-primary)]">
              <Command size={16} className="text-[var(--accent-tint-fg)] flex-shrink-0" />
              <input
                type="text"
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter" && parsed) {
                    e.preventDefault();
                    submitQuickCapture();
                  }
                }}
                placeholder='e.g. "Chipotle $14 food" or "Dentist Fri 2pm"'
                style={{ caretColor: "#3B6FD8" }}
                className="flex-1 bg-transparent text-base text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/65 dark:placeholder:text-[#9AA5B1]/65 outline-none"
              />
              {parsed && (
                <button
                  type="button"
                  onClick={submitQuickCapture}
                  className="px-3 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white flex-shrink-0 active:scale-95 transition-transform"
                >
                  Log
                </button>
              )}
            </div>

            {parsed && intentMeta && (
              <button
                type="button"
                onClick={submitQuickCapture}
                className="w-full p-2.5 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex items-center gap-2.5 text-left active:scale-[0.99] transition-transform"
              >
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: `${intentMeta.color}22`, color: intentMeta.color }}
                >
                  <intentMeta.Icon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: intentMeta.color }}>
                    {intentMeta.label} Preview
                  </p>
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate tabular-nums">
                    {parsed.intent === "expense" &&
                      `${parsed.description} · $${parsed.amount?.toFixed(2)} · ${parsed.categoryLabel}`}
                    {parsed.intent === "event" &&
                      `${parsed.title} · ${parsed.dateStr} · ${parsed.startTime}–${parsed.endTime}`}
                    {parsed.intent === "task" && `${parsed.title} · Due ${parsed.dateStr}`}
                    {parsed.intent === "food" && `Search: "${parsed.foodQuery}"`}
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* 2x3 Large Tap-Target Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            {actions.map(({ id, label, sub, Icon, color, onClick }) => (
              <button
                key={id}
                type="button"
                onClick={onClick}
                className="min-h-[72px] p-3.5 rounded-2xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex items-center gap-3 text-left active:scale-[0.97] transition-all duration-150"
              >
                <span
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: `${color}1F`, color }}
                >
                  <Icon size={18} strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#303841] dark:text-[#EFE8DD] leading-tight">
                    {label}
                  </p>
                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] leading-tight mt-0.5 truncate">
                    {sub}
                  </p>
                </div>
              </button>
            ))}
          </div>

          {/* 1-Tap Water Strip */}
          <button
            type="button"
            onClick={() => {
              onQuickWater();
              onClose();
            }}
            className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#76ABAE]/15 border border-[#76ABAE]/35 flex items-center justify-center gap-2 text-xs font-bold text-[#4D6D82] dark:text-[#76ABAE] active:scale-[0.98] transition-transform"
          >
            <Droplets size={15} />
            +1 Cup of Water
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(sheet, document.body) : null;
}
