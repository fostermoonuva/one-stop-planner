import { useState, useEffect } from "react";
import { Dumbbell, Utensils, Play, Calendar, MoreHorizontal } from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";
import type { CalMeal, CalWorkout, CalEvent, CalTask, ActiveWO } from "../app/App";
import { dKey, isToday, t2m, m2d, fmtT, MF } from "../app/App";
import { WorkoutInsightsView } from "./WorkoutInsightsView";
import { WORKOUT_TYPE_META } from "./WorkoutTrackers";
import { formatCardioMetrics, formatLateralityLabel } from "../lib/exerciseLibrary";
import { resolveWorkoutCalories } from "../lib/calorieEstimator";
import {
  DEFAULT_NUTRITION_GOALS,
  type NutritionGoals,
} from "../data/commonFoods";
import type { SleepLog } from "../lib/healthTypes";

// ─── Types ────────────────────────────────────────────────────────────────────
type WorkoutsInternalTab = "sessions" | "insights";

interface FitnessViewProps {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calMeals: CalMeal[];
  calWorkouts: CalWorkout[];
  calEvents?: CalEvent[];
  calTasks?: CalTask[];
  activeWorkout: ActiveWO | null;
  onModal: (m: "meal" | "startWorkout" | "pastWorkout") => void;
  onResumeWorkout: () => void;
  onDetail: (kind: "meal" | "workout", id: string) => void;
  onEditWorkout?: (workout: CalWorkout) => void;
  bodyWeightLbs?: number;
  nutritionGoals?: NutritionGoals;
  sleepLogs?: SleepLog[];
  onSaveSleepLog?: (log: SleepLog) => void;
}

