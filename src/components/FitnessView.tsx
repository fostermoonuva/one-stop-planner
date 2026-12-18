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
    <div className="rounded-2xl p-4 space-y-3 glass-card text-[#141715] dark:text-[#F4F6F5]">
      {/* Workout Section */}
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
          activeWorkout ? "bg-[#EA580C]/15" : latestWorkout ? "bg-[#EA580C]/10" : "bg-[#F3F1EC] dark:bg-[#1E2723]"
        }`}>
          <Dumbbell size={18} className="text-[#EA580C] dark:text-[#FB923C]" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">Workout</p>
          {activeWorkout ? (
            <button onClick={onResumeWorkout} className="w-full text-left active:scale-[0.98] transition-transform">
              <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-sm truncate">{activeWorkout.name}</p>
              <p className="text-[10px] font-semibold text-[#EA580C] dark:text-[#FB923C]">In Progress · tap to resume</p>
            </button>
          ) : latestWorkout ? (
            <div>
              <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-sm truncate">{latestWorkout.name}</p>
              <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10 }}>{isCurrentDay ? "Today" : `${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()}`} · {workoutDuration}m</p>
            </div>
          ) : (
            <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 12 }}>No workout {isCurrentDay ? "yet" : "this day"}</p>
          )}
        </div>
      </div>

      {/* Nutrition Section */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <div className="w-6 h-6 rounded-full flex items-center justify-center bg-[#EA580C]/10">
            <Utensils size={12} className="text-[#EA580C] dark:text-[#FB923C]" />
          </div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">Nutrition</p>
          {isCurrentDay && <span className="font-bold tabular-nums text-[#EA580C] dark:text-[#FB923C]" style={{ fontSize: 13 }}>{totalCal} kcal</span>}
        </div>
        
        {/* Macro Rings */}
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: "Cal", current: totalCal, target: CAL_TARGET, unit: "", color: "var(--color-meal)" },
            { label: "Protein", current: totalPro, target: PRO_TARGET, unit: "g", color: "var(--color-task)" },
            { label: "Carbs", current: totalCarb, target: CARB_TARGET, unit: "g", color: "var(--color-event)" },
            { label: "Fat", current: totalFat, target: FAT_TARGET, unit: "g", color: "var(--color-goal)" },
          ].map(macro => {
            const percent = Math.min((macro.current / macro.target) * 100, 100);
            const circumference = 2 * Math.PI * 18;
            const strokeDashoffset = circumference - (percent / 100) * circumference;
            
            return (
              <div key={macro.label} className="flex flex-col items-center gap-1">
                <div className="relative w-12 h-12">
                  <svg className="w-12 h-12 -rotate-90">
                    <circle
                      cx="24" cy="24" r="18"
                      fill="none"
                      className="stroke-black/[0.06] dark:stroke-white/10"
                      strokeWidth="3"
                    />
                    <circle
                      cx="24" cy="24" r="18"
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
                    <span className="text-[#141715] dark:text-[#F4F6F5] tabular-nums" style={{ fontSize: 9, fontWeight: 700 }}>{Math.round(percent)}%</span>
                  </div>
                </div>
                <span className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10, fontWeight: 600 }}>{macro.label}</span>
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
      <div className="px-5 pt-10 pb-4 flex-shrink-0 flex items-end justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">Training</p>
          <h1 className="text-[#141715] dark:text-[#F4F6F5] font-bold tracking-tight" style={{ fontSize: 22 }}>Workouts</h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onModal("startWorkout")}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] transition-all duration-200 active:scale-[0.98]">
            <Play size={12} fill="currentColor" /> Start
          </button>
          <button onClick={() => onModal("startWorkout")} // In a real app, this might open a specialized "Past Workout" modal
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl font-bold text-xs bg-[#F3F1EC] dark:bg-[#1E2723] text-[#5C6460] dark:text-[#94A09A] active:scale-[0.98] transition-all duration-200">
            <Calendar size={12} /> + Past
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4 md:pb-6 space-y-3" style={{ scrollbarWidth: "none" }}>
        {/* Active workout banner */}
        {activeWorkout && (
          <button onClick={onResumeWorkout} className="w-full rounded-2xl p-4 text-left transition-all duration-200 active:scale-[0.98] bg-[#EA580C]/10 border border-[#EA580C]/25">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 bg-[#EA580C]/15">
                <Dumbbell size={18} className="text-[#EA580C] dark:text-[#FB923C]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">In Progress</p>
                <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-sm truncate">{activeWorkout.name}</p>
                <p className="text-[10px] font-semibold text-[#EA580C] dark:text-[#FB923C] tabular-nums">{activeWorkout.exercises.length} exercises · tap to resume</p>
              </div>
              <WorkoutElapsed startedAt={activeWorkout.startedAt} />
            </div>
          </button>
        )}

        {/* Empty state */}
        {sorted.length === 0 && !activeWorkout && (
          <div className="flex flex-col items-center justify-center h-64 gap-4">
            <div className="w-20 h-20 rounded-full flex items-center justify-center bg-[#EA580C]/10 border border-[#EA580C]/20">
              <Dumbbell size={32} className="text-[#EA580C] dark:text-[#FB923C]" />
            </div>
            <div className="text-center">
              <p className="text-[#141715] dark:text-[#F4F6F5] font-semibold text-sm">No workouts yet</p>
              <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 12, marginTop: 4 }}>Start your first session to track progress</p>
            </div>
            <button onClick={() => onModal("startWorkout")}
              className="px-6 py-3 rounded-xl font-bold text-sm bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] transition-all duration-200 active:scale-[0.98]">
              Start First Workout
            </button>
          </div>
        )}

        {sorted.length > 0 && (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">History</p>
        )}
        {sorted.map(w => {
          const totalSets = w.exercises.reduce((a, e) => a + e.sets.length, 0);
          const doneSets  = w.exercises.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
          const volume    = w.exercises.reduce((a, e) => a + e.sets.filter(s=>s.done).reduce((b,s)=>b+s.wt*s.reps,0), 0);
          const dur       = t2m(w.endTime) - t2m(w.startTime);
          const dateObj   = new Date(w.date + "T00:00:00");
          const label     = isToday(dateObj) ? "Today" : `${MF[dateObj.getMonth()].slice(0,3)} ${dateObj.getDate()}`;
          return (
            <div key={w.id} onClick={() => onDetail("workout", w.id)} className="rounded-2xl p-4 glass-card-interactive text-[#141715] dark:text-[#F4F6F5]" style={{ cursor: "pointer" }}>
              <div className="flex items-start justify-between mb-3">
              <div className="flex-1 min-w-0">
                <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-sm truncate">{w.name}</p>
                <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10, marginTop: 1 }}>{label} · {m2d(t2m(w.startTime))} – {m2d(t2m(w.endTime))}</p>
              </div>
                <div className="rounded-full px-2.5 py-1 ml-2 flex-shrink-0 bg-[#EA580C]/10">
                  <p className="text-[10px] font-bold text-[#EA580C] dark:text-[#FB923C] tabular-nums">{dur}m</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { l: "Exercises", v: w.exercises.length, c: "var(--color-goal)" },
                  { l: "Sets Done",  v: `${doneSets}/${totalSets}`, c: "var(--color-task)" },
                  { l: "Volume",     v: `${volume}lb`, c: "var(--color-workout)" },
                ].map(s => (
                  <div key={s.l} className="rounded-xl py-2 text-center bg-[#F3F1EC] dark:bg-[#1E2723]">
                  <p className="tabular-nums" style={{ color: s.c, fontWeight: 700, fontSize: 12 }}>{s.v}</p>
                  <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10 }}>{s.l}</p>
                  </div>
                ))}
              </div>
              {w.exercises.length > 0 && (
                <div className="mt-3 space-y-1">
                  {w.exercises.slice(0, 3).map(ex => (
                    <div key={ex.id} className="flex items-center justify-between">
                      <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 11 }}>{ex.name}</p>
                      <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10 }}>{ex.sets.length} sets</p>
                    </div>
                  ))}
                  {w.exercises.length > 3 && (
                    <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10 }}>+{w.exercises.length - 3} more</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WorkoutElapsed({ startedAt }: { startedAt: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(t => t + 1), 1000); return () => clearInterval(id); }, []);
  const secs = Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000);
  return <span className="text-sm font-mono font-bold tabular-nums text-[#EA580C] dark:text-[#FB923C]">{fmtT(Math.max(0, secs))}</span>;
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
      <div className="px-5 pt-10 pb-3 flex-shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F3F1EC] dark:bg-[#1E2723] active:scale-[0.98] transition-transform">
            <ChevronLeft size={14} className="text-[#5C6460] dark:text-[#94A09A]" />
          </button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">Nutrition</p>
            <h1 className="text-[#141715] dark:text-[#F4F6F5] font-bold tracking-tight" style={{ fontSize: 18 }}>{MF[selectedDate.getMonth()].slice(0,3)} {selectedDate.getDate()}</h1>
          </div>
          <button onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F3F1EC] dark:bg-[#1E2723] active:scale-[0.98] transition-transform">
            <ChevronRight size={14} className="text-[#5C6460] dark:text-[#94A09A]" />
          </button>
        </div>
        <button onClick={() => onModal("meal")}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] transition-all duration-200 active:scale-[0.98]">
          <Plus size={18} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4 md:pb-6 space-y-4" style={{ scrollbarWidth: "none" }}>
        {todayMeals.length > 0 && (
          <div className="rounded-2xl p-4 glass-card">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-sm tracking-tight">Today's Total</p>
              <p className="font-bold tabular-nums text-[#EA580C] dark:text-[#FB923C]" style={{ fontSize: 15 }}>{totCal} kcal</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[{ l:"Protein", v:totPro, c:"var(--color-task)" }, { l:"Carbs", v:totCarb, c:"var(--color-event)" }, { l:"Fat", v:totFat, c:"var(--color-goal)" }].map(n => (
                <div key={n.l} className="rounded-xl py-2.5 text-center bg-[#F3F1EC] dark:bg-[#1E2723]">
                  <p className="font-bold leading-none tabular-nums" style={{ color: n.c, fontSize: 16 }}>{n.v}g</p>
                  <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10, marginTop: 2 }}>{n.l}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        {MEAL_TYPES.map(type => {
          const meals = todayMeals.filter(m => m.mealType === type);
          return (
            <div key={type}>
              <div className="flex items-center gap-2 mb-2">
                <span>{MEAL_ICONS[type]}</span>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">{type}</p>
                {meals.length > 0 && <span className="text-[10px] font-bold tabular-nums text-[#EA580C] dark:text-[#FB923C]">{meals.reduce((a,m)=>a+m.calories,0)} cal</span>}
              </div>
              {meals.length > 0 ? meals.map(m => (
                <div key={m.id} onClick={() => onDetail("meal", m.id)} className="rounded-2xl p-3.5 mb-2 flex items-start justify-between glass-card-interactive" style={{ cursor: "pointer" }}>
                  <div className="flex-1 min-w-0">
                    <p className="text-[#141715] dark:text-[#F4F6F5] font-semibold text-sm">{m.name}</p>
                    {m.description && <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 11, marginTop: 2 }}>{m.description}</p>}
                    <div className="flex gap-2 mt-1.5 tabular-nums">
                      {[{l:"P",v:m.protein,c:"var(--color-task)"},{l:"C",v:m.carbs,c:"var(--color-event)"},{l:"F",v:m.fat,c:"var(--color-goal)"}].map(n=>(
                        <span key={n.l} style={{ fontSize: 10, color: n.c, fontWeight: 700 }}>{n.l}: {n.v}g</span>
                      ))}
                    </div>
                  </div>
                  <span className="font-bold flex-shrink-0 tabular-nums text-[#EA580C] dark:text-[#FB923C]" style={{ fontSize: 14 }}>{m.calories}</span>
                </div>
              )) : (
                <button onClick={() => onModal("meal")}
                  className="w-full rounded-xl py-3 border border-dashed border-black/10 dark:border-white/15 text-[#5C6460] dark:text-[#94A09A] hover:border-[#2D5A27]/40 dark:hover:border-[#4ADE80]/40 text-xs font-semibold active:scale-[0.98] transition-all duration-200">
                  + Log {type}
                </button>
              )}
            </div>
          );
        })}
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
      {/* Header with tab toggle */}
      <div className="px-5 pt-10 pb-3 flex-shrink-0">
        <div className="flex items-center justify-between mb-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">Fitness</p>
            <h1 className="text-[#141715] dark:text-[#F4F6F5] font-bold tracking-tight" style={{ fontSize: 22 }}>Your Fitness</h1>
          </div>
        </div>
        
        {/* Tab Toggle */}
        <div className="flex rounded-xl p-1 bg-[#F3F1EC] dark:bg-[#1E2723]">
          <button
            onClick={() => setActiveTab("workouts")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
              activeTab === "workouts"
                ? "bg-white dark:bg-[#161D1A] text-[#141715] dark:text-[#F4F6F5] shadow-sm"
                : "text-[#5C6460] dark:text-[#94A09A]"
            }`}>
            <Dumbbell size={16} />
            Workouts
          </button>
          <button
            onClick={() => setActiveTab("nutrition")}
            className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold text-sm transition-all ${
              activeTab === "nutrition"
                ? "bg-white dark:bg-[#161D1A] text-[#141715] dark:text-[#F4F6F5] shadow-sm"
                : "text-[#5C6460] dark:text-[#94A09A]"
            }`}>
            <Utensils size={16} />
            Nutrition & Meals
          </button>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="px-4 flex-shrink-0">
        <FitnessSummaryBanner 
          selectedDate={selectedDate}
          calMeals={calMeals}
          calWorkouts={calWorkouts}
          activeWorkout={activeWorkout}
          onResumeWorkout={onResumeWorkout}
        />
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-hidden mt-3">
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
