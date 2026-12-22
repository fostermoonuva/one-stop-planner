import { useState, useMemo } from "react";
import { Calculator, Check, ChevronDown, ChevronUp } from "lucide-react";
import {
  ACTIVITY_META,
  buildNutritionGoalsFromTargets,
  cmToFtIn,
  computeTdeeAndTargets,
  ftInToCm,
  latestWeightInLbs,
  type ActivityLevel,
  type BodyProfile,
  type GoalMode,
} from "../lib/nutritionEngine";
import type { WeightLog } from "../lib/healthTypes";
import type { NutritionGoals } from "../data/commonFoods";

export interface BodyProfilePanelProps {
  profile: BodyProfile;
  onChangeProfile: (next: BodyProfile) => void;
  weightLogs: WeightLog[];
  fallbackWeightLbs?: number | null;
  nutritionGoals?: NutritionGoals;
  onApplyToMacroGoals?: (nextGoals: NutritionGoals) => void;
  defaultExpanded?: boolean;
  unitPref?: "lbs" | "kg";
}

export function BodyProfilePanel({
  profile,
  onChangeProfile,
  weightLogs,
  fallbackWeightLbs,
  nutritionGoals,
  onApplyToMacroGoals,
  defaultExpanded = false,
  unitPref = "lbs",
}: BodyProfilePanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [applied, setApplied] = useState(false);

  const usedWeightLbs = useMemo(
    () => latestWeightInLbs(weightLogs, fallbackWeightLbs),
    [weightLogs, fallbackWeightLbs]
  );

  const targets = useMemo(
    () => computeTdeeAndTargets(profile, usedWeightLbs),
    [profile, usedWeightLbs]
  );

  const { ft, inches } = cmToFtIn(profile.heightCm);

  const update = (patch: Partial<BodyProfile>) => {
    onChangeProfile({ ...profile, ...patch });
  };

  const handleApply = () => {
    if (!onApplyToMacroGoals || !nutritionGoals) return;
    const next = buildNutritionGoalsFromTargets(targets, nutritionGoals);
    onApplyToMacroGoals(next);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 2000);
  };

  const inputCls =
    "w-full rounded-xl px-3 py-2 text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE] tabular-nums";

  return (
    <div className="border-y border-[var(--divider)] py-3">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Calculator size={14} className="text-[#76ABAE] flex-shrink-0" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] truncate">
            Body Profile &amp; TDEE Engine
          </span>
          <span className="hidden sm:inline text-[11px] font-bold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
            · Est. TDEE {targets.tdee} kcal · Target {targets.targetCalories} kcal
          </span>
        </div>
        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {expanded && (
        <div className="pt-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Age */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Age
              </p>
              <input
                type="number"
                min={13}
                max={110}
                value={profile.age}
                onChange={e => update({ age: Math.max(13, Math.min(110, Number(e.target.value) || 25)) })}
                className={inputCls}
              />
            </div>

            {/* Sex */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Sex
              </p>
              <select
                value={profile.sex}
                onChange={e => update({ sex: e.target.value as "male" | "female" })}
                className={inputCls}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>

            {/* Height */}
            {unitPref === "kg" ? (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                  Height (cm)
                </p>
                <input
                  type="number"
                  min={100}
                  max={240}
                  value={Math.round(profile.heightCm)}
                  onChange={e => update({ heightCm: Math.max(100, Math.min(240, Number(e.target.value) || 175)) })}
                  className={inputCls}
                />
              </div>
            ) : (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                  Height (ft / in)
                </p>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={3}
                    max={8}
                    value={ft}
                    onChange={e => update({ heightCm: ftInToCm(Number(e.target.value) || 5, inches) })}
                    className={inputCls}
                    aria-label="Height feet"
                  />
                  <input
                    type="number"
                    min={0}
                    max={11}
                    value={inches}
                    onChange={e => update({ heightCm: ftInToCm(ft, Number(e.target.value) || 0) })}
                    className={inputCls}
                    aria-label="Height inches"
                  />
                </div>
              </div>
            )}

            {/* Goal Weight */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Goal Weight (lbs)
              </p>
              <input
                type="number"
                min={60}
                max={500}
                value={profile.goalWeightLbs}
                onChange={e => update({ goalWeightLbs: Math.max(60, Number(e.target.value) || 165) })}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Activity Level */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Activity Level
              </p>
              <select
                value={profile.activityLevel}
                onChange={e => update({ activityLevel: e.target.value as ActivityLevel })}
                className={inputCls}
              >
                {(Object.keys(ACTIVITY_META) as ActivityLevel[]).map(lvl => (
                  <option key={lvl} value={lvl}>
                    {ACTIVITY_META[lvl].label} — {ACTIVITY_META[lvl].hint}
                  </option>
                ))}
              </select>
            </div>

            {/* Goal Mode */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Goal Mode
              </p>
              <select
                value={profile.goalMode}
                onChange={e => {
                  const nextMode = e.target.value as GoalMode;
                  update({
                    goalMode: nextMode,
                    weeklyPaceLbs: nextMode === "cut" ? -0.75 : nextMode === "lean_bulk" ? 0.5 : 0,
                  });
                }}
                className={inputCls}
              >
                <option value="cut">Cut (Deficit)</option>
                <option value="maintain">Maintain</option>
                <option value="lean_bulk">Lean Bulk (Surplus)</option>
              </select>
            </div>

            {/* Weekly Pace */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                Weekly Pace (lbs/wk)
              </p>
              <select
                value={String(profile.goalMode === "maintain" ? 0 : profile.weeklyPaceLbs)}
                disabled={profile.goalMode === "maintain"}
                onChange={e => update({ weeklyPaceLbs: Number(e.target.value) })}
                className={`${inputCls} disabled:opacity-50`}
              >
                <option value="-1.5">-1.5 lb/wk (aggressive cut)</option>
                <option value="-1">-1.0 lb/wk (-500 kcal/day)</option>
                <option value="-0.75">-0.75 lb/wk (-375 kcal/day)</option>
                <option value="-0.5">-0.5 lb/wk (-250 kcal/day)</option>
                <option value="0">0 lb/wk (maintain)</option>
                <option value="0.25">+0.25 lb/wk (+125 kcal/day)</option>
                <option value="0.5">+0.5 lb/wk (+250 kcal/day)</option>
              </select>
            </div>
          </div>

          {/* Adaptive Toggle */}
          <label className="flex items-center justify-between gap-3 cursor-pointer text-xs text-[#303841] dark:text-[#EFE8DD]">
            <span>Enable 14-day adaptive calorie loop (auto-estimates True TDEE from weight trend)</span>
            <input
              type="checkbox"
              checked={profile.adaptiveEnabled}
              onChange={e => update({ adaptiveEnabled: e.target.checked })}
              className="accent-[#76ABAE] w-4 h-4 cursor-pointer"
            />
          </label>

          {/* Computed Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 py-3 border-y border-[var(--divider)] tabular-nums">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Maintenance
              </p>
              <p className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">{targets.tdee}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Target
              </p>
              <p className="text-base font-bold text-[#FF5722]">{targets.targetCalories}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Protein
              </p>
              <p className="text-base font-bold text-[#E67E5A]">{targets.protein}g</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Carbs
              </p>
              <p className="text-base font-bold text-[#D99B43]">{targets.carbs}g</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Fat
              </p>
              <p className="text-base font-bold text-[#76ABAE]">{targets.fat}g</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
              Calculated from {targets.usedWeightLbs} lbs · BMR {targets.bmr} kcal ·{" "}
              {targets.dailyDeficit > 0
                ? `${targets.dailyDeficit} kcal/day deficit`
                : targets.dailyDeficit < 0
                ? `${Math.abs(targets.dailyDeficit)} kcal/day surplus`
                : "Maintenance"}
            </p>
            {onApplyToMacroGoals && nutritionGoals && (
              <button
                type="button"
                onClick={handleApply}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white active:scale-[0.97] transition-all"
              >
                {applied ? (
                  <>
                    <Check size={13} /> Applied to Daily Goals
                  </>
                ) : (
                  "Apply to Daily Macro Goals"
                )}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