// ─── Fitness Summary Banner ───────────────────────────────────────────────────
function FitnessSummaryBanner({ 
  selectedDate, 
  calMeals, 
  calWorkouts, 
  activeWorkout, 
  onResumeWorkout,
  nutritionGoals = DEFAULT_NUTRITION_GOALS,
}: {
  selectedDate: Date;
  calMeals: CalMeal[];
  calWorkouts: CalWorkout[];
  activeWorkout: ActiveWO | null;
  onResumeWorkout: () => void;
  nutritionGoals?: NutritionGoals;
}) {
  const dateStr = dKey(selectedDate);
  const isCurrentDay = isToday(selectedDate);
  
  // Workout info
  const todaysWorkouts = calWorkouts.filter(w => w.date === dateStr);
  const latestWorkout = todaysWorkouts.length > 0 ? todaysWorkouts[todaysWorkouts.length - 1] : null;
  const workoutDuration = latestWorkout ? t2m(latestWorkout.endTime) - t2m(latestWorkout.startTime) : 0;
  
  // Nutrition info
  const todaysMeals = calMeals.filter(m => m.date === dateStr);
  const totalCal = todaysMeals.reduce((a, m) => a + m.calories, 0);
  const totalPro = todaysMeals.reduce((a, m) => a + m.protein, 0);
  const totalCarb = todaysMeals.reduce((a, m) => a + m.carbs, 0);
  const totalFat = todaysMeals.reduce((a, m) => a + m.fat, 0);
  
  const CAL_TARGET = nutritionGoals.calories || 2000;
  const PRO_TARGET = nutritionGoals.protein || 150;
  const CARB_TARGET = nutritionGoals.carbs || 200;
  const FAT_TARGET = nutritionGoals.fat || 65;

  return (
    <div className="py-4 border-y border-[var(--divider)] flex flex-col md:flex-row md:items-center justify-between gap-5 text-[#303841] dark:text-[#EFE8DD]">
      {/* Workout Status */}
      <div className="flex items-center gap-3.5 min-w-0 md:flex-1">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
          activeWorkout ? "bg-[#FF5722]/15" : latestWorkout ? "bg-[#76ABAE]/18" : "bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
        }`}>
          <Dumbbell size={17} className={activeWorkout ? "text-[#FF5722]" : latestWorkout ? "text-[#76ABAE]" : "text-[#5B6570] dark:text-[#9AA5B1]"} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Workout</p>
          {activeWorkout ? (
            <button onClick={onResumeWorkout} className="w-full text-left active:scale-[0.98] transition-transform">
              <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm truncate">{activeWorkout.name}</p>
              <p className="text-xs font-semibold text-[#FF5722]">In Progress · tap to resume</p>
            </button>
          ) : latestWorkout ? (
            <div>
              <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm truncate">{latestWorkout.name}</p>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">{isCurrentDay ? "Today" : `${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()}`} · {workoutDuration}m</p>
            </div>
          ) : (
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No workout {isCurrentDay ? "yet" : "this day"}</p>
          )}
        </div>
      </div>

      {/* Horizontal Hairline (mobile) / Vertical Hairline (desktop) */}
      <div className="h-px w-full md:h-12 md:w-px bg-[var(--divider)] flex-shrink-0" />

      {/* Nutrition Strip */}
      <div className="flex items-center justify-between gap-4 md:flex-[1.3]">
        <div className="hidden sm:block">
          <div className="flex items-center gap-1.5">
            <Utensils size={14} className="text-[#E67E5A]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Nutrition</p>
          </div>
          <p className="text-sm font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD] mt-0.5">{totalCal} kcal</p>
        </div>

        {/* Macro Rings */}
        <div className="grid grid-cols-4 gap-3 sm:gap-4 flex-1 sm:flex-initial">
          {[
            { label: "Cal", current: totalCal, target: CAL_TARGET, color: "#FF5722" },
            { label: "Protein", current: totalPro, target: PRO_TARGET, color: "#E67E5A" },
            { label: "Carbs", current: totalCarb, target: CARB_TARGET, color: "#D99B43" },
            { label: "Fat", current: totalFat, target: FAT_TARGET, color: "#76ABAE" },
          ].map(macro => {
            const percent = Math.min((macro.current / macro.target) * 100, 100);
            const circumference = 2 * Math.PI * 17;
            const strokeDashoffset = circumference - (percent / 100) * circumference;

            return (
              <div key={macro.label} className="flex flex-col items-center gap-1">
                <div className="relative w-11 h-11">
                  <svg className="w-11 h-11 -rotate-90">
                    <circle
                      cx="22" cy="22" r="17"
                      fill="none"
                      stroke="var(--divider)"
                      strokeWidth="3"
                    />
                    <circle
                      cx="22" cy="22" r="17"
                      fill="none"
                      stroke={macro.color}
                      strokeWidth="3"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      strokeLinecap="round"
                      style={{ transition: "stroke-dashoffset 0.5s ease" }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-[#303841] dark:text-[#EFE8DD] tabular-nums text-[9px] font-bold">{Math.round(percent)}%</span>
                  </div>
                </div>
                <span className="text-[#5B6570] dark:text-[#9AA5B1] text-[10px] font-semibold">{macro.label}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Workouts Sub-View ────────────────────────────────────────────────────────
function WorkoutsSubView({ 
  calWorkouts, 
  activeWorkout, 
  onModal, 
  onResumeWorkout, 
  onDetail,
  onEditWorkout,
  bodyWeightLbs,
}: {
  calWorkouts: CalWorkout[];
  activeWorkout: ActiveWO | null;
  onModal: (m: "startWorkout" | "pastWorkout") => void;
  onResumeWorkout: () => void;
  onDetail: (kind: "workout", id: string) => void;
  onEditWorkout?: (workout: CalWorkout) => void;
  bodyWeightLbs?: number;
}) {
  const sorted = [...calWorkouts].sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return b.startTime.localeCompare(a.startTime);
  });

  const activeType = activeWorkout?.workoutType ?? "lift";
  const activeMeta = WORKOUT_TYPE_META[activeType];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-2 pt-6 pb-4 flex-shrink-0 flex items-end justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Training</p>
          <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-xl">Workouts</h2>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onModal("startWorkout")}
            className="flex items-center gap-2 px-4 py-2 rounded-full font-bold text-xs bg-[#FF5722] hover:bg-[#E64A19] text-white transition-all duration-200 active:scale-[0.98]">
            <Play size={12} fill="currentColor" /> Start
          </button>
          <button onClick={() => onModal("pastWorkout")}
            className="flex items-center gap-2 px-3.5 py-2 rounded-full font-semibold text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.98] transition-all duration-200">
            <Calendar size={12} /> + Past
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6 space-y-4" style={{ scrollbarWidth: "none" }}>
        {/* Active workout banner */}
        {activeWorkout && (
          <button onClick={onResumeWorkout} className="w-full py-3.5 border-y border-[#FF5722]/30 text-left transition-all duration-200 active:scale-[0.98]">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${activeMeta.color}20` }}>
                <activeMeta.icon size={16} style={{ color: activeMeta.color }} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: activeMeta.color }}>
                  {activeMeta.label} · {activeWorkout.pausedAt ? "Paused" : "In Progress"}
                </p>
                <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm truncate">{activeWorkout.name}</p>
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  {activeType === "lift"
                    ? `${activeWorkout.exercises.length} exercises`
                    : activeType === "cardio"
                    ? activeWorkout.cardio?.activity || "Cardio"
                    : activeType === "stretch"
                    ? `${activeWorkout.stretches?.length ?? 0} stretches`
                    : `${activeWorkout.sport?.sport || "Sport"} · ${activeWorkout.sport?.sessionType || ""}`}
                  {" · tap to resume"}
                </p>
              </div>
              <WorkoutElapsed
                startedAt={activeWorkout.startedAt}
                pausedAt={activeWorkout.pausedAt}
                accumulatedPausedMs={activeWorkout.accumulatedPausedMs}
              />
            </div>
          </button>
        )}

        {/* Empty state */}
        {sorted.length === 0 && !activeWorkout && (
          <div className="flex flex-col items-center justify-center py-12 gap-4 text-center">
            <div className="w-16 h-16 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
              <Dumbbell size={28} className="text-[#FF5722]" />
            </div>
            <div>
              <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm">No workouts yet</p>
              <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs mt-1">Start a Lift, Cardio, Stretch, or Sport session</p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => onModal("startWorkout")}
                className="px-6 py-2.5 rounded-full font-bold text-sm bg-[#FF5722] hover:bg-[#E64A19] text-white transition-all duration-200 active:scale-[0.98]">
                Start First Workout
              </button>
              <button onClick={() => onModal("pastWorkout")}
                className="px-5 py-2.5 rounded-full font-semibold text-sm bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] active:scale-[0.98]">
                Log Past
              </button>
            </div>
          </div>
        )}

        {sorted.length > 0 && (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">History</p>
        )}
        <div className="divide-y divide-[var(--divider)]">
          {sorted.map(w => {
            const wType = w.workoutType ?? "lift";
            const meta = WORKOUT_TYPE_META[wType];
            const dur = Math.max(0, t2m(w.endTime) - t2m(w.startTime));
            const dateObj = new Date(w.date + "T00:00:00");
            const label = isToday(dateObj) ? "Today" : `${MF[dateObj.getMonth()].slice(0,3)} ${dateObj.getDate()}`;

            const totalSets = w.exercises.reduce((a, e) => a + e.sets.length, 0);
            const doneSets  = w.exercises.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
            const volume    = w.exercises.reduce((a, e) => a + e.sets.filter(s=>s.done).reduce((b,s)=>b+s.wt*s.reps,0), 0);

            const cardioCalc = wType === "cardio" && w.cardio
              ? formatCardioMetrics({
                  activity: w.cardio.activity,
                  durationMin: dur,
                  distanceMiles: w.cardio.distanceMiles,
                  floors: w.cardio.floors,
                })
              : null;

            const stretchList = w.stretches ?? [];
            const avgFeel = stretchList.length > 0
              ? (stretchList.reduce((a, s) => a + s.feelScore, 0) / stretchList.length).toFixed(1)
              : null;
            const calEst = resolveWorkoutCalories(w, bodyWeightLbs);

            return (
              <div key={w.id} onClick={() => onDetail("workout", w.id)} className="py-4 cursor-pointer group">
                <div className="flex items-start justify-between mb-2 gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: `${meta.color}1F`, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                      <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm truncate group-hover:text-[#76ABAE] transition-colors">{w.name}</p>
                    </div>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums text-xs mt-1">{label} · {m2d(t2m(w.startTime))} – {m2d(t2m(w.endTime))}</p>
                  </div>
                  <div className="flex items-center gap-2.5 flex-shrink-0 tabular-nums">
                    {wType === "lift" && (
                      <>
                        <span className="text-xs text-[#76ABAE] font-semibold">{doneSets}/{totalSets} sets</span>
                        <span className="text-xs text-[#E67E5A] font-semibold">{volume} lb</span>
                      </>
                    )}
                    {wType === "cardio" && w.cardio && (
                      <>
                        {w.cardio.distanceMiles ? (
                          <span className="text-xs text-[#76ABAE] font-semibold">{w.cardio.distanceMiles} mi</span>
                        ) : w.cardio.floors ? (
                          <span className="text-xs text-[#76ABAE] font-semibold">{w.cardio.floors} fl</span>
                        ) : null}
                        {cardioCalc?.paceLabel && (
                          <span className="text-xs text-[#E67E5A] font-semibold">{cardioCalc.paceLabel}</span>
                        )}
                      </>
                    )}
                    {wType === "stretch" && (
                      <>
                        <span className="text-xs text-[#7B6D8D] font-semibold">{stretchList.length} stretches</span>
                        {avgFeel && <span className="text-xs text-[#76ABAE] font-semibold">Feel {avgFeel}/5</span>}
                      </>
                    )}
                    {wType === "sport" && w.sport && (
                      <>
                        <span className="text-xs text-[#D99B43] font-semibold">{w.sport.sessionType}</span>
                        <span className="text-xs text-[#76ABAE] font-semibold">{w.sport.intensity}/10</span>
                      </>
                    )}
                    <span className="text-xs font-semibold tabular-nums text-[#E67E5A]">
                      {calEst.isManual ? `${calEst.calories} kcal` : `~${calEst.calories} kcal`}
                    </span>
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#FF5722]">{dur}m</span>
                    {onEditWorkout && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onEditWorkout(w);
                        }}
                        aria-label={`Edit ${w.name}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
                      >
                        <MoreHorizontal size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {wType === "lift" && w.exercises.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                    {w.exercises.slice(0, 3).map(ex => (
                      <p key={ex.id} className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {ex.name}
                        {ex.equipment ? ` (${ex.equipment}${ex.laterality === "single" ? `, ${formatLateralityLabel(ex.laterality)}` : ""})` : ""}{" "}
                        <span className="opacity-70">({ex.sets.length})</span>
                      </p>
                    ))}
                    {w.exercises.length > 3 && (
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">+{w.exercises.length - 3} more</p>
                    )}
                  </div>
                )}

                {wType === "stretch" && stretchList.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                    {stretchList.slice(0, 3).map(st => (
                      <p key={st.id} className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {st.name} <span className="opacity-70">({st.feelScore}/5)</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WorkoutElapsed({
  startedAt,
  pausedAt,
  accumulatedPausedMs = 0,
}: {
  startedAt: string;
  pausedAt?: string | null;
  accumulatedPausedMs?: number;
}) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (pausedAt) return;
    const id = setInterval(() => tick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [pausedAt]);
  const effectiveNow = pausedAt ? new Date(pausedAt).getTime() : Date.now();
  const secs = Math.floor((effectiveNow - new Date(startedAt).getTime() - accumulatedPausedMs) / 1000);
  return <span className="text-sm font-mono font-bold tabular-nums text-[#FF5722]">{fmtT(Math.max(0, secs))}</span>;
}

// ─── Main Fitness View ────────────────────────────────────────────────────────
export default function FitnessView({ 
  selectedDate, 
  setSelectedDate: _setSelectedDate, 
  calMeals, 
  calWorkouts, 
  calEvents = [],
  calTasks = [],
  activeWorkout, 
  onModal, 
  onResumeWorkout, 
  onDetail,
  onEditWorkout,
  bodyWeightLbs,
  nutritionGoals = DEFAULT_NUTRITION_GOALS,
}: FitnessViewProps) {
  const [workoutsTab, setWorkoutsTab] = useState<WorkoutsInternalTab>("sessions");

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header with Workouts | Insights switcher */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Fitness</p>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">Your Workouts</h1>
        </div>
        
        {/* Segmented Pill Control */}
        <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
          <button
            type="button"
            onClick={() => setWorkoutsTab("sessions")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-semibold text-xs transition-all duration-150 active:scale-[0.97] ${
              workoutsTab === "sessions"
                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
            }`}>
            <Dumbbell size={14} strokeWidth={1.8} className={workoutsTab === "sessions" ? "text-[#FF5722]" : ""} />
            Sessions
          </button>
          <button
            type="button"
            onClick={() => setWorkoutsTab("insights")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-semibold text-xs transition-all duration-150 active:scale-[0.97] ${
              workoutsTab === "insights"
                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
            }`}>
            <CompassStarLogo variant="outline" size={14} strokeWidth={1.8} className={workoutsTab === "insights" ? "text-[#76ABAE]" : ""} />
            Insights
          </button>
        </div>
      </div>

      {/* Open Horizontal Metrics Strip */}
      <div className="px-4 md:px-2 flex-shrink-0">
        <FitnessSummaryBanner 
          selectedDate={selectedDate}
          calMeals={calMeals}
          calWorkouts={calWorkouts}
          activeWorkout={activeWorkout}
          onResumeWorkout={onResumeWorkout}
          nutritionGoals={nutritionGoals}
        />
      </div>

      {/* Tab Content */}
      <div key={workoutsTab} className="flex-1 overflow-hidden mt-3 animate-view-fade flex flex-col">
        {workoutsTab === "sessions" ? (
          <WorkoutsSubView 
            calWorkouts={calWorkouts}
            activeWorkout={activeWorkout}
            onModal={onModal}
            onResumeWorkout={onResumeWorkout}
            onDetail={onDetail}
            onEditWorkout={onEditWorkout}
            bodyWeightLbs={bodyWeightLbs}
          />
        ) : (
          <WorkoutInsightsView
            calWorkouts={calWorkouts}
            calEvents={calEvents}
            calTasks={calTasks}
            bodyWeightLbs={bodyWeightLbs}
          />
        )}
      </div>
    </div>
  );
}
