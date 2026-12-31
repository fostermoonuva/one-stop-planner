import { useState, useMemo } from "react";
import { Moon, Plus, Minus, X, Edit3 } from "lucide-react";
import { addDays, dKey, DS, uid, todayDate } from "../app/App";
import { SLEEP_QUALITY_LABELS, type SleepLog } from "../lib/healthTypes";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { ModalPortal } from "./ModalPortal";

const TARGET_SLEEP_HOURS = 7.5;

export function SleepSection({
  sleepLogs,
  onSaveSleepLog,
}: {
  sleepLogs: SleepLog[];
  onSaveSleepLog: (log: SleepLog) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [draftDate, setDraftDate] = useState(dKey(todayDate()));
  const [draftHours, setDraftHours] = useState(7.5);
  const [draftQuality, setDraftQuality] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [draftNotes, setDraftNotes] = useState("");

  const today = todayDate();
  const last7Days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)),
    [dKey(today)]
  );

  const byDate = useMemo(() => {
    const m = new Map<string, SleepLog>();
    for (const l of sleepLogs) m.set(l.date, l);
    return m;
  }, [sleepLogs]);

  const last7Logged = useMemo(
    () =>
      last7Days
        .map(d => byDate.get(dKey(d)))
        .filter((x): x is SleepLog => Boolean(x)),
    [last7Days, byDate]
  );

  const latestLog = useMemo(() => {
    const todayLog = byDate.get(dKey(today));
    if (todayLog) return todayLog;
    if (sleepLogs.length === 0) return null;
    return [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [sleepLogs, byDate, today]);

  const avg7 = useMemo(() => {
    if (last7Logged.length === 0) return null;
    const sum = last7Logged.reduce((s, l) => s + l.hours, 0);
    return Number((sum / last7Logged.length).toFixed(1));
  }, [last7Logged]);

  const openEditor = (dateStr: string) => {
    const existing = byDate.get(dateStr);
    setDraftDate(dateStr);
    setDraftHours(existing?.hours ?? 7.5);
    setDraftQuality(existing?.quality ?? 4);
    setDraftNotes(existing?.notes ?? "");
    setModalOpen(true);
  };

  const handleSave = () => {
    const existing = byDate.get(draftDate);
    onSaveSleepLog({
      id: existing?.id ?? `sleep-${uid()}`,
      date: draftDate,
      hours: Math.max(0.5, Math.min(16, Number(draftHours.toFixed(1)))),
      quality: draftQuality,
      notes: draftNotes.trim() || undefined,
    });
    setModalOpen(false);
  };

  const maxDataHours = Math.max(0, ...last7Logged.map(l => l.hours));
  const yAxisMax = Math.max(10, Math.ceil(Math.max(maxDataHours, TARGET_SLEEP_HOURS) + 1));
  const targetLinePct = (TARGET_SLEEP_HOURS / yAxisMax) * 100;

  return (
    <section className="pt-4 mt-4 border-t border-[var(--divider)] space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Moon size={15} className="text-[#7B6D8D]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Sleep & Recovery
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEditor(dKey(today))}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
        >
          {byDate.has(dKey(today)) ? (
            <>
              <Edit3 size={11} className="text-[#76ABAE]" /> Edit Sleep
            </>
          ) : (
            <>
              <Plus size={12} className="text-[#76ABAE]" /> Log Sleep
            </>
          )}
        </button>
      </div>

      {/* Summary Row */}
      <div className="grid grid-cols-3 gap-3 py-3 border-y border-[var(--divider)]">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Last Night
          </p>
          <p className="text-lg font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
            {latestLog ? `${latestLog.hours}h` : "—"}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Quality
          </p>
          <p className="text-sm font-bold text-[#7B6D8D] mt-0.5">
            {latestLog ? `${latestLog.quality}/5 · ${SLEEP_QUALITY_LABELS[latestLog.quality]}` : "—"}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            7-Day Avg
          </p>
          <p
            className="text-lg font-bold tabular-nums"
            style={{
              color:
                avg7 === null
                  ? "#5B6570"
                  : avg7 >= 7
                  ? "#76ABAE"
                  : "#D99B43",
            }}
          >
            {avg7 !== null ? `${avg7}h` : "—"}
          </p>
        </div>
      </div>

      {/* 7-Day Bar Chart with Shared Plot-Area Target Line */}
      <div className="pt-2 space-y-1.5">
        {/* Shared Plot Area (bars + dashed target line share the exact same coordinate box) */}
        <div className="relative h-24 w-full">
          <div
            className="absolute left-0 right-0 border-t border-dashed border-[#76ABAE]/70 pointer-events-none z-10 flex justify-end"
            style={{ bottom: `${targetLinePct}%` }}
          >
            <span className="text-[9px] font-semibold text-[#76ABAE] bg-[var(--bg-primary)] px-1 -mt-2">
              {TARGET_SLEEP_HOURS}h target
            </span>
          </div>
          <div className="grid grid-cols-7 gap-2 h-full items-end">
            {last7Days.map(day => {
              const key = dKey(day);
              const log = byDate.get(key);
              const hPct = log ? Math.min(100, (log.hours / yAxisMax) * 100) : 0;
              const barColor = !log
                ? "transparent"
                : log.hours >= TARGET_SLEEP_HOURS
                ? "#76ABAE"
                : log.hours >= 6
                ? "#D99B43"
                : "#3B6FD8";
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => openEditor(key)}
                  title={log ? `${key}: ${log.hours}h (${SLEEP_QUALITY_LABELS[log.quality]})` : `${key}: Tap to log`}
                  className="relative w-full h-full flex items-end justify-center group"
                >
                  <div className="relative w-full max-w-[32px] h-full rounded-lg bg-[#303841]/8 dark:bg-[#EFE8DD]/8 flex items-end overflow-hidden group-hover:ring-1 group-hover:ring-[#76ABAE]">
                    {log && (
                      <div
                        className="w-full rounded-t-lg transition-all duration-300"
                        style={{ height: `${hPct}%`, backgroundColor: barColor }}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        {/* X-Axis Day Labels (outside plot area so target line never shifts) */}
        <div className="grid grid-cols-7 gap-2">
          {last7Days.map(day => (
            <span key={`lbl-${dKey(day)}`} className="text-center text-[10px] font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
              {DS[day.getDay()].slice(0, 2)}
            </span>
          ))}
        </div>
      </div>

      {/* Log / Edit Modal */}
      {modalOpen && (
        <ModalPortal onClose={() => setModalOpen(false)}>
          <div
            className="w-full md:max-w-sm rounded-2xl p-6 space-y-4 glass-modal"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">
                Log Sleep
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              >
                <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            <CustomDatePicker label="Date" value={draftDate} onChange={setDraftDate} />

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Hours Slept
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDraftHours(h => Math.max(1, Number((h - 0.5).toFixed(1))))}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                >
                  <Minus size={14} />
                </button>
                <span className="flex-1 text-center text-2xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                  {draftHours.toFixed(1)}h
                </span>
                <button
                  type="button"
                  onClick={() => setDraftHours(h => Math.min(14, Number((h + 0.5).toFixed(1))))}
                  className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Quality
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {([1, 2, 3, 4, 5] as const).map(q => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setDraftQuality(q)}
                    className={`py-2 rounded-full text-xs font-bold border transition-all ${
                      draftQuality === q
                        ? "bg-[#7B6D8D]/20 border-[#7B6D8D] text-[#7B6D8D]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-center text-[#5B6570] dark:text-[#9AA5B1]">
                {SLEEP_QUALITY_LABELS[draftQuality]}
              </p>
            </div>

            <input
              type="text"
              placeholder="Notes (optional)"
              value={draftNotes}
              onChange={e => setDraftNotes(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
            />

            <button
              type="button"
              onClick={handleSave}
              className="w-full py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-bold text-sm"
            >
              Save Sleep Log
            </button>
          </div>
        </ModalPortal>
      )}
    </section>
  );
}
