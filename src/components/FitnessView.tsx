import { useState, useEffect } from "react";
import { Dumbbell, Utensils, ChevronLeft, ChevronRight, Plus, Play, Calendar } from "lucide-react";
import type { CalMeal, CalWorkout, ActiveWO, MealType } from "../app/App";
import { dKey, addDays, isToday, t2m, m2d, fmtT, MF } from "../app/App";

// ─── Types ────────────────────────────────────────────────────────────────────
type FitnessTab = "workouts" | "nutrition";

interface FitnessViewProps {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calMeals: CalMeal[];
  calWorkouts: CalWorkout[];
  activeWorkout: ActiveWO | null;
  onModal: (m: "meal" | "startWorkout") => void;
  onResumeWorkout: () => void;
  onDetail: (kind: "meal" | "workout", id: string) => void;
}

// ─── Fitness Summary Banner ───────────────────────────────────────────────────
function FitnessSummaryBanner({ 
  selectedDate, 
  calMeals, 
  calWorkouts, 
  activeWorkout, 
  onResumeWorkout 
}: {
  selectedDate: Date;
  calMeals: CalMeal[];
  calWorkouts: CalWorkout[];
  activeWorkout: ActiveWO | null;
  onResumeWorkout: () => void;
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
  
  // Targets (can be made configurable later)
  const CAL_TARGET = 2000;
  const PRO_TARGET = 150;
  const CARB_TARGET = 200;
  const FAT_TARGET = 65;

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
  onDetail 
}: {
  calWorkouts: CalWorkout[];
  activeWorkout: ActiveWO | null;
  onModal: (m: "startWorkout") => void;
  onResumeWorkout: () => void;
  onDetail: (kind: "workout", id: string) => void;
}) {
  const sorted = [...calWorkouts].sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    return b.startTime.localeCompare(a.startTime);
  });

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
          <button onClick={() => onModal("startWorkout")}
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
              <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 bg-[#FF5722]/15">
                <Dumbbell size={16} className="text-[#FF5722]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF5722]">In Progress</p>
                <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm truncate">{activeWorkout.name}</p>
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">{activeWorkout.exercises.length} exercises · tap to resume</p>
              </div>
              <WorkoutElapsed startedAt={activeWorkout.startedAt} />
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
              <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs mt-1">Start your first session to track progress</p>
            </div>
            <button onClick={() => onModal("startWorkout")}
              className="px-6 py-2.5 rounded-full font-bold text-sm bg-[#FF5722] hover:bg-[#E64A19] text-white transition-all duration-200 active:scale-[0.98]">
              Start First Workout
            </button>
          </div>
        )}

        {sorted.length > 0 && (
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">History</p>
        )}
        <div className="divide-y divide-[var(--divider)]">
          {sorted.map(w => {
            const totalSets = w.exercises.reduce((a, e) => a + e.sets.length, 0);
            const doneSets  = w.exercises.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
            const volume    = w.exercises.reduce((a, e) => a + e.sets.filter(s=>s.done).reduce((b,s)=>b+s.wt*s.reps,0), 0);
            const dur       = t2m(w.endTime) - t2m(w.startTime);
            const dateObj   = new Date(w.date + "T00:00:00");
            const label     = isToday(dateObj) ? "Today" : `${MF[dateObj.getMonth()].slice(0,3)} ${dateObj.getDate()}`;
            return (
              <div key={w.id} onClick={() => onDetail("workout", w.id)} className="py-4 cursor-pointer group">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm truncate group-hover:text-[#76ABAE] transition-colors">{w.name}</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums text-xs mt-0.5">{label} · {m2d(t2m(w.startTime))} – {m2d(t2m(w.endTime))}</p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0 ml-3 tabular-nums">
                    <span className="text-xs text-[#7B6D8D] font-semibold">{w.exercises.length} ex</span>
                    <span className="text-xs text-[#76ABAE] font-semibold">{doneSets}/{totalSets} sets</span>
                    <span className="text-xs text-[#E67E5A] font-semibold">{volume} lb</span>
                    <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#FF5722]">{dur}m</span>
                  </div>
                </div>
                {w.exercises.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                    {w.exercises.slice(0, 3).map(ex => (
                      <p key={ex.id} className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {ex.name} <span className="opacity-70">({ex.sets.length})</span>
                      </p>
                    ))}
                    {w.exercises.length > 3 && (
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">+{w.exercises.length - 3} more</p>
                    )}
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

function WorkoutElapsed({ startedAt }: { startedAt: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(t => t + 1), 1000); return () => clearInterval(id); }, []);
  const secs = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  return <span className="text-sm font-mono font-bold tabular-nums text-[#FF5722]">{fmtT(Math.max(0, secs))}</span>;
}

// ─── Nutrition Sub-View ───────────────────────────────────────────────────────
function NutritionSubView({ 
  selectedDate, 
  setSelectedDate, 
  calMeals, 
  onModal, 
  onDetail 
}: {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calMeals: CalMeal[];
  onModal: (m: "meal") => void;
  onDetail: (kind: "meal", id: string) => void;
}) {
  const todayMeals = calMeals.filter(m => m.date === dKey(selectedDate));
  const totCal  = todayMeals.reduce((a, m) => a + m.calories, 0);
  const totPro  = todayMeals.reduce((a, m) => a + m.protein, 0);
  const totCarb = todayMeals.reduce((a, m) => a + m.carbs, 0);
  const totFat  = todayMeals.reduce((a, m) => a + m.fat, 0);
  const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
  const MEAL_ICONS: Record<MealType, string> = { breakfast: "🌅", lunch: "🌤", dinner: "🌙", snack: "🍎" };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-2 pt-6 pb-4 flex-shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.98] transition-transform">
            <ChevronLeft size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Nutrition</p>
            <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-lg">{MF[selectedDate.getMonth()].slice(0,3)} {selectedDate.getDate()}</h2>
          </div>
          <button onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.98] transition-transform">
            <ChevronRight size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>
        <button onClick={() => onModal("meal")}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white text-xs font-bold transition-all duration-200 active:scale-[0.98]">
          <Plus size={14} /> Log Meal
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6 space-y-6" style={{ scrollbarWidth: "none" }}>
        {todayMeals.length > 0 && (
          <div className="pb-4 border-b border-[var(--divider)]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Today's Total</p>
              <p className="font-bold tabular-nums text-[#FF5722] text-sm">{totCal} kcal</p>
            </div>
            <div className="grid grid-cols-3 gap-4 tabular-nums">
              {[{ l:"Protein", v:totPro, c:"#E67E5A" }, { l:"Carbs", v:totCarb, c:"#D99B43" }, { l:"Fat", v:totFat, c:"#76ABAE" }].map(n => (
                <div key={n.l}>
                  <p className="font-bold leading-none text-base" style={{ color: n.c }}>{n.v}g</p>
                  <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs mt-1">{n.l}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="divide-y divide-[var(--divider)]">
          {MEAL_TYPES.map(type => {
            const meals = todayMeals.filter(m => m.mealType === type);
            return (
              <div key={type} className="py-4 first:pt-0">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span>{MEAL_ICONS[type]}</span>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">{type}</p>
                  </div>
                  {meals.length > 0 && <span className="text-xs font-semibold tabular-nums text-[#FF5722]">{meals.reduce((a,m)=>a+m.calories,0)} kcal</span>}
                </div>
                {meals.length > 0 ? (
                  <div className="divide-y divide-[var(--divider)]">
                    {meals.map(m => (
                      <div key={m.id} onClick={() => onDetail("meal", m.id)} className="py-2.5 flex items-start justify-between cursor-pointer group">
                        <div className="flex-1 min-w-0">
                          <p className="text-[#303841] dark:text-[#EFE8DD] font-medium text-sm group-hover:text-[#76ABAE] transition-colors">{m.name}</p>
                          {m.description && <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs mt-0.5">{m.description}</p>}
                          <div className="flex gap-3 mt-1 tabular-nums">
                            {[{l:"P",v:m.protein,c:"#E67E5A"},{l:"C",v:m.carbs,c:"#D99B43"},{l:"F",v:m.fat,c:"#76ABAE"}].map(n=>(
                              <span key={n.l} className="text-[11px] font-semibold" style={{ color: n.c }}>{n.l}: {n.v}g</span>
                            ))}
                          </div>
                        </div>
                        <span className="font-bold flex-shrink-0 tabular-nums text-[#FF5722] text-sm">{m.calories}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button onClick={() => onModal("meal")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] hover:border-[#76ABAE] text-xs font-semibold active:scale-[0.97] transition-all duration-150">
                    + Log {type}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Main Fitness View ────────────────────────────────────────────────────────
export default function FitnessView({ 
  selectedDate, 
  setSelectedDate, 
  calMeals, 
  calWorkouts, 
  activeWorkout, 
  onModal, 
  onResumeWorkout, 
  onDetail 
}: FitnessViewProps) {
  const [activeTab, setActiveTab] = useState<FitnessTab>("workouts");

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header with minimal segmented pill toggle */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Fitness</p>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">Your Fitness</h1>
        </div>
        
        {/* Segmented Pill Control */}
        <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
          <button
            onClick={() => setActiveTab("workouts")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-semibold text-xs transition-all duration-150 active:scale-[0.97] ${
              activeTab === "workouts"
                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
            }`}>
            <Dumbbell size={14} className={activeTab === "workouts" ? "text-[#76ABAE]" : ""} />
            Workouts
          </button>
          <button
            onClick={() => setActiveTab("nutrition")}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-full font-semibold text-xs transition-all duration-150 active:scale-[0.97] ${
              activeTab === "nutrition"
                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
            }`}>
            <Utensils size={14} className={activeTab === "nutrition" ? "text-[#76ABAE]" : ""} />
            Nutrition & Meals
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
        />
      </div>

      {/* Tab Content */}
      <div key={activeTab} className="flex-1 overflow-hidden mt-3 animate-view-fade">
        {activeTab === "workouts" ? (
          <WorkoutsSubView 
            calWorkouts={calWorkouts}
            activeWorkout={activeWorkout}
            onModal={onModal}
            onResumeWorkout={onResumeWorkout}
            onDetail={onDetail}
          />
        ) : (
          <NutritionSubView 
            selectedDate={selectedDate}
            setSelectedDate={setSelectedDate}
            calMeals={calMeals}
            onModal={onModal}
            onDetail={onDetail}
          />
        )}
      </div>
    </div>
  );
}
