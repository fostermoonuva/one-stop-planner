import { useState, useEffect, useMemo, useRef, useCallback, type Dispatch, type SetStateAction } from "react";
import {
  Dumbbell,
  Activity,
  Sparkles,
  Trophy,
  Play,
  Pause,
  Check,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Timer,
  X,
  Lock,
  Calendar,
  Bell,
  BellOff,
} from "lucide-react";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { CustomTimePicker } from "./ui/CustomTimePicker";
import { ModalPortal } from "./ModalPortal";
import { estimateWorkoutCalories, resolveWorkoutCalories } from "../lib/calorieEstimator";
import type {
  CalWorkout,
  ActiveWO,
  WExercise,
  WSetType,
  CardioSessionData,
  StretchEntry,
  SportSessionData,
  WorkoutTemplate,
} from "../app/App";
import { dKey, t2m, m2d, fmtT, uid, MF } from "../app/App";
import {
  type WorkoutType,
  type LiftEquipment,
  type LiftLaterality,
  type MuscleGroup,
  type StretchTargetArea,
  type LibraryExercise,
  type LibraryStretch,
  type SportSessionType,
  SEED_LIFT_EXERCISES,
  SEED_STRETCHES,
  LIFT_EQUIPMENT_OPTIONS,
  CARDIO_ACTIVITIES,
  SPORT_OPTIONS,
  FEEL_SCORE_LABELS,
  getLiftVariationKey,
  formatLateralityLabel,
  formatCardioMetrics,
  slugifyExerciseName,
} from "../lib/exerciseLibrary";

export const WORKOUT_TYPE_META: Record<
  WorkoutType,
  { label: string; icon: React.ElementType; color: string; desc: string }
> = {
  lift:    { label: "Lift",    icon: Dumbbell, color: "#3B6FD8", desc: "Sets, reps, weight & rest timer" },
  cardio:  { label: "Cardio",  icon: Activity, color: "#76ABAE", desc: "Distance, floors, pace & RPE" },
  stretch: { label: "Stretch", icon: Sparkles, color: "#7B6D8D", desc: "Mobility feel score & holds" },
  sport:   { label: "Sport",   icon: Trophy,   color: "#D99B43", desc: "Match, pickup or practice" },
};

const MUSCLE_GROUPS: MuscleGroup[] = ["Chest", "Back", "Legs", "Shoulders", "Arms", "Core"];
const STRETCH_AREAS: StretchTargetArea[] = ["Hamstrings", "Hips", "Shoulders", "Back", "Calves", "Chest"];

// ─── Helper: Previous Lift Session Lookup ────────────────────────────────────

export function getPreviousLiftStats(
  calWorkouts: CalWorkout[],
  ex: { exerciseId?: string; name: string; equipment?: LiftEquipment; laterality?: LiftLaterality }
): { dateLabel: string; summary: string; topWeight: number; topReps: number } | null {
  const targetKey = getLiftVariationKey(ex);
  const sorted = [...calWorkouts]
    .filter(w => (w.workoutType ?? "lift") === "lift")
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.startTime.localeCompare(a.startTime)));

  for (const wo of sorted) {
    const match = wo.exercises.find(e => getLiftVariationKey(e) === targetKey);
    if (!match) continue;
    const doneSets = match.sets.filter(s => s.done || s.wt > 0 || s.reps > 0);
    if (doneSets.length === 0) continue;

    const bestSet = doneSets.reduce(
      (best, cur) => (cur.wt > best.wt || (cur.wt === best.wt && cur.reps > best.reps) ? cur : best),
      doneSets[0]
    );
    const dObj = new Date(wo.date + "T00:00:00");
    const dateLabel = `${MF[dObj.getMonth()].slice(0, 3)} ${dObj.getDate()}`;
    const summary = `${bestSet.wt} lb × ${bestSet.reps} · ${doneSets.length} set${doneSets.length === 1 ? "" : "s"}`;
    return { dateLabel, summary, topWeight: bestSet.wt, topReps: bestSet.reps };
  }
  return null;
}

// ─── Shared Workout Type Picker ──────────────────────────────────────────────

