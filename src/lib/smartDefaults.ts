import type { CalEvent, CalGoal, CalMeal, CalWorkout, GoalLog, MealType, WorkoutTemplate } from "../app/App";
import { findDailyWindows, getFlexibleWeeklyProgress } from "./insightsEngine";

export interface SlotSuggestion {
  id: string;
  type: "workout" | "goal";
  goalId?: string;
  title: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  label: string; // e.g., "4:15 PM"
  date: string; // YYYY-MM-DD
}

export interface UsualMealSuggestion {
  slot: MealType;
  slotLabel: string;
  name: string;
  totalCalories: number;
  count: number;
  loggedDays: number;
  items: Omit<CalMeal, "id" | "date" | "time" | "mealType">[];
}

export interface UsualWorkoutSuggestion {
  title: string;
  template: WorkoutTemplate | null;
  workoutType: CalWorkout["workoutType"];
  count: number;
}

const SLOT_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
};

function fmtHHMM(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

function fmt12h(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function shiftDateKey(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays, 0, 0, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

export function getCurrentMealSlotByTime(now = new Date()): MealType | null {
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < 11 * 60) return "breakfast";
  if (mins < 15 * 60 + 30) return "lunch";
  if (mins < 21 * 60) return "dinner";
  return null;
}

/**
 * Scans the last 30 days of calMeals for the current time-of-day meal slot.
 * Suggests a repeat meal combo when logged >= 3 times AND >= 40% of logged days in that slot.
 */
export function getUsualMealSuggestion(
  calMeals: CalMeal[],
  todayStr: string,
  now = new Date()
): UsualMealSuggestion | null {
  const slot = getCurrentMealSlotByTime(now);
  if (!slot) return null;

  // Already logged something in this slot today
  if (calMeals.some(m => m.date === todayStr && m.mealType === slot)) {
    return null;
  }

  const cutoff = shiftDateKey(todayStr, -30);
  const byDate = new Map<string, CalMeal[]>();
  for (const m of calMeals) {
    if (m.date < cutoff || m.date >= todayStr || m.mealType !== slot) continue;
    const arr = byDate.get(m.date) ?? [];
    arr.push(m);
    byDate.set(m.date, arr);
  }

  const loggedDays = byDate.size;
  if (loggedDays < 3) return null;

  const comboCounts = new Map<string, { count: number; meals: CalMeal[]; name: string; totalCalories: number }>();
  for (const [, meals] of byDate) {
    const sig = [...meals]
      .map(m => m.name.trim().toLowerCase())
      .sort()
      .join("|");
    const existing = comboCounts.get(sig);
    if (existing) {
      existing.count += 1;
    } else {
      const displayName =
        meals.length === 1
          ? meals[0].name
          : meals.length === 2
          ? `${meals[0].name} & ${meals[1].name}`
          : `${meals[0].name} +${meals.length - 1}`;
      comboCounts.set(sig, {
        count: 1,
        meals,
        name: displayName,
        totalCalories: Math.round(meals.reduce((s, m) => s + (Number(m.calories) || 0), 0)),
      });
    }
  }

  let best: { count: number; meals: CalMeal[]; name: string; totalCalories: number } | null = null;
  for (const entry of comboCounts.values()) {
    if (!best || entry.count > best.count) best = entry;
  }

  if (!best || best.count < 3 || best.count / loggedDays < 0.4) return null;

  return {
    slot,
    slotLabel: SLOT_LABELS[slot],
    name: best.name,
    totalCalories: best.totalCalories,
    count: best.count,
    loggedDays,
    items: best.meals.map(m => ({
      foodId: m.foodId,
      name: m.name,
      description: m.description,
      calories: m.calories,
      protein: m.protein,
      carbs: m.carbs,
      fat: m.fat,
      servings: m.servings,
      servingUnit: m.servingUnit,
      baseCalories: m.baseCalories,
      baseProtein: m.baseProtein,
      baseCarbs: m.baseCarbs,
      baseFat: m.baseFat,
    })),
  };
}

/**
 * Checks the last 6 occurrences of today's weekday in calWorkouts.
 * If the same title / template was used >= 2 times, returns a 1-tap suggestion.
 */
export function getUsualWorkoutSuggestion(
  calWorkouts: CalWorkout[],
  workoutTemplates: WorkoutTemplate[],
  todayStr: string,
  now = new Date()
): UsualWorkoutSuggestion | null {
  if (calWorkouts.some(w => w.date === todayStr)) return null;

  const targetDow = now.getDay();
  const cutoff = shiftDateKey(todayStr, -45);
  const matching = calWorkouts.filter(w => {
    if (w.date < cutoff || w.date >= todayStr) return false;
    const [y, m, d] = w.date.split("-").map(Number);
    return new Date(y, m - 1, d).getDay() === targetDow;
  });

  if (matching.length < 2) return null;

  const counts = new Map<string, { count: number; sample: CalWorkout }>();
  for (const w of matching) {
    const key = w.name.trim().toLowerCase();
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { count: 1, sample: w });
  }

  let best: { count: number; sample: CalWorkout } | null = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry;
  }

  if (!best || best.count < 2) return null;

  const matchedTemplate =
    workoutTemplates.find(t => t.name.trim().toLowerCase() === best!.sample.name.trim().toLowerCase()) ??
    null;

  return {
    title: matchedTemplate?.name || best.sample.name,
    template: matchedTemplate,
    workoutType: best.sample.workoutType,
    count: best.count,
  };
}

