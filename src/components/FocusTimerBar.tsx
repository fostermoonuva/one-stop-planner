import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Timer, Check, X, ChevronDown, ChevronUp } from "lucide-react";

export interface FocusSessionTarget {
  kind: "task" | "goal";
  id: string;
  title: string;
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.35);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.7);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.75);
  } catch {
    // Muted-safe fallback
  }
}

const PRESETS = [15, 25, 45, 60];

export function FocusTimerBar({
  target,
  onMarkComplete,
  onClose,
}: {
  target: FocusSessionTarget;
  onMarkComplete: (target: FocusSessionTarget) => void;
  onClose: () => void;
}) {
  const [totalSec, setTotalSec] = useState(25 * 60);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [completedChimed, setCompletedChimed] = useState(false);
  const chimedRef = useRef(false);

  useEffect(() => {
    setTotalSec(25 * 60);
    setRemainingSec(25 * 60);
    setRunning(true);
    setCompletedChimed(false);
    chimedRef.current = false;
  }, [target.kind, target.id]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec(prev => {
        if (prev <= 1) {
          setRunning(false);
          if (!chimedRef.current) {
            chimedRef.current = true;
            setCompletedChimed(true);
            playGentleChime();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, "0");
  const secs = String(remainingSec % 60).padStart(2, "0");
  const pct = totalSec > 0 ? Math.min(100, ((totalSec - remainingSec) / totalSec) * 100) : 0;

  const setPreset = (m: number) => {
    setRunning(false);
    setCompletedChimed(false);
    chimedRef.current = false;
    setTotalSec(m * 60);
    setRemainingSec(m * 60);
  };

  return (
    <div className="fixed bottom-20 md:bottom-5 right-3 md:right-5 z-[95] w-[calc(100vw-1.5rem)] max-w-[330px] rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] shadow-2xl overflow-hidden animate-modal-pop">
      {/* Progress bar across top */}
      <div className="h-1 bg-[#303841]/10 dark:bg-[#EFE8DD]/10">
        <div
          className="h-full bg-[var(--accent-primary)] transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="px-4 py-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Timer size={14} className="text-[var(--accent-tint-fg)] flex-shrink-0" />
            <span className="text-xs font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
              {target.title}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              type="button"
              onClick={() => setCollapsed(c => !c)}
              className="w-6 h-6 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              aria-label={collapsed ? "Expand timer" : "Collapse timer"}
            >
              {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-6 h-6 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
              aria-label="Close focus timer"
            >
              <X size={13} />
            </button>
          </div>
        </div>

        {/* Countdown + Primary Controls */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-2xl font-bold font-mono tabular-nums text-[#303841] dark:text-[#EFE8DD]">
            {mins}:{secs}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRunning(r => !r)}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white active:scale-[0.94]"
              aria-label={running ? "Pause timer" : "Start timer"}
            >
              {running ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setRunning(false);
                setRemainingSec(totalSec);
                setCompletedChimed(false);
                chimedRef.current = false;
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
              aria-label="Reset timer"
            >
              <RotateCcw size={12} />
            </button>
            <button
              type="button"
              onClick={() => {
                setTotalSec(s => s + 300);
                setRemainingSec(s => s + 300);
                setCompletedChimed(false);
              }}
              className="px-2 h-8 rounded-full text-[11px] font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE]"
            >
              +5m
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[var(--divider)]">
            {PRESETS.map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`py-1 rounded-full text-[11px] font-bold tabular-nums border ${
                  totalSec === p * 60
                    ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                    : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                }`}
              >
                {p}m
              </button>
            ))}
          </div>
        )}

        {completedChimed && (
          <button
            type="button"
            onClick={() => {
              onMarkComplete(target);
              onClose();
            }}
            className="w-full py-2 rounded-full text-xs font-bold bg-[#76ABAE] text-white flex items-center justify-center gap-1.5 active:scale-[0.98]"
          >
            <Check size={13} /> Mark &quot;{target.title}&quot; Complete
          </button>
        )}
      </div>
    </div>
  );
}
