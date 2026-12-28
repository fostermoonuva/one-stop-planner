import { useState } from "react";
import { createPortal } from "react-dom";
import { Clock, X } from "lucide-react";
import type { CalEvent, CalTask } from "../app/App";
import { findDailyWindows } from "../lib/insightsEngine";
import { CustomTimePicker } from "./ui/CustomTimePicker";

function minToHHMM(m: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, m));
  const h = Math.floor(clamped / 60);
  const min = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const DURATIONS = [15, 30, 45, 60];

export function TimeBlockPopover({
  task,
  dateStr,
  calEvents,
  onConfirm,
  onClose,
}: {
  task: CalTask;
  dateStr: string;
  calEvents: CalEvent[];
  onConfirm: (dueTime: string, durationMinutes: number) => void;
  onClose: () => void;
}) {
  const windows = findDailyWindows(calEvents, dateStr);
  const suggested = windows.openGaps.filter(g => g.durationMin >= 15).slice(0, 3);
  const [customTime, setCustomTime] = useState(
    suggested[0] ? minToHHMM(suggested[0].startMin) : "10:00"
  );
  const [durationMin, setDurationMin] = useState<number>(task.durationMinutes ?? 30);

  const node = (
    <div
      className="fixed inset-0 z-[105] flex items-end sm:items-center justify-center p-3 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] p-5 space-y-4 shadow-2xl animate-modal-pop"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock size={15} className="text-[#76ABAE] flex-shrink-0" />
            <h3 className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
              Time-block: {task.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
          >
            <X size={12} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        {suggested.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Suggested Open Gaps
            </p>
            <div className="flex flex-col gap-1.5">
              {suggested.map((gap, i) => {
                const startHHMM = minToHHMM(gap.startMin);
                const chosenDur = Math.min(durationMin, Math.max(15, gap.durationMin));
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      onConfirm(startHHMM, chosenDur);
                      onClose();
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] hover:border-[#76ABAE] flex items-center justify-between text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] transition-colors"
                  >
                    <span className="tabular-nums">{gap.label}</span>
                    <span className="text-[10px] text-[#76ABAE]">{chosenDur}m</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[var(--divider)] space-y-3">
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Duration
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {DURATIONS.map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDurationMin(d)}
                  className={`py-1.5 rounded-full text-xs font-bold tabular-nums border ${
                    durationMin === d
                      ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {d}m
                </button>
              ))}
            </div>
          </div>

          <CustomTimePicker label="Custom Start Time" value={customTime} onChange={setCustomTime} />

          <button
            type="button"
            onClick={() => {
              onConfirm(customTime, durationMin);
              onClose();
            }}
            className="w-full py-2.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-bold"
          >
            Place on Schedule
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(node, document.body) : node;
}
