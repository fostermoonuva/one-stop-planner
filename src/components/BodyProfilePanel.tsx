import { useState, useMemo, useEffect } from "react";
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

const NO_SPINNER =
  "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";

const FIELD_CLS =
  `w-full rounded-lg px-3 py-2 text-sm font-medium tabular-nums outline-none border transition-colors ` +
  `bg-white text-[#1C2421] border-[#D6CEC2] focus:border-[#76ABAE] ` +
  `dark:bg-[#141A22] dark:text-[#F3F4F6] dark:border-white/15 dark:focus:border-[#76ABAE] caret-[var(--accent-primary)] ${NO_SPINNER}`;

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

  const parsedHeight = cmToFtIn(profile.heightCm);

  // Raw string drafts so users can freely backspace and type without snapping back to 0
  const [ageDraft, setAgeDraft] = useState(String(profile.age));
  const [ftDraft, setFtDraft] = useState(String(parsedHeight.ft));
  const [inDraft, setInDraft] = useState(String(parsedHeight.inches));
  const [cmDraft, setCmDraft] = useState(String(Math.round(profile.heightCm)));
  const [goalWtDraft, setGoalWtDraft] = useState(String(profile.goalWeightLbs));

  useEffect(() => { setAgeDraft(String(profile.age)); }, [profile.age]);
  useEffect(() => { setGoalWtDraft(String(profile.goalWeightLbs)); }, [profile.goalWeightLbs]);
  useEffect(() => {
    const h = cmToFtIn(profile.heightCm);
    setFtDraft(String(h.ft));
    setInDraft(String(h.inches));
    setCmDraft(String(Math.round(profile.heightCm)));
  }, [profile.heightCm]);

  const usedWeightLbs = useMemo(
    () => latestWeightInLbs(weightLogs, fallbackWeightLbs),
    [weightLogs, fallbackWeightLbs]
  );

  const targets = useMemo(
    () => computeTdeeAndTargets(profile, usedWeightLbs),
    [profile, usedWeightLbs]
  );

  const update = (patch: Partial<BodyProfile>) => {
    onChangeProfile({ ...profile, ...patch });
  };

  const commitAge = () => {
    const num = Number(ageDraft);
    const clamped = Number.isFinite(num) && num > 0 ? Math.max(13, Math.min(110, Math.round(num))) : profile.age;
    setAgeDraft(String(clamped));
    if (clamped !== profile.age) update({ age: clamped });
  };

  const commitImperialHeight = () => {
    const rawFt = Number(ftDraft);
    const rawIn = Number(inDraft);
    const clampedFt = Number.isFinite(rawFt) && rawFt > 0 ? Math.max(3, Math.min(8, Math.round(rawFt))) : parsedHeight.ft;
    const clampedIn = Number.isFinite(rawIn) ? Math.max(0, Math.min(11, Math.round(rawIn))) : parsedHeight.inches;
    setFtDraft(String(clampedFt));
    setInDraft(String(clampedIn));
    update({ heightCm: ftInToCm(clampedFt, clampedIn) });
  };

  const commitCmHeight = () => {
    const raw = Number(cmDraft);
    const clamped = Number.isFinite(raw) && raw > 0 ? Math.max(100, Math.min(240, Math.round(raw))) : Math.round(profile.heightCm);
    setCmDraft(String(clamped));
    update({ heightCm: clamped });
  };

  const commitGoalWeight = () => {
    const raw = Number(goalWtDraft);
    const clamped = Number.isFinite(raw) && raw > 0 ? Math.max(60, Math.min(500, Number(raw.toFixed(1)))) : profile.goalWeightLbs;
    setGoalWtDraft(String(clamped));
    if (clamped !== profile.goalWeightLbs) update({ goalWeightLbs: clamped });
  };

  const handleApply = () => {
    if (!onApplyToMacroGoals || !nutritionGoals) return;
    const next = buildNutritionGoalsFromTargets(targets, nutritionGoals);
    onApplyToMacroGoals(next);
    setApplied(true);
    window.setTimeout(() => setApplied(false), 2000);
  };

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
            Body Profile &amp; Daily Targets
          </span>
          {!expanded && (
            <span className="hidden sm:inline text-[11px] font-bold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
              · {targets.tdee} / {targets.targetCalories} kcal
            </span>
          )}
        </div>
        {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {expanded && (
        <div className="pt-4 space-y-4">
          {/* Clean 2-Column Aligned Form Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            {/* Row 1: Age | Sex */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Age
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={ageDraft}
                onChange={e => setAgeDraft(e.target.value)}
                onBlur={commitAge}
                placeholder="25"
                className={FIELD_CLS}
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Sex
              </label>
              <select
                value={profile.sex}
                onChange={e => update({ sex: e.target.value as "male" | "female" })}
                className={FIELD_CLS}
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </div>

            {/* Row 2: Height | Goal Weight */}
            {unitPref === "kg" ? (
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                  Height (cm)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={cmDraft}
                    onChange={e => setCmDraft(e.target.value)}
                    onBlur={commitCmHeight}
                    placeholder="178"
                    className={`${FIELD_CLS} pr-10`}
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                    cm
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                  Height
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={ftDraft}
                      onChange={e => setFtDraft(e.target.value)}
                      onBlur={commitImperialHeight}
                      placeholder="5"
                      aria-label="Height feet"
                      className={`${FIELD_CLS} pr-8`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                      ft
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      inputMode="numeric"
                      value={inDraft}
                      onChange={e => setInDraft(e.target.value)}
                      onBlur={commitImperialHeight}
                      placeholder="10"
                      aria-label="Height inches"
                      className={`${FIELD_CLS} pr-8`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                      in
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Goal Weight (lbs)
              </label>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  value={goalWtDraft}
                  onChange={e => setGoalWtDraft(e.target.value)}
                  onBlur={commitGoalWeight}
                  placeholder="170"
                  className={`${FIELD_CLS} pr-10`}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                  lbs
                </span>
              </div>
            </div>

            {/* Row 3: Activity Level | Goal Mode */}
            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Activity Level
              </label>
              <select
                value={profile.activityLevel}
                onChange={e => update({ activityLevel: e.target.value as ActivityLevel })}
                className={FIELD_CLS}
              >
                {(Object.keys(ACTIVITY_META) as ActivityLevel[]).map(lvl => (
                  <option key={lvl} value={lvl}>
                    {ACTIVITY_META[lvl].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Goal Mode
              </label>
              <select
                value={profile.goalMode}
                onChange={e => {
                  const nextMode = e.target.value as GoalMode;
                  update({
                    goalMode: nextMode,
                    weeklyPaceLbs: nextMode === "cut" ? -0.75 : nextMode === "lean_bulk" ? 0.5 : 0,
                  });
                }}
                className={FIELD_CLS}
              >
                <option value="cut">Cut (Deficit)</option>
                <option value="maintain">Maintain</option>
                <option value="lean_bulk">Lean Bulk (Surplus)</option>
              </select>
            </div>

            {/* Row 4: Weekly Pace */}
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1.5">
                Weekly Pace (lbs/wk)
              </label>
              <select
                value={String(profile.goalMode === "maintain" ? 0 : profile.weeklyPaceLbs)}
                disabled={profile.goalMode === "maintain"}
                onChange={e => update({ weeklyPaceLbs: Number(e.target.value) })}
                className={`${FIELD_CLS} disabled:opacity-50`}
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
            <span>Enable 14-day adaptive calorie loop (auto-estimates True TDEE)</span>
            <input
              type="checkbox"
              checked={profile.adaptiveEnabled}
              onChange={e => update({ adaptiveEnabled: e.target.checked })}
              className="accent-[#76ABAE] w-4 h-4 cursor-pointer flex-shrink-0"
            />
          </label>

          {/* Clean 2-Tier Readout (No Overlap) */}
          <div className="py-3.5 border-y border-[var(--divider)] space-y-3 tabular-nums">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Maintenance (TDEE)
                </p>
                <p className="text-xl font-bold text-[#303841] dark:text-[#EFE8DD] mt-0.5">
                  {targets.tdee} <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">kcal</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Daily Target
                </p>
                <p className="text-xl font-bold text-[var(--accent-tint-fg)] mt-0.5">
                  {targets.targetCalories} <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">kcal</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2.5 border-t border-[var(--divider)]">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Protein
                </p>
                <p className="text-base font-bold text-[#5B8DEF]">{targets.protein}g</p>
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
              From {targets.usedWeightLbs} lbs · BMR {targets.bmr} kcal ·{" "}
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white active:scale-[0.97] transition-all"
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
