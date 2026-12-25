import type { CalEvent, CalMeal, CalTask, CalWorkout, MealType } from "../app/App";
import type { NutritionGoals } from "../data/commonFoods";
import { eventOccursOnDate } from "./recurrence";
import { resolveWorkoutCalories } from "./calorieEstimator";
import { DEFAULT_KCAL_PER_DRINK, type AlcoholLog } from "./nutritionEngine";

export type NutritionRange = "7d" | "30d" | "all";

export interface DailyNutritionPoint {
  dateStr: string;
  dateLabel: string;
  calories: number;
  burned: number;
  netCalories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MacroSplitComparison {
  actual: { proteinPct: number; carbsPct: number; fatPct: number };
  target: { proteinPct: number; carbsPct: number; fatPct: number };
}

export interface MealSlotDistribution {
  mealType: MealType;
  label: string;
  calories: number;
  protein: number;
  caloriesPct: number;
  proteinPct: number;
}

export interface FoodDriverStat {
  name: string;
  count: number;
  totalProtein: number;
  totalCalories: number;
}

export interface NutritionCrossDomain {
  mealLoggedDays: number;
  minRequiredDays: number;
  workoutDays: number;
  restDays: number;
  workoutAvgCal: number | null;
  restAvgCal: number | null;
  workoutProteinHitRate: number | null;
  restProteinHitRate: number | null;
  busyDays: number;
  lightModDays: number;
  busyProteinHitRate: number | null;
  lightModProteinHitRate: number | null;
  busyCalAccuracy: number | null;
  lightModCalAccuracy: number | null;
}

export interface NutritionAnalyticsResult {
  loggedDaysCount: number;
  dailySeries: DailyNutritionPoint[];
  avgDailyCalories: number;
  avgDailyProtein: number;
  proteinHitRatePct: number;
  calorieAccuracyPct: number;
  macroSplit: MacroSplitComparison;
  mealDistribution: MealSlotDistribution[];
  topFrequentFoods: FoodDriverStat[];
  topProteinDrivers: FoodDriverStat[];
  correlations: NutritionCrossDomain;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function shiftDays(d: Date, delta: number): Date {
  const r = new Date(d);
  r.setDate(d.getDate() + delta);
  r.setHours(0, 0, 0, 0);
  return r;
}

function formatShortDate(dateStr: string): string {
  const d = parseDate(dateStr);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function timeMin(t: string): number {
  if (!t || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function eventApplies(e: CalEvent, dateStr: string, _dow: number): boolean {
  return eventOccursOnDate(e, dateStr);
}

function taskApplies(t: CalTask, dateStr: string, dow: number): boolean {
  if (t.repeatDays && t.repeatDays.length > 0) {
    return dateStr >= t.dueDate && t.repeatDays.includes(dow);
  }
  return t.dueDate === dateStr;
}

function calendarWorkloadForDay(calEvents: CalEvent[], calTasks: CalTask[], dateStr: string): "Light" | "Moderate" | "Busy" {
  const d = parseDate(dateStr);
  const dow = d.getDay();
  const events = calEvents.filter(e => eventApplies(e, dateStr, dow));
  const tasks = calTasks.filter(t => taskApplies(t, dateStr, dow));
  let totalMinutes = 0;
  for (const e of events) {
    if (e.allDay || !e.startTime) continue;
    const s = timeMin(e.startTime);
    const end = timeMin(e.endTime);
    if (end > s) totalMinutes += end - s;
    else if (end === s && e.startTime) totalMinutes += 60;
  }
  for (const t of tasks) {
    if (t.dueTime) totalMinutes += 30;
  }
  const hrs = totalMinutes / 60;
  if (hrs <= 2) return "Light";
  if (hrs <= 6) return "Moderate";
  return "Busy";
}

function avg(nums: number[]): number {
  return nums.length === 0 ? 0 : nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function computeNutritionAnalytics(params: {
  calMeals: CalMeal[];
  goals: NutritionGoals;
  range: NutritionRange;
  calWorkouts: CalWorkout[];
  calEvents: CalEvent[];
  calTasks: CalTask[];
  bodyWeightLbs?: number;
  refDate?: Date;
  alcoholLogs?: AlcoholLog[];
}): NutritionAnalyticsResult {
  const { calMeals, goals, range, calWorkouts, calEvents, calTasks, bodyWeightLbs, refDate = new Date(), alcoholLogs = [] } = params;
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);

  const cutoff =
    range === "7d"
      ? toDateKey(shiftDays(today, -6))
      : range === "30d"
      ? toDateKey(shiftDays(today, -29))
      : "0000-00-00";

  const scopedMeals = calMeals.filter(m => m.date >= cutoff && m.date <= todayStr);
  const scopedWorkouts = calWorkouts.filter(w => w.date >= cutoff && w.date <= todayStr);

  // Workout burn per day
  const burnedByDay = new Map<string, number>();
  for (const w of scopedWorkouts) {
    const { calories } = resolveWorkoutCalories(w, bodyWeightLbs);
    burnedByDay.set(w.date, (burnedByDay.get(w.date) ?? 0) + calories);
  }

  // Daily aggregation (incl. standalone alcohol calories; macros stay strictly from calMeals)
  const byDay = new Map<string, { cal: number; pro: number; carb: number; fat: number }>();
  for (const m of scopedMeals) {
    const cur = byDay.get(m.date) ?? { cal: 0, pro: 0, carb: 0, fat: 0 };
    cur.cal += m.calories;
    cur.pro += m.protein;
    cur.carb += m.carbs;
    cur.fat += m.fat;
    byDay.set(m.date, cur);
  }
  for (const a of alcoholLogs) {
    if (a.countedInMeal === true) continue;
    if (a.date >= cutoff && a.date <= todayStr) {
      const est = Number(a.estimatedCalories);
      const kcal = Number.isFinite(est) && est > 0 ? est : Math.round((Number(a.drinks) || 0) * DEFAULT_KCAL_PER_DRINK);
      if (kcal > 0) {
        const cur = byDay.get(a.date) ?? { cal: 0, pro: 0, carb: 0, fat: 0 };
        cur.cal += kcal;
        byDay.set(a.date, cur);
      }
    }
  }

  const dailySeries: DailyNutritionPoint[] = Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateStr, v]) => {
      const consumed = Math.round(v.cal);
      const burned = Math.round(burnedByDay.get(dateStr) ?? 0);
      return {
        dateStr,
        dateLabel: formatShortDate(dateStr),
        calories: consumed,
        burned,
        netCalories: consumed - burned,
        protein: Math.round(v.pro),
        carbs: Math.round(v.carb),
        fat: Math.round(v.fat),
      };
    });

  const loggedDaysCount = dailySeries.length;
  const avgDailyCalories = loggedDaysCount > 0 ? Math.round(avg(dailySeries.map(d => d.calories))) : 0;
  const avgDailyProtein = loggedDaysCount > 0 ? Math.round(avg(dailySeries.map(d => d.protein))) : 0;

  const proteinFloor = goals.protein * 0.9;
  const proteinHitDays = dailySeries.filter(d => d.protein >= proteinFloor).length;
  const proteinHitRatePct = loggedDaysCount > 0 ? Math.round((proteinHitDays / loggedDaysCount) * 100) : 0;

  const calLow = goals.calories * 0.9;
  const calHigh = goals.calories * 1.1;
  const calAccurateDays = dailySeries.filter(d => d.calories >= calLow && d.calories <= calHigh).length;
  const calorieAccuracyPct = loggedDaysCount > 0 ? Math.round((calAccurateDays / loggedDaysCount) * 100) : 0;

  // Actual vs Target Macro Split (% of kcal)
  const totalP = dailySeries.reduce((s, d) => s + d.protein, 0);
  const totalC = dailySeries.reduce((s, d) => s + d.carbs, 0);
  const totalF = dailySeries.reduce((s, d) => s + d.fat, 0);
  const actualMacroKcal = totalP * 4 + totalC * 4 + totalF * 9;
  const actualSplit =
    actualMacroKcal > 0
      ? {
          proteinPct: Math.round(((totalP * 4) / actualMacroKcal) * 100),
          carbsPct: Math.round(((totalC * 4) / actualMacroKcal) * 100),
          fatPct: Math.max(
            0,
            100 -
              Math.round(((totalP * 4) / actualMacroKcal) * 100) -
              Math.round(((totalC * 4) / actualMacroKcal) * 100)
          ),
        }
      : { proteinPct: 0, carbsPct: 0, fatPct: 0 };

  const targetKcal = Math.max(1, goals.protein * 4 + goals.carbs * 4 + goals.fat * 9);
  const targetP = Math.round(((goals.protein * 4) / targetKcal) * 100);
  const targetC = Math.round(((goals.carbs * 4) / targetKcal) * 100);
  const targetSplit = {
    proteinPct: targetP,
    carbsPct: targetC,
    fatPct: Math.max(0, 100 - targetP - targetC),
  };

  // Meal Slot Distribution
  const slots: { id: MealType; label: string }[] = [
    { id: "breakfast", label: "Breakfast" },
    { id: "lunch",     label: "Lunch" },
    { id: "dinner",    label: "Dinner" },
    { id: "snack",     label: "Snacks" },
  ];
  const totScopedCal = scopedMeals.reduce((s, m) => s + m.calories, 0);
  const totScopedPro = scopedMeals.reduce((s, m) => s + m.protein, 0);

  const mealDistribution: MealSlotDistribution[] = slots.map(sl => {
    const items = scopedMeals.filter(m => m.mealType === sl.id);
    const cal = items.reduce((s, m) => s + m.calories, 0);
    const pro = items.reduce((s, m) => s + m.protein, 0);
    return {
      mealType: sl.id,
      label: sl.label,
      calories: cal,
      protein: pro,
      caloriesPct: totScopedCal > 0 ? Math.round((cal / totScopedCal) * 100) : 0,
      proteinPct: totScopedPro > 0 ? Math.round((pro / totScopedPro) * 100) : 0,
    };
  });

  // Top Foods & Protein Drivers
  const foodStats = new Map<string, FoodDriverStat>();
  for (const m of scopedMeals) {
    const key = m.name.trim().toLowerCase();
    const cur = foodStats.get(key) ?? {
      name: m.name.trim(),
      count: 0,
      totalProtein: 0,
      totalCalories: 0,
    };
    cur.count += 1;
    cur.totalProtein += m.protein;
    cur.totalCalories += m.calories;
    foodStats.set(key, cur);
  }
  const allFoodStats = Array.from(foodStats.values());
  const topFrequentFoods = [...allFoodStats]
    .sort((a, b) => b.count - a.count || b.totalCalories - a.totalCalories)
    .slice(0, 5);
  const topProteinDrivers = [...allFoodStats]
    .filter(f => f.totalProtein > 0)
    .sort((a, b) => b.totalProtein - a.totalProtein || b.count - a.count)
    .slice(0, 5);

  // Cross-Domain Correlations
  const workoutDates = new Set(calWorkouts.map(w => w.date));
  const woCal: number[] = [];
  const restCal: number[] = [];
  const woProHits: number[] = [];
  const restProHits: number[] = [];

  const busyProHits: number[] = [];
  const lightModProHits: number[] = [];
  const busyCalHits: number[] = [];
  const lightModCalHits: number[] = [];

  for (const d of dailySeries) {
    const hitPro = d.protein >= proteinFloor ? 1 : 0;
    const hitCal = d.calories >= calLow && d.calories <= calHigh ? 1 : 0;
    if (workoutDates.has(d.dateStr)) {
      woCal.push(d.calories);
      woProHits.push(hitPro);
    } else {
      restCal.push(d.calories);
      restProHits.push(hitPro);
    }

    const load = calendarWorkloadForDay(calEvents, calTasks, d.dateStr);
    if (load === "Busy") {
      busyProHits.push(hitPro);
      busyCalHits.push(hitCal);
    } else {
      lightModProHits.push(hitPro);
      lightModCalHits.push(hitCal);
    }
  }

  return {
    loggedDaysCount,
    dailySeries,
    avgDailyCalories,
    avgDailyProtein,
    proteinHitRatePct,
    calorieAccuracyPct,
    macroSplit: { actual: actualSplit, target: targetSplit },
    mealDistribution,
    topFrequentFoods,
    topProteinDrivers,
    correlations: {
      mealLoggedDays: loggedDaysCount,
      minRequiredDays: 5,
      workoutDays: woCal.length,
      restDays: restCal.length,
      workoutAvgCal: woCal.length > 0 ? Math.round(avg(woCal)) : null,
      restAvgCal: restCal.length > 0 ? Math.round(avg(restCal)) : null,
      workoutProteinHitRate: woProHits.length > 0 ? Math.round(avg(woProHits) * 100) : null,
      restProteinHitRate: restProHits.length > 0 ? Math.round(avg(restProHits) * 100) : null,
      busyDays: busyProHits.length,
      lightModDays: lightModProHits.length,
      busyProteinHitRate: busyProHits.length > 0 ? Math.round(avg(busyProHits) * 100) : null,
      lightModProteinHitRate: lightModProHits.length > 0 ? Math.round(avg(lightModProHits) * 100) : null,
      busyCalAccuracy: busyCalHits.length > 0 ? Math.round(avg(busyCalHits) * 100) : null,
      lightModCalAccuracy: lightModCalHits.length > 0 ? Math.round(avg(lightModCalHits) * 100) : null,
    },
  };
}