/**
 * Generates actionable 1-tap calendar slot suggestions for today
 * (workout slot >= 60m, or flexible weekly goal slot >= 30m).
 */
export function getSlotSuggestions(args: {
  calEvents: CalEvent[];
  calWorkouts: CalWorkout[];
  calGoals: CalGoal[];
  goalLogs: GoalLog[];
  todayStr: string;
  selectedDate: Date;
}): SlotSuggestion[] {
  const { calEvents, calWorkouts, calGoals, goalLogs, todayStr, selectedDate } = args;
  const results: SlotSuggestion[] = [];
  const win = findDailyWindows(calEvents, todayStr);

  const hasWorkoutToday =
    calWorkouts.some(w => w.date === todayStr) ||
    calEvents.some(e => e.startDate === todayStr && /workout|gym|lift|cardio|run/i.test(e.title));

  if (!hasWorkoutToday && win.bestWorkoutWindow && win.bestWorkoutWindow.durationMin >= 60) {
    const startMin = win.bestWorkoutWindow.startMin;
    const endMin = Math.min(win.bestWorkoutWindow.endMin, startMin + 60);
    const startTime = fmtHHMM(startMin);
    const endTime = fmtHHMM(endMin);
    results.push({
      id: `slot-workout-${todayStr}`,
      type: "workout",
      title: "Workout",
      startTime,
      endTime,
      label: fmt12h(startTime),
      date: todayStr,
    });
  }

  // Flexible weekly goal slot suggestion when light/moderate load
  if (results.length < 1 && win.bestWorkoutWindow && win.bestWorkoutWindow.durationMin >= 30) {
    const pendingFlexGoal = calGoals.find(g => {
      if (g.goalType === "target" || g.frequencyType !== "weekly_target") return false;
      const loggedToday = goalLogs.some(l => l.goalId === g.id && l.date === todayStr);
      if (loggedToday) return false;
      const prog = getFlexibleWeeklyProgress(g, goalLogs, selectedDate);
      return !prog.isMet;
    });

    if (pendingFlexGoal) {
      const startMin = win.bestWorkoutWindow.startMin;
      const endMin = Math.min(win.bestWorkoutWindow.endMin, startMin + 30);
      const startTime = fmtHHMM(startMin);
      const endTime = fmtHHMM(endMin);
      results.push({
        id: `slot-goal-${pendingFlexGoal.id}-${todayStr}`,
        type: "goal",
        goalId: pendingFlexGoal.id,
        title: pendingFlexGoal.title,
        startTime,
        endTime,
        label: fmt12h(startTime),
        date: todayStr,
      });
    }
  }

  return results;
}
