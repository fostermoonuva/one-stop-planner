import { useState } from "react";
import { createPortal } from "react-dom";
import { X, Target, Sliders } from "lucide-react";
import {
  type NutritionGoals,
  type NutritionGoalMode,
  computePresetGoals,
} from "../data/commonFoods";

export interface MacroGoalsModalProps {
  goals: NutritionGoals;
  onSave: (next: NutritionGoals) => void;
  onClose: () => void;
}

const MODE_LABELS: { id: NutritionGoalMode; label: string; desc: string }[] = [
  { id: "cut",       label: "Cut",       desc: "35P / 38C / 27F" },
  { id: "maintain",  label: "Maintain",  desc: "30P / 43C / 27F" },
  { id: "lean_bulk", label: "Lean Bulk", desc: "28P / 48C / 24F" },
];

export function MacroGoalsModal({ goals, onSave, onClose }: MacroGoalsModalProps) {
  const [calories, setCalories] = useState(goals.calories);
  const [protein, setProtein] = useState(goals.protein);
  const [carbs, setCarbs] = useState(goals.carbs);
  const [fat, setFat] = useState(goals.fat);
  const [mode, setMode] = useState<NutritionGoalMode>(goals.mode ?? "maintain");
  const [countWorkoutBurnTowardGoal, setCountWorkoutBurnTowardGoal] = useState<boolean>(
    goals.countWorkoutBurnTowardGoal !== false
  );
  const [hydrationGoalCups, setHydrationGoalCups] = useState<number>(
    goals.hydrationGoalCups ?? 8
  );

  const [showHelper, setShowHelper] = useState(false);

  // Derive current calorie-split percentages from gram values
  const macroKcal = Math.max(1, protein * 4 + carbs * 4 + fat * 9);
  const pPct = Math.round(((protein * 4) / macroKcal) * 100);
  const cPct = Math.round(((carbs * 4) / macroKcal) * 100);
  const fPct = Math.max(0, 100 - pPct - cPct);

  const applyPreset = (nextMode: NutritionGoalMode, cal = calories) => {
    const preset = computePresetGoals(cal, nextMode);
    setMode(nextMode);
    setCalories(preset.calories);
    setProtein(preset.protein);
    setCarbs(preset.carbs);
    setFat(preset.fat);
  };

  const applySplitPct = (nextP: number, nextC: number, nextF: number) => {
    const sum = nextP + nextC + nextF || 100;
    const normP = nextP / sum;
    const normC = nextC / sum;
    const normF = nextF / sum;
    setMode("custom");
    setProtein(Math.round((calories * normP) / 4));
    setCarbs(Math.round((calories * normC) / 4));
    setFat(Math.round((calories * normF) / 9));
  };

  const handleSave = () => {
    onSave({
      calories: Math.max(800, Math.round(calories) || 2000),
      protein: Math.max(10, Math.round(protein) || 150),
      carbs: Math.max(0, Math.round(carbs) || 0),
      fat: Math.max(0, Math.round(fat) || 0),
      mode,
      countWorkoutBurnTowardGoal,
      hydrationGoalCups: Math.max(1, Math.min(30, Math.round(hydrationGoalCups) || 8)),
    });
    onClose();
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/50 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-2xl glass-modal flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-3.5 border-b border-[var(--divider)] flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-tint)]">
              <Target size={15} className="text-[var(--accent-tint-fg)]" />
            </span>
            <div>
              <h3 className="text-base font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
                Daily Macro Goals
              </h3>
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                Syncs across Nutrition, Home dashboard & Insights
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
            aria-label="Close"
          >
            <X size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5" style={{ scrollbarWidth: "none" }}>
          {/* Quick Goal Mode Presets */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Quick Goal Presets
              </p>
              <button
                type="button"
                onClick={() => setShowHelper(!showHelper)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#76ABAE] hover:underline"
              >
                <Sliders size={11} /> {showHelper ? "Hide Split Sliders" : "Split Sliders"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {MODE_LABELS.map(m => {
                const active = mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => applyPreset(m.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      active
                        ? "bg-[#76ABAE]/18 border-[#76ABAE]"
                        : "bg-[#EFE8DD]/60 dark:bg-[#1B222C] border-[var(--divider)] hover:border-[#76ABAE]"
                    }`}
                  >
                    <p className={`text-xs font-bold ${active ? "text-[#76ABAE]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                      {m.label}
                    </p>
                    <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                      {m.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Percentage-Split Sliders */}
          {showHelper && (
            <div className="p-3.5 rounded-2xl bg-[#EFE8DD]/70 dark:bg-[#1B222C] border border-[var(--divider)] space-y-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#5B6570] dark:text-[#9AA5B1] uppercase tracking-wider">
                  Calorie Split Helper
                </span>
                <span className="font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                  {pPct}% P · {cPct}% C · {fPct}% F
                </span>
              </div>
              <div className="space-y-2.5">
                {[
                  { label: "Protein (4 kcal/g)", pct: pPct, color: "#5B8DEF", onSlide: (v: number) => applySplitPct(v, cPct, Math.max(10, 100 - v - cPct)) },
                  { label: "Carbs (4 kcal/g)",   pct: cPct, color: "#D99B43", onSlide: (v: number) => applySplitPct(pPct, v, Math.max(10, 100 - pPct - v)) },
                  { label: "Fat (9 kcal/g)",     pct: fPct, color: "#76ABAE", onSlide: (v: number) => applySplitPct(pPct, Math.max(10, 100 - pPct - v), v) },
                ].map(sl => (
                  <div key={sl.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium" style={{ color: sl.color }}>{sl.label}</span>
                      <span className="font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">{sl.pct}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={65}
                      value={sl.pct}
                      onChange={e => sl.onSlide(Number(e.target.value))}
                      className="w-full accent-[#3B6FD8] cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direct Manual Target Inputs */}
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-tint-fg)]">
              Daily Calories (kcal)
            </p>
            <input
              type="number"
              min={800}
              step={50}
              value={calories || ""}
              onChange={e => {
                const nextCal = Number(e.target.value) || 0;
                setCalories(nextCal);
                if (mode !== "custom" && nextCal >= 800) {
                  applyPreset(mode, nextCal);
                }
              }}
              className="w-full rounded-xl px-4 py-3 text-base font-bold tabular-nums outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Protein (g)", val: protein, set: setProtein, color: "#5B8DEF", pct: pPct },
              { label: "Carbs (g)",   val: carbs,   set: setCarbs,   color: "#D99B43", pct: cPct },
              { label: "Fat (g)",     val: fat,     set: setFat,     color: "#76ABAE", pct: fPct },
            ].map(m => (
              <div key={m.label}>
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: m.color }}>
                    {m.label}
                  </p>
                  <span className="text-[10px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                    {m.pct}%
                  </span>
                </div>
                <input
                  type="number"
                  min={0}
                  value={m.val || ""}
                  onChange={e => {
                    setMode("custom");
                    m.set(Math.max(0, Number(e.target.value) || 0));
                  }}
                  className="w-full rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums text-center outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
                  style={{ outline: `1px solid ${m.color}30` }}
                />
              </div>
            ))}
          </div>

          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
            Macro sum: <strong>{macroKcal} kcal</strong> ({protein * 4}P + {carbs * 4}C + {fat * 9}F)
          </p>

          {/* Workout Burn Toggle */}
          <div className="pt-3 border-t border-[var(--divider)] flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                Count workout burn toward calorie target
              </p>
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                Uses Net Calories (Consumed − Burned) for Remaining
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={countWorkoutBurnTowardGoal}
              onClick={() => setCountWorkoutBurnTowardGoal(v => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full flex-shrink-0 transition-colors duration-200 ${
                countWorkoutBurnTowardGoal
                  ? "bg-[#76ABAE]"
                  : "bg-[#303841]/20 dark:bg-[#EFE8DD]/20"
              }`}
            >
              <span
                className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow transition-transform duration-200 ${
                  countWorkoutBurnTowardGoal ? "translate-x-[22px]" : "translate-x-[3px]"
                }`}
              />
            </button>
          </div>

          {/* Daily Hydration Goal */}
          <div className="pt-3 border-t border-[var(--divider)] flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                Daily Water Goal (cups)
              </p>
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                1 cup = 8 oz ({(hydrationGoalCups || 8) * 8} oz/day)
              </p>
            </div>
            <input
              type="number"
              min={1}
              max={30}
              value={hydrationGoalCups || ""}
              onChange={e => setHydrationGoalCups(Math.max(1, Number(e.target.value) || 1))}
              className="w-20 rounded-xl px-3 py-1.5 text-sm font-bold text-center tabular-nums outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--divider)] flex-shrink-0">
          <button
            type="button"
            onClick={handleSave}
            className="w-full py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all active:scale-[0.98]"
          >
            Save Nutrition Goals
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
