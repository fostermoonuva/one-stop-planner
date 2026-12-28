import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, Check, Command, Utensils, Wallet, X } from "lucide-react";
import type { Category } from "./BudgetView";
import { parseQuickCapture, type ParsedQuickCapture } from "../lib/quickCaptureParser";

export function QuickCaptureModal({
  categories,
  onConfirm,
  onClose,
}: {
  categories: Category[];
  onConfirm: (parsed: ParsedQuickCapture) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const parsed = useMemo(() => parseQuickCapture(text, categories), [text, categories]);

  const submit = () => {
    if (!parsed) return;
    onConfirm(parsed);
    onClose();
  };

  const intentMeta = parsed
    ? parsed.intent === "expense"
      ? { label: "Expense", color: "#3B6FD8", Icon: Wallet }
      : parsed.intent === "event"
      ? { label: "Event", color: "#4D6D82", Icon: Calendar }
      : parsed.intent === "food"
      ? { label: "Food Search", color: "#5B8DEF", Icon: Utensils }
      : { label: "Task", color: "#76ABAE", Icon: Check }
    : null;

  const modal = (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center pt-16 sm:pt-24 px-3 bg-black/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] shadow-2xl overflow-hidden animate-modal-pop"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--divider)]">
          <Command size={16} className="text-[var(--accent-tint-fg)] flex-shrink-0" />
          <input
            type="text"
            autoFocus
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && parsed) {
                e.preventDefault();
                submit();
              }
            }}
            placeholder='Try "Chipotle $14.50 food", "Dentist Fri 2pm", "todo: email advisor", or "log 2 cups cheerios"'
            style={{ caretColor: "#3B6FD8" }}
            className="flex-1 bg-transparent text-sm text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
          >
            <X size={12} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        <div className="px-4 py-3.5 space-y-3">
          {parsed && intentMeta ? (
            <div className="p-3 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: `${intentMeta.color}20`, color: intentMeta.color }}
                >
                  <intentMeta.Icon size={13} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: intentMeta.color }}>
                    {intentMeta.label} Preview
                  </p>
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate tabular-nums">
                    {parsed.intent === "expense" &&
                      `${parsed.description} · $${parsed.amount?.toFixed(2)} · ${parsed.categoryLabel}`}
                    {parsed.intent === "event" &&
                      `${parsed.title} · ${parsed.dateStr} · ${parsed.startTime}–${parsed.endTime}`}
                    {parsed.intent === "task" && `${parsed.title} · Due ${parsed.dateStr}`}
                    {parsed.intent === "food" && `Search Online: "${parsed.foodQuery}"`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={submit}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white flex-shrink-0"
              >
                Enter ↵
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
              <div className="px-3 py-2 rounded-xl border border-[var(--divider)]">
                <strong className="text-[var(--accent-tint-fg)]">Expense:</strong> Chipotle $14.50 food
              </div>
              <div className="px-3 py-2 rounded-xl border border-[var(--divider)]">
                <strong className="text-[#4D6D82]">Event:</strong> Dentist Fri 2pm
              </div>
              <div className="px-3 py-2 rounded-xl border border-[var(--divider)]">
                <strong className="text-[#76ABAE]">Task:</strong> todo: email advisor
              </div>
              <div className="px-3 py-2 rounded-xl border border-[var(--divider)]">
                <strong className="text-[#5B8DEF]">Food:</strong> log 2 cups oats
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modal, document.body) : modal;
}