export function WorkoutTypeSelector({
  value,
  onChange,
  compact = false,
}: {
  value: WorkoutType;
  onChange: (t: WorkoutType) => void;
  compact?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {(Object.keys(WORKOUT_TYPE_META) as WorkoutType[]).map(type => {
        const meta = WORKOUT_TYPE_META[type];
        const Icon = meta.icon;
        const selected = value === type;
        return (
          <button
            key={type}
            type="button"
            onClick={() => onChange(type)}
            className={[
              "flex flex-col items-start rounded-2xl border text-left transition-all duration-150 active:scale-[0.97]",
              compact ? "p-2.5 gap-1" : "p-3.5 gap-1.5",
              selected
                ? "border-transparent"
                : "bg-[#EFE8DD]/60 dark:bg-[#1B222C] border-[var(--divider)] hover:border-[#76ABAE]",
            ].join(" ")}
            style={
              selected
                ? { backgroundColor: `${meta.color}20`, borderColor: meta.color }
                : undefined
            }
          >
            <div className="flex items-center gap-2">
              <Icon size={15} style={{ color: meta.color }} />
              <span
                className="text-xs font-bold"
                style={{ color: selected ? meta.color : undefined }}
              >
                {meta.label}
              </span>
            </div>
            {!compact && (
              <span className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] leading-snug">
                {meta.desc}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

// ─── 1. Lift Tracker (Shared by Active & Past Modes) ──────────────────────────

const REST_TIMER_STORAGE_KEY = "osp_active_rest_timer";

function playRestCompleteChime(): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.02);
    };
    playTone(587.33, 0, 0.22);
    playTone(880, 0.16, 0.35);
  } catch {
    /* ignore audio context errors */
  }
}

function fireRestCompleteNotification(): void {
  try {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const title = "Rest Timer Up";
    const opts: NotificationOptions = {
      body: "Time for your next set!",
      icon: "/Logo.jpeg?v=3",
      tag: "rest-timer",
    };
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then(reg =>
          reg.showNotification(title, {
            ...opts,
            renotify: true,
          } as NotificationOptions)
        )
        .catch(() => {
          try {
            new Notification(title, opts);
          } catch {
            /* ignore */
          }
        });
    } else {
      new Notification(title, opts);
    }
  } catch {
    /* ignore */
  }
}

function LiftTracker({
  exercises,
  onChange,
  onToggleSet,
  calWorkouts,
  customExercises,
  onCreateCustomExercise,
  isLive,
  darkSurface = false,
  onStartRestTimer,
}: {
  exercises: WExercise[];
  onChange: (next: WExercise[]) => void;
  onToggleSet?: (exId: string, setIndex: number) => void;
  calWorkouts: CalWorkout[];
  customExercises: LibraryExercise[];
  onCreateCustomExercise: (entry: LibraryExercise) => void;
  isLive: boolean;
  darkSurface?: boolean;
  onStartRestTimer?: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(exercises.length === 0);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<MuscleGroup | "All">("All");
  const [selectedEquipment, setSelectedEquipment] = useState<LiftEquipment>("Barbell");
  const [selectedLaterality, setSelectedLaterality] = useState<LiftLaterality>("both");
  const [newMuscleGroup, setNewMuscleGroup] = useState<MuscleGroup>("Chest");

  const combinedLibrary = useMemo(
    () => [...customExercises, ...SEED_LIFT_EXERCISES],
    [customExercises]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combinedLibrary.filter(item => {
      if (groupFilter !== "All" && item.muscleGroup !== groupFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.muscleGroup.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [combinedLibrary, groupFilter, search]);

  const exactMatchExists = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return combinedLibrary.some(item => item.name.toLowerCase() === q);
  }, [combinedLibrary, search]);

  const addLibraryExercise = (item: LibraryExercise, eq?: LiftEquipment, lat?: LiftLaterality) => {
    // Always initialize from the exercise's own defaultEquipment & defaultLaterality unless explicitly overridden
    const finalEq = eq ?? item.defaultEquipment;
    const finalLat = lat ?? item.defaultLaterality ?? "both";
    const newEx: WExercise = {
      id: uid(),
      exerciseId: item.id,
      name: item.name,
      muscleGroup: item.muscleGroup,
      equipment: finalEq,
      laterality: finalLat,
      sets: [{ wt: 0, reps: 0, done: !isLive }],
    };
    onChange([...exercises, newEx]);
    setSearch("");
    setPickerOpen(false);
  };

  const handleCreateAndAdd = () => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const mg = groupFilter === "All" ? newMuscleGroup : groupFilter;
    const entry: LibraryExercise = {
      id: `custom-${slugifyExerciseName(trimmed)}-${uid()}`,
      name: trimmed,
      muscleGroup: mg,
      defaultEquipment: selectedEquipment,
      defaultLaterality: selectedLaterality,
      isCustom: true,
    };
    onCreateCustomExercise(entry);
    addLibraryExercise(entry, selectedEquipment, selectedLaterality);
  };

  const addSet = (exId: string) =>
    onChange(
      exercises.map(ex => {
        if (ex.id !== exId) return ex;
        const prev = ex.sets[ex.sets.length - 1];
        return {
          ...ex,
          sets: [...ex.sets, { wt: prev?.wt ?? 0, reps: prev?.reps ?? 0, done: !isLive }],
        };
      })
    );

  const updateSet = (exId: string, si: number, field: "wt" | "reps", val: number) =>
    onChange(
      exercises.map(ex =>
        ex.id !== exId
          ? ex
          : { ...ex, sets: ex.sets.map((s, i) => (i !== si ? s : { ...s, [field]: val })) }
      )
    );

  const toggleSet = (exId: string, si: number) => {
    if (onToggleSet) {
      onToggleSet(exId, si);
      return;
    }
    const ex = exercises.find(e => e.id === exId);
    const isNowDone = !ex?.sets[si]?.done;
    onChange(
      exercises.map(e =>
        e.id !== exId
          ? e
          : { ...e, sets: e.sets.map((s, i) => (i !== si ? s : { ...s, done: !s.done })) }
      )
    );
    if (isLive && isNowDone) {
      onStartRestTimer?.();
    }
  };

  const deleteSet = (exId: string, si: number) =>
    onChange(
      exercises.map(ex =>
        ex.id !== exId ? ex : { ...ex, sets: ex.sets.filter((_, i) => i !== si) }
      )
    );

  const updateSetType = (exId: string, si: number) => {
    const types: WSetType[] = ["normal", "warmup", "dropset", "failure"];
    onChange(
      exercises.map(ex =>
        ex.id !== exId
          ? ex
          : {
              ...ex,
              sets: ex.sets.map((s, i) => {
                if (i !== si) return s;
                const nextType = types[(types.indexOf(s.type || "normal") + 1) % types.length];
                return { ...s, type: nextType };
              }),
            }
      )
    );
  };

  const updateExerciseMeta = (exId: string, patch: Partial<WExercise>) =>
    onChange(exercises.map(ex => (ex.id === exId ? { ...ex, ...patch } : ex)));

  const moveExercise = (idx: number, dir: number) => {
    const next = [...exercises];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const removeExercise = (exId: string) =>
    onChange(exercises.filter(ex => ex.id !== exId));

  const cardTextCls = darkSurface ? "text-[#EFE8DD]" : "text-[#303841] dark:text-[#EFE8DD]";
  const mutedTextCls = darkSurface ? "text-[#9AA5B1]" : "text-[#5B6570] dark:text-[#9AA5B1]";
  const subSurfaceCls = darkSurface
    ? "bg-[#26303D]/70 border-[var(--divider)]"
    : "bg-[#EFE8DD]/70 dark:bg-[#1B222C] border-[var(--divider)]";

  return (
    <div className="space-y-4">
      {/* Added Lift Exercises */}
      <div className="divide-y divide-[var(--divider)]">
        {exercises.map((ex, exIdx) => {
          const prevStats = getPreviousLiftStats(calWorkouts, ex);
          return (
            <div key={ex.id} className="py-4 first:pt-1 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`font-bold text-sm ${cardTextCls}`}>{ex.name}</p>
                    {ex.muscleGroup && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#76ABAE]/15 text-[#76ABAE]">
                        {ex.muscleGroup}
                      </span>
                    )}
                  </div>
                  {prevStats && (
                    <p className="text-[11px] font-medium text-[#76ABAE] tabular-nums mt-0.5">
                      Last ({prevStats.dateLabel}): {prevStats.summary}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => moveExercise(exIdx, -1)}
                    disabled={exIdx === 0}
                    className={`p-1 ${mutedTextCls} disabled:opacity-25`}
                    aria-label="Move exercise up"
                  >
                    <ChevronLeft size={15} className="rotate-90" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveExercise(exIdx, 1)}
                    disabled={exIdx === exercises.length - 1}
                    className={`p-1 ${mutedTextCls} disabled:opacity-25`}
                    aria-label="Move exercise down"
                  >
                    <ChevronRight size={15} className="rotate-90" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeExercise(ex.id)}
                    className="p-1 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                    aria-label="Remove exercise"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              {/* Tracked Identity Controls: Equipment + Laterality */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Equipment"
                  value={ex.equipment || "Barbell"}
                  onChange={e => updateExerciseMeta(ex.id, { equipment: e.target.value as LiftEquipment })}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border outline-none ${subSurfaceCls} ${cardTextCls}`}
                >
                  {LIFT_EQUIPMENT_OPTIONS.map(eq => (
                    <option key={eq} value={eq}>
                      {eq}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    updateExerciseMeta(ex.id, {
                      laterality: ex.laterality === "single" ? "both" : "single",
                    })
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${subSurfaceCls} ${
                    ex.laterality === "single" ? "text-[#D99B43]" : mutedTextCls
                  }`}
                >
                  {formatLateralityLabel(ex.laterality)}
                </button>
              </div>

              {/* Sets Table */}
              {ex.sets.length > 0 && (
                <div className="grid grid-cols-[3rem_1fr_1fr_3rem] gap-2 px-1">
                  {["Type", "lbs", "Reps", "✓"].map(h => (
                    <p
                      key={h}
                      className={`text-[10px] font-semibold uppercase tracking-wider text-center ${mutedTextCls}`}
                    >
                      {h}
                    </p>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                {ex.sets.map((s, si) => {
                  const typeLabels: Record<WSetType, string> = {
                    normal: "N",
                    warmup: "W",
                    dropset: "D",
                    failure: "F",
                  };
                  const typeColors: Record<WSetType, string> = {
                    normal: "#9AA5B1",
                    warmup: "#D99B43",
                    dropset: "#76ABAE",
                    failure: "#3B6FD8",
                  };
                  const t = s.type || "normal";
                  return (
                    <div
                      key={si}
                      className={`grid grid-cols-[3rem_1fr_1fr_3rem] gap-2 items-center py-1.5 px-2 rounded-xl border ${
                        s.done
                          ? "bg-[#76ABAE]/15 border-[#76ABAE]/30"
                          : subSurfaceCls
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => updateSetType(ex.id, si)}
                        className="w-8 h-6 rounded-full flex items-center justify-center mx-auto text-[10px] font-bold tabular-nums"
                        style={{
                          backgroundColor: `${typeColors[t]}20`,
                          color: typeColors[t],
                          border: `1px solid ${typeColors[t]}40`,
                        }}
                      >
                        {typeLabels[t]}
                        {si + 1}
                      </button>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={s.wt === 0 ? "" : String(s.wt)}
                        onChange={e => {
                          const raw = e.target.value.replace(/[^0-9.]/g, "");
                          updateSet(ex.id, si, "wt", raw === "" ? 0 : Math.max(0, Number(raw) || 0));
                        }}
                        placeholder="0"
                        className={`font-bold text-base md:text-sm text-center rounded-xl py-1.5 outline-none border border-[var(--divider)] tabular-nums w-full ${
                          darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        }`}
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={s.reps === 0 ? "" : String(s.reps)}
                        onChange={e => {
                          const raw = e.target.value.replace(/\D/g, "");
                          updateSet(ex.id, si, "reps", raw === "" ? 0 : Math.max(0, Number(raw) || 0));
                        }}
                        placeholder="0"
                        className={`font-bold text-base md:text-sm text-center rounded-xl py-1.5 outline-none border border-[var(--divider)] tabular-nums w-full ${
                          darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        }`}
                      />
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            toggleSet(ex.id, si);
                          }}
                          className={`w-6 h-6 rounded-full flex items-center justify-center transition-all active:scale-[0.96] ${
                            s.done ? "bg-[#76ABAE] text-white" : "border border-[var(--divider)]"
                          }`}
                          aria-label={s.done ? "Mark set incomplete" : "Mark set complete"}
                          aria-pressed={s.done}
                        >
                          {s.done && <Check size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSet(ex.id, si)}
                          className="p-0.5 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                          aria-label="Delete set"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => addSet(ex.id)}
                  className={`w-full py-2 rounded-full border border-dashed border-[var(--divider)] text-xs font-semibold hover:border-[#76ABAE] transition-colors ${mutedTextCls}`}
                >
                  + Add Set
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hybrid Exercise Search & Custom Creator */}
      {pickerOpen ? (
        <div className={`p-4 rounded-2xl border space-y-3 ${subSurfaceCls}`}>
          <div className="flex items-center justify-between">
            <p className={`text-xs font-semibold uppercase tracking-wider ${mutedTextCls}`}>
              Add Exercise
            </p>
            {exercises.length > 0 && (
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className={`text-xs font-semibold ${mutedTextCls} hover:underline`}
              >
                Close
              </button>
            )}
          </div>

          {/* Search input */}
          <div className="relative">
            <Search size={14} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedTextCls}`} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search 70+ lifts or type a custom name..."
              className={`w-full rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${
                darkSurface
                  ? "bg-[#1B222C] text-[#EFE8DD] placeholder:text-[#9AA5B1]/70"
                  : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
              }`}
              autoFocus={exercises.length === 0}
            />
          </div>

          {/* Custom Exercise Defaults: Equipment + Laterality */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <p className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${mutedTextCls}`}>
                Custom Exercise Equipment
              </p>
              <select
                value={selectedEquipment}
                onChange={e => setSelectedEquipment(e.target.value as LiftEquipment)}
                className={`w-full px-3 py-2 rounded-xl text-xs font-semibold border border-[var(--divider)] outline-none ${
                  darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                }`}
              >
                {LIFT_EQUIPMENT_OPTIONS.map(eq => (
                  <option key={eq} value={eq}>
                    {eq}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <p className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${mutedTextCls}`}>
                Laterality
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "both", label: "Both" },
                    { id: "single", label: "Single Arm/Leg" },
                  ] as { id: LiftLaterality; label: string }[]
                ).map(lat => (
                  <button
                    key={lat.id}
                    type="button"
                    onClick={() => setSelectedLaterality(lat.id)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                      selectedLaterality === lat.id
                        ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                        : `border-[var(--divider)] ${mutedTextCls}`
                    }`}
                  >
                    {lat.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Muscle Group filter pills */}
          <div className="flex flex-wrap gap-1.5">
            {(["All", ...MUSCLE_GROUPS] as (MuscleGroup | "All")[]).map(mg => (
              <button
                key={mg}
                type="button"
                onClick={() => setGroupFilter(mg)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  groupFilter === mg
                    ? "bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-tint-fg)]"
                    : `border-[var(--divider)] ${mutedTextCls}`
                }`}
              >
                {mg}
              </button>
            ))}
          </div>

          {/* 1-tap Create New if no exact match */}
          {search.trim().length > 0 && !exactMatchExists && (
            <div className="p-3 rounded-xl border border-[#76ABAE]/40 bg-[#76ABAE]/12 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#76ABAE]">
                  Save "{search.trim()}" to your library
                </span>
                {groupFilter === "All" && (
                  <select
                    value={newMuscleGroup}
                    onChange={e => setNewMuscleGroup(e.target.value as MuscleGroup)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border border-[var(--divider)] ${
                      darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D]"
                    }`}
                  >
                    {MUSCLE_GROUPS.map(mg => (
                      <option key={mg} value={mg}>
                        {mg}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={handleCreateAndAdd}
                className="w-full py-2 rounded-full text-xs font-bold bg-[#76ABAE] text-[#151B23] active:scale-[0.98] transition-transform"
              >
                + Create "{search.trim()}" ({selectedEquipment}, {formatLateralityLabel(selectedLaterality)})
              </button>
            </div>
          )}

          {/* Exercise Picker Results */}
          <div className="max-h-52 overflow-y-auto divide-y divide-[var(--divider)]" style={{ scrollbarWidth: "none" }}>
            {filtered.slice(0, 30).map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => addLibraryExercise(item)}
                className="w-full py-2.5 px-1 flex items-center justify-between gap-2 text-left hover:text-[#76ABAE] transition-colors"
              >
                <div className="min-w-0">
                  <p className={`text-xs font-semibold truncate ${cardTextCls}`}>
                    {item.name}
                    {item.isCustom && (
                      <span className="ml-1.5 text-[10px] font-semibold text-[#76ABAE]">Custom</span>
                    )}
                  </p>
                  <p className={`text-[10px] ${mutedTextCls}`}>
                    {item.muscleGroup} · default {item.defaultEquipment}
                  </p>
                </div>
                <Plus size={14} className="text-[#76ABAE] flex-shrink-0" />
              </button>
            ))}
            {filtered.length === 0 && (
              <p className={`py-4 text-center text-xs ${mutedTextCls}`}>
                No matching lifts—use "+ Create" above to add it permanently.
              </p>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className={`w-full py-3 rounded-full border border-dashed border-[var(--divider)] font-semibold text-xs hover:border-[#76ABAE] active:scale-[0.98] transition-all ${mutedTextCls}`}
        >
          + Add Exercise
        </button>
      )}
    </div>
  );
}

// ─── 2. Cardio Tracker ────────────────────────────────────────────────────────

function CardioTracker({
  cardio,
  onChange,
  durationMin,
  darkSurface = false,
}: {
  cardio: CardioSessionData;
  onChange: (next: CardioSessionData) => void;
  durationMin: number;
  darkSurface?: boolean;
}) {
  const isCustomActivity =
    !CARDIO_ACTIVITIES.includes(cardio.activity as (typeof CARDIO_ACTIVITIES)[number]) ||
    cardio.activity === "Other";
  const [customActivityText, setCustomActivityText] = useState(
    !CARDIO_ACTIVITIES.includes(cardio.activity as (typeof CARDIO_ACTIVITIES)[number])
      ? cardio.activity
      : ""
  );

  const isStairmaster = cardio.activity === "Stairmaster";
  const calc = formatCardioMetrics({
    activity: cardio.activity,
    durationMin,
    distanceMiles: cardio.distanceMiles,
    floors: cardio.floors,
  });

  const cardTextCls = darkSurface ? "text-[#EFE8DD]" : "text-[#303841] dark:text-[#EFE8DD]";
  const mutedTextCls = darkSurface ? "text-[#9AA5B1]" : "text-[#5B6570] dark:text-[#9AA5B1]";
  const inputBg = darkSurface
    ? "bg-[#1B222C] text-[#EFE8DD] placeholder:text-[#9AA5B1]/70"
    : "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]";

  return (
    <div className="space-y-4">
      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${mutedTextCls}`}>
          Activity
        </p>
        <div className="flex flex-wrap gap-1.5">
          {CARDIO_ACTIVITIES.map(act => {
            const active =
              act === "Other" ? isCustomActivity : cardio.activity === act;
            return (
              <button
                key={act}
                type="button"
                onClick={() => {
                  if (act === "Other") {
                    onChange({ ...cardio, activity: customActivityText || "Other" });
                  } else {
                    onChange({ ...cardio, activity: act });
                  }
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                    : `border-[var(--divider)] ${mutedTextCls}`
                }`}
              >
                {act}
              </button>
            );
          })}
        </div>
        {isCustomActivity && (
          <input
            value={customActivityText}
            onChange={e => {
              setCustomActivityText(e.target.value);
              onChange({ ...cardio, activity: e.target.value || "Other" });
            }}
            placeholder="Custom cardio activity (e.g. Jump Rope, SkiErg)"
            className={`mt-2 w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${inputBg}`}
          />
        )}
      </div>

      {/* Primary Metric: Distance OR Floors + Auto-Calculated Pace / Speed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {isStairmaster ? (
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
              Floors / Stairs Climbed
            </p>
            <input
              type="number"
              min={0}
              value={cardio.floors ?? ""}
              onChange={e =>
                onChange({ ...cardio, floors: e.target.value ? Number(e.target.value) : undefined })
              }
              placeholder="e.g. 60"
              className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold tabular-nums outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${inputBg}`}
            />
          </div>
        ) : (
          <div>
            <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
              Distance (miles)
            </p>
            <input
              type="number"
              min={0}
              step="0.01"
              value={cardio.distanceMiles ?? ""}
              onChange={e =>
                onChange({
                  ...cardio,
                  distanceMiles: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              placeholder="e.g. 3.1"
              className={`w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold tabular-nums outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${inputBg}`}
            />
          </div>
        )}

        <div>
          <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
            Incline / Resistance (optional)
          </p>
          <input
            value={cardio.inclineOrResistance ?? ""}
            onChange={e => onChange({ ...cardio, inclineOrResistance: e.target.value })}
            placeholder="e.g. 2.5% incline or Level 8"
            className={`w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${inputBg}`}
          />
        </div>
      </div>

      {/* Auto-Computed Pace / Speed Readout */}
      {calc.paceLabel && (
        <div className="flex flex-wrap items-center gap-4 px-4 py-3 rounded-2xl border border-[#76ABAE]/30 bg-[#76ABAE]/12 tabular-nums">
          <div>
            <p className={`text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
              {isStairmaster ? "Rate" : "Avg Pace"}
            </p>
            <p className="text-sm font-bold text-[#76ABAE]">{calc.paceLabel}</p>
          </div>
          {calc.avgSpeedMph && (
            <div>
              <p className={`text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
                Avg Speed
              </p>
              <p className={`text-sm font-bold ${cardTextCls}`}>{calc.avgSpeedMph} mph</p>
            </div>
          )}
          <div>
            <p className={`text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
              Duration Used
            </p>
            <p className={`text-sm font-bold ${cardTextCls}`}>{durationMin} min</p>
          </div>
        </div>
      )}

      {/* Effort (RPE 1-10) & Calories */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
              Effort (RPE)
            </p>
            <span className="text-xs font-bold text-[var(--accent-tint-fg)] tabular-nums">
              {cardio.effort ? `${cardio.effort} / 10` : "Optional"}
            </span>
          </div>
          <div className="grid grid-cols-10 gap-1">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
              <button
                key={n}
                type="button"
                onClick={() => onChange({ ...cardio, effort: cardio.effort === n ? undefined : n })}
                className={`py-1.5 rounded-lg text-[11px] font-bold tabular-nums border transition-colors ${
                  cardio.effort === n
                    ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                    : `border-[var(--divider)] ${mutedTextCls}`
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
            Calories (optional)
          </p>
          <input
            type="number"
            min={0}
            value={cardio.calories ?? ""}
            onChange={e =>
              onChange({ ...cardio, calories: e.target.value ? Number(e.target.value) : undefined })
            }
            placeholder="e.g. 320"
            className={`w-full rounded-xl px-3.5 py-2 text-sm font-semibold tabular-nums outline-none border border-[var(--divider)] focus:border-[#76ABAE] ${inputBg}`}
          />
        </div>
      </div>

      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
          Notes (optional)
        </p>
        <textarea
          rows={2}
          value={cardio.notes ?? ""}
          onChange={e => onChange({ ...cardio, notes: e.target.value })}
          placeholder="Route, intervals, heart rate, how legs felt..."
          className={`w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#76ABAE] resize-none ${inputBg}`}
        />
      </div>
    </div>
  );
}

// ─── 3. Stretch Tracker ───────────────────────────────────────────────────────

function StretchTracker({
  stretches,
  onChange,
  customStretches,
  onCreateCustomStretch,
  darkSurface = false,
}: {
  stretches: StretchEntry[];
  onChange: (next: StretchEntry[]) => void;
  customStretches: LibraryStretch[];
  onCreateCustomStretch: (entry: LibraryStretch) => void;
  darkSurface?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(stretches.length === 0);
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState<StretchTargetArea | "All">("All");
  const [newArea, setNewArea] = useState<StretchTargetArea>("Hips");

  const combined = useMemo(
    () => [...customStretches, ...SEED_STRETCHES],
    [customStretches]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return combined.filter(s => {
      if (areaFilter !== "All" && s.targetArea !== areaFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.targetArea.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [combined, areaFilter, search]);

  const exactMatchExists = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return combined.some(s => s.name.toLowerCase() === q);
  }, [combined, search]);

  const addStretch = (item: LibraryStretch) => {
    onChange([
      ...stretches,
      {
        id: uid(),
        stretchId: item.id,
        name: item.name,
        targetArea: item.targetArea,
        feelScore: 3,
        holdSeconds: item.defaultHoldSeconds,
      },
    ]);
    setSearch("");
    setPickerOpen(false);
  };

  const handleCreateAndAdd = () => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const area = areaFilter === "All" ? newArea : areaFilter;
    const entry: LibraryStretch = {
      id: `custom-stretch-${slugifyExerciseName(trimmed)}-${uid()}`,
      name: trimmed,
      targetArea: area,
      defaultHoldSeconds: 45,
      isCustom: true,
    };
    onCreateCustomStretch(entry);
    addStretch(entry);
  };

  const updateStretch = (id: string, patch: Partial<StretchEntry>) =>
    onChange(stretches.map(s => (s.id === id ? { ...s, ...patch } : s)));

  const removeStretch = (id: string) =>
    onChange(stretches.filter(s => s.id !== id));

  const cardTextCls = darkSurface ? "text-[#EFE8DD]" : "text-[#303841] dark:text-[#EFE8DD]";
  const mutedTextCls = darkSurface ? "text-[#9AA5B1]" : "text-[#5B6570] dark:text-[#9AA5B1]";
  const subSurfaceCls = darkSurface
    ? "bg-[#26303D]/70 border-[var(--divider)]"
    : "bg-[#EFE8DD]/70 dark:bg-[#1B222C] border-[var(--divider)]";

  return (
    <div className="space-y-4">
      <div className="divide-y divide-[var(--divider)]">
        {stretches.map(st => (
          <div key={st.id} className="py-4 first:pt-1 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`text-sm font-bold ${cardTextCls}`}>{st.name}</p>
                  {st.targetArea && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#7B6D8D]/20 text-[#7B6D8D]">
                      {st.targetArea}
                    </span>
                  )}
                </div>
                <p className={`text-[11px] mt-0.5 ${mutedTextCls}`}>
                  Feel: <strong className="text-[#76ABAE]">{st.feelScore} — {FEEL_SCORE_LABELS[st.feelScore]}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => removeStretch(st.id)}
                className="p-1 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                aria-label="Remove stretch"
              >
                <Trash2 size={15} />
              </button>
            </div>

            {/* Feel Score 1-5 */}
            <div>
              <p className={`text-[10px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
                Mobility Feel Score (1 = Very Tight · 5 = Loose / Fluid)
              </p>
              <div className="grid grid-cols-5 gap-1.5">
                {([1, 2, 3, 4, 5] as const).map(score => {
                  const active = st.feelScore === score;
                  return (
                    <button
                      key={score}
                      type="button"
                      onClick={() => updateStretch(st.id, { feelScore: score })}
                      className={`py-2 px-1 rounded-xl text-center border transition-all ${
                        active
                          ? "bg-[#7B6D8D]/25 border-[#7B6D8D] text-[#EFE8DD]"
                          : `border-[var(--divider)] ${mutedTextCls}`
                      }`}
                    >
                      <span className={`block text-xs font-bold tabular-nums ${active ? "text-[#7B6D8D] dark:text-[#EFE8DD]" : ""}`}>
                        {score}
                      </span>
                      <span className="block text-[9px] truncate mt-0.5">
                        {FEEL_SCORE_LABELS[score].split(" ")[0]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Hold Duration */}
            <div className="flex items-center gap-3">
              <p className={`text-[11px] font-semibold ${mutedTextCls}`}>Hold Duration (sec)</p>
              <input
                type="number"
                min={0}
                value={st.holdSeconds ?? ""}
                onChange={e =>
                  updateStretch(st.id, {
                    holdSeconds: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
                placeholder="45"
                className={`w-24 rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums text-center outline-none border border-[var(--divider)] ${
                  darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                }`}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Searchable Stretch Library Picker */}
      {pickerOpen ? (
        <div className={`p-4 rounded-2xl border space-y-3 ${subSurfaceCls}`}>
          <div className="flex items-center justify-between">
            <p className={`text-xs font-semibold uppercase tracking-wider ${mutedTextCls}`}>
              Add Stretch
            </p>
            {stretches.length > 0 && (
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className={`text-xs font-semibold ${mutedTextCls} hover:underline`}
              >
                Close
              </button>
            )}
          </div>

          <div className="relative">
            <Search size={14} className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${mutedTextCls}`} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search stretches or type a custom one..."
              className={`w-full rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#7B6D8D] ${
                darkSurface
                  ? "bg-[#1B222C] text-[#EFE8DD] placeholder:text-[#9AA5B1]/70"
                  : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
              }`}
              autoFocus={stretches.length === 0}
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["All", ...STRETCH_AREAS] as (StretchTargetArea | "All")[]).map(area => (
              <button
                key={area}
                type="button"
                onClick={() => setAreaFilter(area)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  areaFilter === area
                    ? "bg-[#7B6D8D]/25 border-[#7B6D8D] text-[#7B6D8D] dark:text-[#EFE8DD]"
                    : `border-[var(--divider)] ${mutedTextCls}`
                }`}
              >
                {area}
              </button>
            ))}
          </div>

          {search.trim().length > 0 && !exactMatchExists && (
            <div className="p-3 rounded-xl border border-[#7B6D8D]/40 bg-[#7B6D8D]/15 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#7B6D8D] dark:text-[#EFE8DD]">
                  Save "{search.trim()}" to stretch library
                </span>
                {areaFilter === "All" && (
                  <select
                    value={newArea}
                    onChange={e => setNewArea(e.target.value as StretchTargetArea)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold border border-[var(--divider)] ${
                      darkSurface ? "bg-[#1B222C] text-[#EFE8DD]" : "bg-[#F7F3EC] dark:bg-[#26303D]"
                    }`}
                  >
                    {STRETCH_AREAS.map(a => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={handleCreateAndAdd}
                className="w-full py-2 rounded-full text-xs font-bold bg-[#7B6D8D] text-white active:scale-[0.98] transition-transform"
              >
                + Create "{search.trim()}"
              </button>
            </div>
          )}

          <div className="max-h-52 overflow-y-auto divide-y divide-[var(--divider)]" style={{ scrollbarWidth: "none" }}>
            {filtered.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => addStretch(item)}
                className="w-full py-2.5 px-1 flex items-center justify-between gap-2 text-left hover:text-[#76ABAE] transition-colors"
              >
                <div className="min-w-0">
                  <p className={`text-xs font-semibold truncate ${cardTextCls}`}>
                    {item.name}
                    {item.isCustom && (
                      <span className="ml-1.5 text-[10px] font-semibold text-[#7B6D8D]">Custom</span>
                    )}
                  </p>
                  <p className={`text-[10px] ${mutedTextCls}`}>
                    {item.targetArea} · {item.defaultHoldSeconds}s hold
                  </p>
                </div>
                <Plus size={14} className="text-[#7B6D8D] flex-shrink-0" />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className={`w-full py-3 rounded-full border border-dashed border-[var(--divider)] font-semibold text-xs hover:border-[#7B6D8D] active:scale-[0.98] transition-all ${mutedTextCls}`}
        >
          + Add Stretch
        </button>
      )}
    </div>
  );
}

// ─── 4. Sport Tracker ─────────────────────────────────────────────────────────

function SportTracker({
  sport,
  onChange,
  darkSurface = false,
}: {
  sport: SportSessionData;
  onChange: (next: SportSessionData) => void;
  darkSurface?: boolean;
}) {
  const isCustomSport =
    !SPORT_OPTIONS.includes(sport.sport as (typeof SPORT_OPTIONS)[number]) ||
    sport.sport === "Other";
  const [customSportText, setCustomSportText] = useState(
    !SPORT_OPTIONS.includes(sport.sport as (typeof SPORT_OPTIONS)[number])
      ? sport.sport
      : ""
  );

  const mutedTextCls = darkSurface ? "text-[#9AA5B1]" : "text-[#5B6570] dark:text-[#9AA5B1]";
  const inputBg = darkSurface
    ? "bg-[#1B222C] text-[#EFE8DD] placeholder:text-[#9AA5B1]/70"
    : "bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]";

  const SESSION_TYPES: SportSessionType[] = ["Game / Match", "Pickup", "Practice / Drills"];

  return (
    <div className="space-y-4">
      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${mutedTextCls}`}>
          Sport
        </p>
        <div className="flex flex-wrap gap-1.5">
          {SPORT_OPTIONS.map(sp => {
            const active = sp === "Other" ? isCustomSport : sport.sport === sp;
            return (
              <button
                key={sp}
                type="button"
                onClick={() => {
                  if (sp === "Other") {
                    onChange({ ...sport, sport: customSportText || "Other" });
                  } else {
                    onChange({ ...sport, sport: sp });
                  }
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? "bg-[#D99B43]/20 border-[#D99B43] text-[#D99B43]"
                    : `border-[var(--divider)] ${mutedTextCls}`
                }`}
              >
                {sp}
              </button>
            );
          })}
        </div>
        {isCustomSport && (
          <input
            value={customSportText}
            onChange={e => {
              setCustomSportText(e.target.value);
              onChange({ ...sport, sport: e.target.value || "Other" });
            }}
            placeholder="Custom sport (e.g. Ultimate Frisbee, Squash)"
            className={`mt-2 w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#D99B43] ${inputBg}`}
          />
        )}
      </div>

      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${mutedTextCls}`}>
          Session Type
        </p>
        <div className="grid grid-cols-3 gap-2">
          {SESSION_TYPES.map(st => (
            <button
              key={st}
              type="button"
              onClick={() => onChange({ ...sport, sessionType: st })}
              className={`py-2.5 px-2 rounded-xl text-xs font-semibold border transition-colors ${
                sport.sessionType === st
                  ? "bg-[#D99B43]/20 border-[#D99B43] text-[#D99B43]"
                  : `border-[var(--divider)] ${mutedTextCls}`
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
            Intensity
          </p>
          <span className="text-xs font-bold text-[#D99B43] tabular-nums">
            {sport.intensity} / 10
          </span>
        </div>
        <div className="grid grid-cols-10 gap-1">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
            <button
              key={n}
              type="button"
              onClick={() => onChange({ ...sport, intensity: n })}
              className={`py-1.5 rounded-lg text-[11px] font-bold tabular-nums border transition-colors ${
                sport.intensity === n
                  ? "bg-[#D99B43] border-[#D99B43] text-white"
                  : `border-[var(--divider)] ${mutedTextCls}`
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${mutedTextCls}`}>
          Notes (score, position, how you felt)
        </p>
        <textarea
          rows={3}
          value={sport.notes ?? ""}
          onChange={e => onChange({ ...sport, notes: e.target.value })}
          placeholder="Won 3-1, played center mid, knees felt strong..."
          className={`w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] focus:border-[#D99B43] resize-none ${inputBg}`}
        />
      </div>
    </div>
  );
}

export function cloneWorkoutTemplatePayload(
  template: WorkoutTemplate,
  isLive: boolean
): {
  workoutType: WorkoutType;
  exercises: WExercise[];
  cardio?: CardioSessionData;
  stretches?: StretchEntry[];
  sport?: SportSessionData;
} {
  const wType = template.workoutType;
  const exercises: WExercise[] =
    wType === "lift"
      ? (template.exercises ?? []).map(ex => ({
          ...ex,
          id: uid(),
          sets: (ex.sets?.length ? ex.sets : [{ wt: 0, reps: 0, done: !isLive }]).map(s => ({
            ...s,
            done: !isLive,
          })),
        }))
      : [];
  const stretches: StretchEntry[] | undefined =
    wType === "stretch"
      ? (template.stretches ?? []).map(st => ({
          ...st,
          id: uid(),
          feelScore: st.feelScore || 3,
        }))
      : undefined;
  const cardio: CardioSessionData | undefined =
    wType === "cardio" ? { ...(template.cardio ?? { activity: "Run" }) } : undefined;
  const sport: SportSessionData | undefined =
    wType === "sport"
      ? {
          ...(template.sport ?? {
            sport: "Basketball",
            sessionType: "Pickup",
            intensity: 7,
          }),
        }
      : undefined;
  return { workoutType: wType, exercises, cardio, stretches, sport };
}

// ─── Active Workout Overlay (Live Mode — Locked Start Date & Time) ────────────

export function ActiveWorkoutOverlay({
  activeWorkout,
  setActiveWorkout,
  calWorkouts,
  sleepLogs = [],
  customExercises,
  customStretches,
  onCreateCustomExercise,
  onCreateCustomStretch,
  onSaveTemplate,
  bodyWeightLbs,
  restNotificationsEnabled = true,
  onToggleRestNotifications,
  focusMode = false,
  onToggleFocusMode,
  onMinimize,
  onComplete,
  onCancel,
}: {
  activeWorkout: ActiveWO;
  setActiveWorkout: Dispatch<SetStateAction<ActiveWO | null>>;
  calWorkouts: CalWorkout[];
  sleepLogs?: { date: string; hours: number; quality?: number }[];
  customExercises: LibraryExercise[];
  customStretches: LibraryStretch[];
  onCreateCustomExercise: (e: LibraryExercise) => void;
  onCreateCustomStretch: (s: LibraryStretch) => void;
  onSaveTemplate?: (tpl: WorkoutTemplate) => void;
  bodyWeightLbs?: number;
  restNotificationsEnabled?: boolean;
  onToggleRestNotifications?: (enabled: boolean) => void;
  focusMode?: boolean;
  onToggleFocusMode?: () => void;
  onMinimize?: () => void;
  onComplete: () => void;
  onCancel: () => void;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState(false);
  const [readinessDismissed, setReadinessDismissed] = useState(false);

  // True background scroll lock while Active Workout is open (releases immediately on minimize/finish/cancel)
  useEffect(() => {
    if (typeof document === "undefined") return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const scrollY = window.scrollY;

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    if (!confirmFinishOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmFinishOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmFinishOpen]);
  const [savingTplOpen, setSavingTplOpen] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState("");
  const [tplSavedToast, setTplSavedToast] = useState(false);
  const [restPresetMenuOpen, setRestPresetMenuOpen] = useState(false);
  const [restDoneBanner, setRestDoneBanner] = useState(false);
  const restNotifiedForRef = useRef<number | null>(null);
  const restBannerTimerRef = useRef<number | null>(null);

  const [restState, setRestState] = useState<{
    endTs: number | null;
    totalSec: number;
    defaultSec: number;
  }>(() => {
    if (activeWorkout.restEndTimestamp) {
      return {
        endTs: activeWorkout.restEndTimestamp,
        totalSec: activeWorkout.restTotalSeconds ?? 90,
        defaultSec: activeWorkout.restDefaultSeconds ?? 90,
      };
    }
    try {
      const raw = localStorage.getItem(REST_TIMER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { endTs?: number | null; totalSec?: number; defaultSec?: number };
        return {
          endTs: parsed.endTs ?? null,
          totalSec: parsed.totalSec ?? 90,
          defaultSec: parsed.defaultSec ?? 90,
        };
      }
    } catch {
      /* ignore */
    }
    return {
      endTs: null,
      totalSec: activeWorkout.restTotalSeconds ?? 90,
      defaultSec: activeWorkout.restDefaultSeconds ?? 90,
    };
  });

  const persistRestState = useCallback(
    (next: { endTs: number | null; totalSec: number; defaultSec: number }) => {
      setRestState(next);
      try {
        localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      setActiveWorkout(prev =>
        prev
          ? {
              ...prev,
              restEndTimestamp: next.endTs,
              restTotalSeconds: next.totalSec,
              restDefaultSeconds: next.defaultSec,
            }
          : prev
      );
    },
    [setActiveWorkout]
  );

  // Keep local restState and localStorage synced when atomic set toggles update activeWorkout
  useEffect(() => {
    if (activeWorkout.restEndTimestamp === undefined) return;
    const nextEnd = activeWorkout.restEndTimestamp ?? null;
    const nextTotal = activeWorkout.restTotalSeconds ?? restState.totalSec ?? 90;
    const nextDefault = activeWorkout.restDefaultSeconds ?? restState.defaultSec ?? 90;
    if (
      nextEnd === restState.endTs &&
      nextTotal === restState.totalSec &&
      nextDefault === restState.defaultSec
    ) {
      return;
    }
    const next = { endTs: nextEnd, totalSec: nextTotal, defaultSec: nextDefault };
    if (nextEnd !== null && nextEnd !== restState.endTs) {
      restNotifiedForRef.current = null;
      setRestDoneBanner(false);
      setRestPresetMenuOpen(false);
      setNowMs(Date.now());
    }
    setRestState(next);
    try {
      localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, [
    activeWorkout.restEndTimestamp,
    activeWorkout.restTotalSeconds,
    activeWorkout.restDefaultSeconds,
    restState.endTs,
    restState.totalSec,
    restState.defaultSec,
  ]);

  const handleToggleSet = useCallback(
    (exId: string, si: number) => {
      const sec = restState.defaultSec ?? 90;
      setActiveWorkout(prev => {
        if (!prev) return prev;
        const targetEx = prev.exercises.find(e => e.id === exId);
        const targetSet = targetEx?.sets[si];
        if (!targetSet) return prev;
        const isNowDone = !targetSet.done;
        const nextExercises = prev.exercises.map(e =>
          e.id !== exId
            ? e
            : { ...e, sets: e.sets.map((s, i) => (i !== si ? s : { ...s, done: isNowDone })) }
        );
        if (isNowDone) {
          return {
            ...prev,
            exercises: nextExercises,
            restEndTimestamp: Date.now() + sec * 1000,
            restTotalSeconds: sec,
            restDefaultSeconds: sec,
          };
        }
        return {
          ...prev,
          exercises: nextExercises,
        };
      });
    },
    [restState.defaultSec, setActiveWorkout]
  );

  const startRestTimer = useCallback(
    (durationSec?: number) => {
      const sec = durationSec ?? restState.defaultSec ?? 90;
      const endTs = Date.now() + sec * 1000;
      restNotifiedForRef.current = null;
      setRestDoneBanner(false);
      setRestPresetMenuOpen(false);
      setNowMs(Date.now());
      persistRestState({ endTs, totalSec: sec, defaultSec: sec });
    },
    [restState.defaultSec, persistRestState]
  );

  const extendRestTimer = useCallback(
    (extraSec: number) => {
      if (!restState.endTs) return;
      const baseEnd = Math.max(Date.now(), restState.endTs);
      const nextEnd = baseEnd + extraSec * 1000;
      restNotifiedForRef.current = null;
      setNowMs(Date.now());
      persistRestState({
        endTs: nextEnd,
        totalSec: restState.totalSec + extraSec,
        defaultSec: restState.defaultSec,
      });
    },
    [restState, persistRestState]
  );

  const skipRestTimer = useCallback(() => {
    restNotifiedForRef.current = null;
    setRestDoneBanner(false);
    persistRestState({
      endTs: null,
      totalSec: restState.totalSec,
      defaultSec: restState.defaultSec,
    });
  }, [restState, persistRestState]);

  const isPaused = Boolean(activeWorkout.pausedAt);
  const hasActiveRest = restState.endTs !== null;

  useEffect(() => {
    if (isPaused && !hasActiveRest) return;
    const intervalMs = hasActiveRest ? 250 : 1000;
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    const snap = () => setNowMs(Date.now());
    document.addEventListener("visibilitychange", snap);
    window.addEventListener("focus", snap);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", snap);
      window.removeEventListener("focus", snap);
    };
  }, [isPaused, hasActiveRest]);

  const restRemainingSec =
    restState.endTs !== null ? Math.max(0, Math.ceil((restState.endTs - nowMs) / 1000)) : 0;
  const restProgressPct =
    restState.endTs !== null && restState.totalSec > 0
      ? Math.max(0, Math.min(100, (restRemainingSec / restState.totalSec) * 100))
      : 0;

  useEffect(() => {
    if (restState.endTs === null) return;
    if (nowMs < restState.endTs) return;
    if (restNotifiedForRef.current === restState.endTs) return;
    restNotifiedForRef.current = restState.endTs;

    if (restNotificationsEnabled) {
      playRestCompleteChime();
      try {
        navigator.vibrate?.([150, 80, 150]);
      } catch {
        /* ignore */
      }
      fireRestCompleteNotification();
    }

    setRestDoneBanner(true);
    if (restBannerTimerRef.current) window.clearTimeout(restBannerTimerRef.current);
    restBannerTimerRef.current = window.setTimeout(() => setRestDoneBanner(false), 4000);

    try {
      localStorage.setItem(
        REST_TIMER_STORAGE_KEY,
        JSON.stringify({ endTs: null, totalSec: restState.totalSec, defaultSec: restState.defaultSec })
      );
    } catch {
      /* ignore */
    }
    setRestState(prev => ({ ...prev, endTs: null }));
    setActiveWorkout(prev =>
      prev
        ? {
            ...prev,
            restEndTimestamp: null,
            restTotalSeconds: restState.totalSec,
            restDefaultSeconds: restState.defaultSec,
          }
        : prev
    );
  }, [nowMs, restState, restNotificationsEnabled, setActiveWorkout]);

  useEffect(() => {
    return () => {
      if (restBannerTimerRef.current) window.clearTimeout(restBannerTimerRef.current);
    };
  }, []);

  const startedMs = new Date(activeWorkout.startedAt).getTime();
  const pausedOffsetMs = activeWorkout.accumulatedPausedMs ?? 0;
  const effectiveNowMs = activeWorkout.pausedAt
    ? new Date(activeWorkout.pausedAt).getTime()
    : nowMs;
  const elapsedSecs = Math.max(0, Math.floor((effectiveNowMs - startedMs - pausedOffsetMs) / 1000));
  const durationMin = Math.max(1, Math.round(elapsedSecs / 60));

  const startDateObj = new Date(activeWorkout.startedAt);
  const startHHMM = `${String(startDateObj.getHours()).padStart(2, "0")}:${String(
    startDateObj.getMinutes()
  ).padStart(2, "0")}`;

  const workoutType: WorkoutType = activeWorkout.workoutType ?? "lift";
  const typeMeta = WORKOUT_TYPE_META[workoutType];

  const liveEstimatedCalories = estimateWorkoutCalories({
    workoutType,
    durationMin,
    bodyWeightLbs,
    exercises: activeWorkout.exercises,
    cardio: activeWorkout.cardio,
    sport: activeWorkout.sport,
  });

  const handleSaveAsTemplate = () => {
    if (!onSaveTemplate) return;
    const trimmed = tplNameDraft.trim() || activeWorkout.name.trim() || `${typeMeta.label} Template`;
    onSaveTemplate({
      id: `wtpl-${uid()}`,
      name: trimmed,
      workoutType,
      exercises: workoutType === "lift" ? activeWorkout.exercises : undefined,
      cardio: workoutType === "cardio" ? activeWorkout.cardio : undefined,
      stretches: workoutType === "stretch" ? activeWorkout.stretches : undefined,
      sport: workoutType === "sport" ? activeWorkout.sport : undefined,
      createdAt: new Date().toISOString(),
    });
    setSavingTplOpen(false);
    setTplNameDraft("");
    setTplSavedToast(true);
    setTimeout(() => setTplSavedToast(false), 2500);
  };

  const togglePause = () => {
    setActiveWorkout(prev => {
      if (!prev) return prev;
      if (prev.pausedAt) {
        const pauseDelta = Math.max(0, Date.now() - new Date(prev.pausedAt).getTime());
        return {
          ...prev,
          pausedAt: null,
          accumulatedPausedMs: (prev.accumulatedPausedMs ?? 0) + pauseDelta,
        };
      }
      return {
        ...prev,
        pausedAt: new Date().toISOString(),
      };
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col h-[100dvh] overflow-hidden bg-[#151B23] text-[#EFE8DD]">
      {/* Fixed Top Header: Total Workout Time + Rest Timer + Focus + Minimize */}
      <div className="relative shrink-0 z-30 bg-[#151B23] px-4 sm:px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3 border-b border-[var(--divider)]">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                style={{ backgroundColor: `${typeMeta.color}25`, color: typeMeta.color }}
              >
                <typeMeta.icon size={11} />
                {typeMeta.label} · Live
              </span>
              {isPaused && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#D99B43]/20 text-[#D99B43]">
                  Paused
                </span>
              )}
            </div>
            <input
              value={activeWorkout.name}
              onChange={e => setActiveWorkout(prev => (prev ? { ...prev, name: e.target.value } : prev))}
              className="bg-transparent text-[#EFE8DD] font-bold tracking-tight leading-tight outline-none w-full text-lg sm:text-xl"
            />
            <div className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-[#9AA5B1] tabular-nums">
              <Lock size={11} className="text-[#76ABAE]" />
              <span>
                Started {MF[startDateObj.getMonth()].slice(0, 3)} {startDateObj.getDate()} · {m2d(t2m(startHHMM))}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {onToggleFocusMode && (
              <button
                type="button"
                onClick={onToggleFocusMode}
                aria-pressed={focusMode}
                aria-label={focusMode ? "Disable Focus Mode" : "Enable Focus Mode"}
                title={focusMode ? "Focus Mode ON (Minimize locked)" : "Focus Mode OFF"}
                className={`h-9 px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold border transition-all active:scale-95 ${
                  focusMode
                    ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                    : "bg-[#26303D] border-[var(--divider)] text-[#9AA5B1] hover:text-[#EFE8DD]"
                }`}
              >
                <Lock size={13} />
                <span className="hidden sm:inline">Focus</span>
              </button>
            )}
            {!focusMode && onMinimize && (
              <button
                type="button"
                onClick={onMinimize}
                aria-label="Minimize active workout"
                title="Minimize workout"
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#26303D] border border-[var(--divider)] text-[#EFE8DD] hover:border-[var(--accent-primary)] active:scale-95 transition-all"
              >
                <ChevronDown size={17} />
              </button>
            )}
            {onToggleRestNotifications && (
              <button
                type="button"
                onClick={() => onToggleRestNotifications(!restNotificationsEnabled)}
                aria-label={restNotificationsEnabled ? "Mute rest timer alerts" : "Unmute rest timer alerts"}
                title={restNotificationsEnabled ? "Rest alerts on" : "Rest alerts muted"}
                className={`w-9 h-9 rounded-xl flex items-center justify-center border transition-all active:scale-95 ${
                  restNotificationsEnabled
                    ? "bg-[#26303D] border-[var(--divider)] text-[#76ABAE]"
                    : "bg-[#26303D]/60 border-[var(--divider)] text-[#9AA5B1]"
                }`}
              >
                {restNotificationsEnabled ? <Bell size={15} /> : <BellOff size={15} />}
              </button>
            )}
            <button
              type="button"
              onClick={togglePause}
              className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#26303D] border border-[var(--divider)] text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.96] transition-all"
              aria-label={isPaused ? "Resume timer" : "Pause timer"}
            >
              {isPaused ? <Play size={15} className="text-[#76ABAE]" /> : <Pause size={15} />}
            </button>
          </div>
        </div>

        {/* Total Workout Time + Rest Timer Bar (Single Source of Truth) */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#26303D] border border-[var(--divider)]">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#9AA5B1]">Total</span>
            <span className="font-mono font-bold text-sm leading-none tabular-nums text-[#EFE8DD]">
              {fmtT(elapsedSecs)}
            </span>
          </div>

          {restState.endTs !== null ? (
            <div className="flex items-center gap-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30 text-[var(--accent-tint-fg)]">
                <Timer size={13} />
                <span className="font-mono font-bold text-sm leading-none tabular-nums">
                  Rest {fmtT(restRemainingSec)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => extendRestTimer(30)}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[#26303D] border border-[var(--divider)] text-[#EFE8DD] active:scale-95 transition-transform tabular-nums"
              >
                +30s
              </button>
              <button
                type="button"
                onClick={skipRestTimer}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] active:scale-95 transition-transform"
              >
                Skip
              </button>
            </div>
          ) : restDoneBanner ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#76ABAE]/25 border border-[#76ABAE]/50 text-[#76ABAE] text-xs font-bold animate-pulse">
              <Check size={13} />
              Rest complete — next set!
            </div>
          ) : (
            <div className="relative flex items-center gap-1.5">
              {restPresetMenuOpen ? (
                <div className="flex items-center gap-1">
                  {[60, 90, 120].map(sec => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => startRestTimer(sec)}
                      className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold tabular-nums border transition-all active:scale-95 ${
                        restState.defaultSec === sec
                          ? "bg-[#76ABAE]/25 border-[#76ABAE]/50 text-[#76ABAE]"
                          : "bg-[#26303D] border-[var(--divider)] text-[#EFE8DD]"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setRestPresetMenuOpen(false)}
                    className="w-7 h-7 rounded-full flex items-center justify-center bg-[#26303D] text-[#9AA5B1]"
                    aria-label="Close rest presets"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setRestPresetMenuOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#26303D] border border-[var(--divider)] text-xs font-semibold text-[#76ABAE] hover:border-[#76ABAE] active:scale-95 transition-all tabular-nums"
                >
                  <Timer size={13} />
                  Rest {restState.defaultSec}s
                </button>
              )}
            </div>
          )}
        </div>

        {/* Thin Rest Countdown Progress Bar Along Bottom Edge of Sticky Header */}
        {restState.endTs !== null && (
          <div className="absolute left-0 right-0 bottom-0 h-[3px] bg-[#26303D]">
            <div
              className="h-full bg-[var(--accent-primary)] transition-[width] duration-200 ease-linear"
              style={{ width: `${restProgressPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Single Clean Scrollable Modality Body */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 pb-36"
        style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
      >
        {!readinessDismissed && (() => {
          const today = new Date();
          const fmt = (d: Date) =>
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const todayStr = fmt(today);
          const yest = new Date(today);
          yest.setDate(yest.getDate() - 1);
          const yestStr = fmt(yest);
          const lastSleep =
            sleepLogs.find(s => s.date === todayStr) ??
            sleepLogs.find(s => s.date === yestStr);
          const lowSleep = lastSleep && (lastSleep.hours < 6.5 || (lastSleep.quality != null && lastSleep.quality <= 2));

          const cutoff = new Date(today);
          cutoff.setDate(cutoff.getDate() - 7);
          const cutoffStr = fmt(cutoff);
          const tightStretch = calWorkouts
            .filter(w => {
              if (w.date < cutoffStr || w.workoutType !== "stretch") return false;
              const lowEntry = (w.stretches ?? []).find(st => (st.feelScore ?? 5) <= 2);
              return Boolean(lowEntry);
            })
            .sort((a, b) => b.date.localeCompare(a.date))[0];
          const tightEntry = tightStretch?.stretches?.find(st => (st.feelScore ?? 5) <= 2);

          if (!lowSleep && !tightStretch) return null;
          return (
            <div className="mb-3 px-3.5 py-2.5 rounded-xl border border-[#D99B43]/35 bg-[#D99B43]/12 flex items-center justify-between gap-3 text-xs text-[#EFE8DD]">
              <p className="min-w-0 flex-1 tabular-nums">
                {lowSleep
                  ? `${lastSleep.hours}h sleep logged — consider keeping intensity moderate today.`
                  : `${tightEntry?.name || tightStretch?.name || "Stretch area"} rated ${tightEntry?.feelScore ?? 2}/5 recently — add a quick warmup.`}
              </p>
              <button
                type="button"
                onClick={() => setReadinessDismissed(true)}
                aria-label="Dismiss readiness note"
                className="p-1 text-[#9AA5B1] hover:text-[#EFE8DD] flex-shrink-0"
              >
                <X size={13} />
              </button>
            </div>
          );
        })()}
        {workoutType === "lift" && (
          <LiftTracker
            exercises={activeWorkout.exercises}
            onChange={exercises => setActiveWorkout(prev => (prev ? { ...prev, exercises } : prev))}
            onToggleSet={handleToggleSet}
            calWorkouts={calWorkouts}
            customExercises={customExercises}
            onCreateCustomExercise={onCreateCustomExercise}
            isLive={true}
            darkSurface={true}
            onStartRestTimer={() => startRestTimer()}
          />
        )}

        {workoutType === "cardio" && (
          <CardioTracker
            cardio={activeWorkout.cardio ?? { activity: "Run" }}
            onChange={cardio => setActiveWorkout(prev => (prev ? { ...prev, cardio } : prev))}
            durationMin={durationMin}
            darkSurface={true}
          />
        )}

        {workoutType === "stretch" && (
          <StretchTracker
            stretches={activeWorkout.stretches ?? []}
            onChange={stretches => setActiveWorkout(prev => (prev ? { ...prev, stretches } : prev))}
            customStretches={customStretches}
            onCreateCustomStretch={onCreateCustomStretch}
            darkSurface={true}
          />
        )}

        {workoutType === "sport" && (
          <SportTracker
            sport={
              activeWorkout.sport ?? {
                sport: "Basketball",
                sessionType: "Pickup",
                intensity: 7,
              }
            }
            onChange={sport => setActiveWorkout(prev => (prev ? { ...prev, sport } : prev))}
            darkSurface={true}
          />
        )}

        {/* Calories Burned Estimate + Manual Override + Save as Template */}
        <div className="mt-6 pt-4 border-t border-[var(--divider)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9AA5B1]">
                Calories Burned
              </p>
              <p className="text-sm font-bold tabular-nums text-[#5B8DEF]">
                {activeWorkout.caloriesManual && activeWorkout.caloriesBurned !== undefined
                  ? `${activeWorkout.caloriesBurned} kcal (manual)`
                  : `Est. ~${liveEstimatedCalories} kcal`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={
                  activeWorkout.caloriesManual && activeWorkout.caloriesBurned !== undefined
                    ? activeWorkout.caloriesBurned
                    : ""
                }
                placeholder={`~${liveEstimatedCalories}`}
                onChange={e => {
                  const raw = e.target.value;
                  if (raw === "") {
                    setActiveWorkout(prev =>
                      prev
                        ? {
                            ...prev,
                            caloriesManual: false,
                            caloriesBurned: undefined,
                          }
                        : prev
                    );
                  } else {
                    const parsed = Math.max(0, Number(raw) || 0);
                    setActiveWorkout(prev =>
                      prev
                        ? {
                            ...prev,
                            caloriesManual: true,
                            caloriesBurned: parsed,
                          }
                        : prev
                    );
                  }
                }}
                aria-label="Override calories burned"
                className="w-24 rounded-full px-3 py-1.5 text-xs font-semibold tabular-nums bg-[#26303D] border border-[var(--divider)] text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
              />
              {activeWorkout.caloriesManual && (
                <button
                  type="button"
                  onClick={() =>
                    setActiveWorkout(prev =>
                      prev
                        ? {
                            ...prev,
                            caloriesManual: false,
                            caloriesBurned: undefined,
                          }
                        : prev
                    )
                  }
                  className="text-[11px] font-semibold text-[#76ABAE] hover:underline"
                >
                  Auto
                </button>
              )}
            </div>
          </div>

          {onSaveTemplate && (
            <div className="pt-1">
              {savingTplOpen ? (
                <div className="flex items-center gap-2">
                  <input
                    value={tplNameDraft}
                    onChange={e => setTplNameDraft(e.target.value)}
                    placeholder={activeWorkout.name || `${typeMeta.label} Template`}
                    className="flex-1 rounded-full px-3.5 py-1.5 text-xs bg-[#26303D] border border-[var(--divider)] text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveAsTemplate}
                    className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#76ABAE] text-[#151B23]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavingTplOpen(false)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-[#9AA5B1]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTplNameDraft(activeWorkout.name || `${typeMeta.label} Template`);
                    setSavingTplOpen(true);
                  }}
                  className="text-xs font-semibold text-[#76ABAE] hover:underline"
                >
                  {tplSavedToast ? "✓ Saved as template" : "+ Save as reusable template"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sticky Footer Controls */}
      <div
        className="absolute bottom-0 left-0 right-0 px-5 pb-7 pt-4 space-y-2"
        style={{ background: "linear-gradient(to top, #151B23 70%, transparent)" }}
      >
        <button
          type="button"
          onClick={() => setConfirmFinishOpen(true)}
          className="w-full py-3.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-semibold text-base transition-all duration-200 active:scale-[0.98]"
        >
          Finish Workout
        </button>
        {confirmCancel ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 rounded-full font-bold text-sm bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] active:scale-[0.98]"
            >
              Discard Session
            </button>
            <button
              type="button"
              onClick={() => setConfirmCancel(false)}
              className="flex-1 py-2.5 rounded-full font-semibold text-sm bg-[#26303D] text-[#9AA5B1] active:scale-[0.98]"
            >
              Keep Going
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCancel(true)}
            className="w-full py-1.5 text-sm font-semibold text-[#9AA5B1] hover:text-[#EFE8DD] transition-colors"
          >
            Cancel workout
          </button>
        )}
      </div>

      {/* Centered Finish Workout Confirmation Modal */}
      {confirmFinishOpen && (() => {
        const totalSetsCount =
          workoutType === "lift"
            ? activeWorkout.exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
            : 0;
        const doneSetsCount =
          workoutType === "lift"
            ? activeWorkout.exercises.reduce((sum, ex) => sum + ex.sets.filter(s => s.done).length, 0)
            : 0;
        const uncheckedCount = Math.max(0, totalSetsCount - doneSetsCount);

        return (
          <ModalPortal onClose={() => setConfirmFinishOpen(false)}>
            <div
              className="w-full max-w-sm rounded-2xl bg-[var(--modal-bg)] border border-[var(--divider)] p-6 space-y-4 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="space-y-1.5">
                <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                  Finish Workout?
                </h3>
                <p className="text-sm text-[var(--text-secondary)] tabular-nums">
                  Elapsed: <strong className="text-[var(--text-primary)]">{fmtT(elapsedSecs)}</strong>
                  {workoutType === "lift" && totalSetsCount > 0 && (
                    <> · <strong className="text-[var(--text-primary)]">{doneSetsCount} of {totalSetsCount}</strong> sets completed</>
                  )}
                </p>
                {workoutType === "lift" && uncheckedCount > 0 && (
                  <p className="text-xs font-semibold text-[var(--warning)] bg-[var(--warning-tint)] border border-[var(--warning)]/25 rounded-lg px-3 py-2 mt-2">
                    {uncheckedCount} set{uncheckedCount === 1 ? " isn't" : "s aren't"} checked off yet.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmFinishOpen(false)}
                  className="btn-secondary flex-1 py-2.5 text-sm"
                >
                  Keep Going
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmFinishOpen(false);
                    onComplete();
                  }}
                  className="btn-primary flex-1 py-2.5 text-sm"
                >
                  Finish &amp; Save
                </button>
              </div>
            </div>
          </ModalPortal>
        );
      })()}
    </div>
  );
}

// ─── Dedicated Past / Edit Workout Screen (Retroactive Mode — Zero Timers) ─

export function PastWorkoutModal({
  selectedDate,
  calWorkouts,
  customExercises,
  customStretches,
  onCreateCustomExercise,
  onCreateCustomStretch,
  editingWorkout = null,
  workoutTemplates = [],
  onSaveTemplate,
  onUpdateTemplate,
  onDeleteTemplate,
  bodyWeightLbs,
  onSave,
  onUpdate,
  onDelete,
  onClose,
}: {
  selectedDate: Date;
  calWorkouts: CalWorkout[];
  customExercises: LibraryExercise[];
  customStretches: LibraryStretch[];
  onCreateCustomExercise: (e: LibraryExercise) => void;
  onCreateCustomStretch: (s: LibraryStretch) => void;
  editingWorkout?: CalWorkout | null;
  workoutTemplates?: WorkoutTemplate[];
  onSaveTemplate?: (tpl: WorkoutTemplate) => void;
  onUpdateTemplate?: (tpl: WorkoutTemplate) => void;
  onDeleteTemplate?: (id: string) => void;
  bodyWeightLbs?: number;
  onSave: (workout: CalWorkout) => void;
  onUpdate?: (workout: CalWorkout) => void;
  onDelete?: (id: string) => void;
  onClose: () => void;
}) {
  const isEditing = Boolean(editingWorkout);
  const [date, setDate] = useState(editingWorkout?.date ?? dKey(selectedDate));
  const [startTime, setStartTime] = useState(editingWorkout?.startTime ?? "17:00");
  const [endTime, setEndTime] = useState(editingWorkout?.endTime ?? "17:45");
  const [workoutType, setWorkoutType] = useState<WorkoutType>(editingWorkout?.workoutType ?? "lift");
  const [name, setName] = useState(editingWorkout?.name ?? "");

  const [exercises, setExercises] = useState<WExercise[]>(() =>
    editingWorkout?.exercises ? editingWorkout.exercises.map(ex => ({ ...ex, sets: ex.sets.map(s => ({ ...s })) })) : []
  );
  const [cardio, setCardio] = useState<CardioSessionData>(() =>
    editingWorkout?.cardio ? { ...editingWorkout.cardio } : { activity: "Run" }
  );
  const [stretches, setStretches] = useState<StretchEntry[]>(() =>
    editingWorkout?.stretches ? editingWorkout.stretches.map(s => ({ ...s })) : []
  );
  const [sport, setSport] = useState<SportSessionData>(() =>
    editingWorkout?.sport
      ? { ...editingWorkout.sport }
      : { sport: "Basketball", sessionType: "Pickup", intensity: 7 }
  );

  // Manual calorie override state
  const [caloriesManual, setCaloriesManual] = useState<boolean>(() => {
    if (!editingWorkout) return false;
    return resolveWorkoutCalories(editingWorkout, bodyWeightLbs).isManual;
  });
  const [manualCaloriesInput, setManualCaloriesInput] = useState<string>(() => {
    if (!editingWorkout) return "";
    const resolved = resolveWorkoutCalories(editingWorkout, bodyWeightLbs);
    return resolved.isManual ? String(resolved.calories) : "";
  });

  // Template loading / saving / managing UI state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [manageTemplatesOpen, setManageTemplatesOpen] = useState(false);
  const [renamingTemplateId, setRenamingTemplateId] = useState<string | null>(null);
  const [renameTemplateDraft, setRenameTemplateDraft] = useState("");
  const [confirmDeleteTplId, setConfirmDeleteTplId] = useState<string | null>(null);

  const [saveTplPromptOpen, setSaveTplPromptOpen] = useState(false);
  const [saveTplName, setSaveTplName] = useState("");
  const [saveTplToast, setSaveTplToast] = useState(false);

  const [confirmDeleteWorkout, setConfirmDeleteWorkout] = useState(false);

  const startMin = t2m(startTime);
  const endMin = t2m(endTime);
  const calculatedDuration = Math.max(0, endMin - startMin);
  const isValidDuration = calculatedDuration > 0;

  const [durationInput, setDurationInput] = useState<string>(() =>
    calculatedDuration > 0 ? String(calculatedDuration) : ""
  );
  const durationFocusedRef = useRef(false);

  useEffect(() => {
    if (!durationFocusedRef.current) {
      setDurationInput(calculatedDuration > 0 ? String(calculatedDuration) : "");
    }
  }, [calculatedDuration]);

  const estimatedCalories = estimateWorkoutCalories({
    workoutType,
    durationMin: Math.max(1, calculatedDuration || 30),
    bodyWeightLbs,
    exercises,
    cardio,
    sport,
  });

  const defaultName =
    workoutType === "lift"
      ? "Strength Session"
      : workoutType === "cardio"
      ? `${cardio.activity} Session`
      : workoutType === "stretch"
      ? "Mobility & Stretch"
      : `${sport.sport} (${sport.sessionType})`;

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = workoutTemplates.find(t => t.id === templateId);
    if (!tpl) return;
    const cloned = cloneWorkoutTemplatePayload(tpl, false);
    setWorkoutType(cloned.workoutType);
    if (!name.trim()) setName(tpl.name);
    if (cloned.workoutType === "lift") setExercises(cloned.exercises);
    if (cloned.workoutType === "cardio" && cloned.cardio) setCardio(cloned.cardio);
    if (cloned.workoutType === "stretch" && cloned.stretches) setStretches(cloned.stretches);
    if (cloned.workoutType === "sport" && cloned.sport) setSport(cloned.sport);
  };

  const handleSaveAsTemplate = () => {
    if (!onSaveTemplate) return;
    const trimmed = saveTplName.trim() || name.trim() || defaultName;
    onSaveTemplate({
      id: `wtpl-${uid()}`,
      name: trimmed,
      workoutType,
      exercises: workoutType === "lift" ? exercises : undefined,
      cardio: workoutType === "cardio" ? cardio : undefined,
      stretches: workoutType === "stretch" ? stretches : undefined,
      sport: workoutType === "sport" ? sport : undefined,
      createdAt: new Date().toISOString(),
    });
    setSaveTplPromptOpen(false);
    setSaveTplName("");
    setSaveTplToast(true);
    setTimeout(() => setSaveTplToast(false), 2500);
  };

  const handleSave = () => {
    if (!isValidDuration) return;
    const finalName = name.trim() || defaultName;

    const finalCaloriesManual =
      caloriesManual && manualCaloriesInput.trim() !== "" && Number.isFinite(Number(manualCaloriesInput));
    const finalCaloriesBurned = finalCaloriesManual
      ? Math.max(0, Math.round(Number(manualCaloriesInput)))
      : estimatedCalories;

    let finalCardio = cardio;
    if (workoutType === "cardio") {
      const calc = formatCardioMetrics({
        activity: cardio.activity,
        durationMin: calculatedDuration,
        distanceMiles: cardio.distanceMiles,
        floors: cardio.floors,
      });
      finalCardio = {
        ...cardio,
        avgPaceMinPerMile: calc.avgPaceMinPerMile,
        avgSpeedMph: calc.avgSpeedMph,
        floorsPerMin: calc.floorsPerMin,
        calories: finalCaloriesManual ? finalCaloriesBurned : undefined,
      };
    }

    const payload: CalWorkout = {
      id: editingWorkout?.id ?? uid(),
      name: finalName,
      workoutType,
      date,
      startTime,
      endTime,
      exercises: workoutType === "lift" ? exercises : [],
      cardio: workoutType === "cardio" ? finalCardio : undefined,
      stretches: workoutType === "stretch" ? stretches : undefined,
      sport: workoutType === "sport" ? sport : undefined,
      caloriesBurned: finalCaloriesBurned,
      caloriesManual: finalCaloriesManual,
    };

    if (isEditing && onUpdate) {
      onUpdate(payload);
    } else {
      onSave(payload);
    }
    onClose();
  };

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="w-full md:max-w-2xl rounded-2xl glass-modal flex flex-col max-h-[88vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-3.5 border-b border-[var(--divider)] flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
              <Calendar size={15} className="text-[#76ABAE]" />
            </span>
            <div>
              <h3 className="text-base font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
                {isEditing ? "Edit Workout" : "Log Past Workout"}
              </h3>
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                {isEditing
                  ? "Update details, duration, sets, or delete session"
                  : "Retroactive entry · automatically calculates total duration"}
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
          {/* Date, Start Time, End Time + Calculated Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div className="sm:col-span-2">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Date
              </p>
              <CustomDatePicker value={date} onChange={setDate} />
            </div>
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Start Time
              </p>
              <CustomTimePicker value={startTime} onChange={setStartTime} />
            </div>
            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                End Time
              </p>
              <CustomTimePicker value={endTime} onChange={setEndTime} />
            </div>
          </div>

          {/* Hybrid Type-or-Select Duration */}
          <div className="p-3.5 rounded-xl bg-[#EFE8DD]/70 dark:bg-[#1B222C] border border-[var(--divider)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Duration (min)
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  value={durationInput}
                  onFocus={() => {
                    durationFocusedRef.current = true;
                  }}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, "");
                    setDurationInput(digits);
                    if (digits !== "") {
                      const mins = Math.min(600, Number(digits));
                      if (mins >= 1) {
                        const nextEnd = Math.min(23 * 60 + 59, startMin + mins);
                        const hh = String(Math.floor(nextEnd / 60)).padStart(2, "0");
                        const mm = String(nextEnd % 60).padStart(2, "0");
                        setEndTime(`${hh}:${mm}`);
                      }
                    }
                  }}
                  onBlur={() => {
                    durationFocusedRef.current = false;
                    const parsed = Number(durationInput);
                    if (!durationInput || !Number.isFinite(parsed) || parsed < 1) {
                      const fallback = calculatedDuration > 0 ? calculatedDuration : 45;
                      setDurationInput(String(fallback));
                      const nextEnd = Math.min(23 * 60 + 59, startMin + fallback);
                      const hh = String(Math.floor(nextEnd / 60)).padStart(2, "0");
                      const mm = String(nextEnd % 60).padStart(2, "0");
                      setEndTime(`${hh}:${mm}`);
                    } else {
                      const clamped = Math.min(600, Math.round(parsed));
                      setDurationInput(String(clamped));
                      const nextEnd = Math.min(23 * 60 + 59, startMin + clamped);
                      const hh = String(Math.floor(nextEnd / 60)).padStart(2, "0");
                      const mm = String(nextEnd % 60).padStart(2, "0");
                      setEndTime(`${hh}:${mm}`);
                    }
                  }}
                  placeholder="45"
                  className="w-20 rounded-lg px-2.5 py-1.5 text-base md:text-sm font-semibold text-center tabular-nums outline-none border bg-white text-[#1C2421] border-[#D6CEC2] focus:border-[var(--accent-primary)] dark:bg-[#141A22] dark:text-[#F3F4F6] dark:border-white/15"
                />
                <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">min</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[15, 30, 45, 60, 75, 90].map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    const nextEnd = Math.min(23 * 60 + 59, startMin + preset);
                    const hh = String(Math.floor(nextEnd / 60)).padStart(2, "0");
                    const mm = String(nextEnd % 60).padStart(2, "0");
                    setEndTime(`${hh}:${mm}`);
                    setDurationInput(String(preset));
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums border transition-colors ${
                    calculatedDuration === preset
                      ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                      : "bg-white dark:bg-[#141A22] border-[#D6CEC2] dark:border-white/15 text-[#5B6570] dark:text-[#9AA5B1] hover:border-[#76ABAE]"
                  }`}
                >
                  {preset}m
                </button>
              ))}
            </div>
            {!isValidDuration && (
              <p className="text-[11px] font-semibold text-[var(--accent-tint-fg)]">
                End time must be after start time
              </p>
            )}
          </div>

          {/* Load from Template (when logging a new past workout) */}
          {!isEditing && (
            <div className="space-y-2 p-3.5 rounded-2xl bg-[#EFE8DD]/65 dark:bg-[#1B222C]/70 border border-[var(--divider)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Load from Template
                </p>
                {workoutTemplates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManageTemplatesOpen(o => !o)}
                    className="text-[11px] font-semibold text-[#76ABAE] hover:underline"
                  >
                    {manageTemplatesOpen ? "Done" : `Manage (${workoutTemplates.length})`}
                  </button>
                )}
              </div>

              {workoutTemplates.length === 0 ? (
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  No saved templates yet — configure a session below or save any past workout as a template.
                </p>
              ) : (
                <select
                  value={selectedTemplateId}
                  onChange={e => handleApplyTemplate(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
                >
                  <option value="">Choose a saved routine or workout...</option>
                  {workoutTemplates.map(tpl => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({WORKOUT_TYPE_META[tpl.workoutType].label})
                    </option>
                  ))}
                </select>
              )}

              {manageTemplatesOpen && workoutTemplates.length > 0 && (
                <div className="pt-2 border-t border-[var(--divider)] divide-y divide-[var(--divider)] max-h-40 overflow-y-auto">
                  {workoutTemplates.map(tpl => (
                    <div key={tpl.id} className="py-2 flex items-center justify-between gap-2">
                      {renamingTemplateId === tpl.id ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            value={renameTemplateDraft}
                            onChange={e => setRenameTemplateDraft(e.target.value)}
                            className="flex-1 rounded-lg px-2.5 py-1 text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (renameTemplateDraft.trim() && onUpdateTemplate) {
                                onUpdateTemplate({ ...tpl, name: renameTemplateDraft.trim() });
                              }
                              setRenamingTemplateId(null);
                            }}
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#76ABAE] text-white"
                          >
                            Save
                          </button>
                        </div>
                      ) : confirmDeleteTplId === tpl.id ? (
                        <div className="flex items-center justify-between gap-2 flex-1">
                          <span className="text-[11px] font-semibold text-[var(--accent-tint-fg)]">
                            Delete &ldquo;{tpl.name}&rdquo;?
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTplId(null)}
                              className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--divider)] text-[#5B6570]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteTemplate?.(tpl.id);
                                if (selectedTemplateId === tpl.id) setSelectedTemplateId("");
                                setConfirmDeleteTplId(null);
                              }}
                              className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent-primary)] text-white"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                              {tpl.name}
                            </p>
                            <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">
                              {WORKOUT_TYPE_META[tpl.workoutType].label}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {onUpdateTemplate && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingTemplateId(tpl.id);
                                  setRenameTemplateDraft(tpl.name);
                                }}
                                className="text-[11px] font-semibold text-[#76ABAE] hover:underline"
                              >
                                Rename
                              </button>
                            )}
                            {onDeleteTemplate && (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTplId(tpl.id)}
                                className="text-[11px] font-semibold text-[var(--accent-tint-fg)] hover:underline"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Workout Type Selection */}
          <div>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Workout Type
            </p>
            <WorkoutTypeSelector value={workoutType} onChange={setWorkoutType} compact />
          </div>

          {/* Optional Session Title */}
          <div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Session Title (optional)
            </p>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={defaultName}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
            />
          </div>

          {/* Modality-Specific Fields (No Live Timers) */}
          <div className="pt-2 border-t border-[var(--divider)]">
            {workoutType === "lift" && (
              <LiftTracker
                exercises={exercises}
                onChange={setExercises}
                calWorkouts={calWorkouts}
                customExercises={customExercises}
                onCreateCustomExercise={onCreateCustomExercise}
                isLive={false}
              />
            )}
            {workoutType === "cardio" && (
              <CardioTracker
                cardio={cardio}
                onChange={setCardio}
                durationMin={calculatedDuration}
              />
            )}
            {workoutType === "stretch" && (
              <StretchTracker
                stretches={stretches}
                onChange={setStretches}
                customStretches={customStretches}
                onCreateCustomStretch={onCreateCustomStretch}
              />
            )}
            {workoutType === "sport" && (
              <SportTracker sport={sport} onChange={setSport} />
            )}
          </div>

          {/* Calories Burned Estimate + Manual Override */}
          <div className="pt-3 border-t border-[var(--divider)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Calories Burned
              </p>
              <p className="text-sm font-bold tabular-nums text-[#5B8DEF]">
                {caloriesManual && manualCaloriesInput.trim() !== ""
                  ? `${manualCaloriesInput} kcal (manual)`
                  : `Est. ~${estimatedCalories} kcal`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={caloriesManual ? manualCaloriesInput : ""}
                placeholder={`~${estimatedCalories}`}
                onChange={e => {
                  const raw = e.target.value;
                  if (raw === "") {
                    setCaloriesManual(false);
                    setManualCaloriesInput("");
                  } else {
                    setCaloriesManual(true);
                    setManualCaloriesInput(raw);
                  }
                }}
                aria-label="Override calories burned"
                className="w-28 rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
              />
              {caloriesManual && (
                <button
                  type="button"
                  onClick={() => {
                    setCaloriesManual(false);
                    setManualCaloriesInput("");
                  }}
                  className="text-xs font-semibold text-[#76ABAE] hover:underline"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--divider)] flex-shrink-0 space-y-2.5">
          {saveTplPromptOpen && (
            <div className="flex items-center gap-2 pb-1">
              <input
                value={saveTplName}
                onChange={e => setSaveTplName(e.target.value)}
                placeholder={name.trim() || defaultName}
                className="flex-1 rounded-full px-3.5 py-2 text-xs bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                autoFocus
              />
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="px-4 py-2 rounded-full text-xs font-bold bg-[#76ABAE] text-white"
              >
                Save Template
              </button>
              <button
                type="button"
                onClick={() => setSaveTplPromptOpen(false)}
                className="px-2.5 py-2 text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={!isValidDuration}
              onClick={handleSave}
              className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 transition-all active:scale-[0.98]"
            >
              {isEditing ? "Save Changes" : "Save Past Workout"}
            </button>
            {onSaveTemplate && (
              <button
                type="button"
                onClick={() => {
                  setSaveTplName(name.trim() || defaultName);
                  setSaveTplPromptOpen(o => !o);
                }}
                className="px-4 py-3 rounded-full font-semibold text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] transition-colors flex-shrink-0"
              >
                {saveTplToast ? "✓ Saved" : "Save as Template"}
              </button>
            )}
          </div>

          {isEditing && onDelete && editingWorkout && (
            <div className="pt-2 border-t border-[var(--divider)]">
              {!confirmDeleteWorkout ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteWorkout(true)}
                  className="w-full py-2 rounded-full text-xs font-semibold border border-[var(--accent-primary)]/30 text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] transition-colors"
                >
                  Delete Workout
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-center text-[var(--accent-tint-fg)]">
                    Delete this workout? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWorkout(false)}
                      className="flex-1 py-2 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(editingWorkout.id);
                        onClose();
                      }}
                      className="flex-1 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
