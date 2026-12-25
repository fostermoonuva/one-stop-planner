import type { InsightsDataset } from "./insightsEngine";
import { findDailyWindows } from "./insightsEngine";
import type { WeightLog } from "./healthTypes";
import {
  computeFoodBudgetStatus,
  computeTdeeAndTargets,
  latestWeightInLbs,
  DEFAULT_BODY_PROFILE,
  DEFAULT_KCAL_PER_DRINK,
  type AlcoholLog,
} from "./nutritionEngine";

export interface CoachSnapshot {
  generatedDate: string;
  bodyAndNutrition: {
    latestWeightLbs: number | null;
    avg7dWeightLbs: number | null;
    delta14dWeightLbs: number | null;
    goalMode: string;
    targetCalories: number;
    targetProteinG: number;
    estimatedTdee: number;
    avg7dCalories: number | null;
    avg7dProteinG: number | null;
    mealDaysLogged7d: number;
  };
  alcoholAndRecovery: {
    drinksThisWeek: number;
    drinksLast30d: number;
    weeklyAlcoholKcal: number;
    weeklyAlcoholPctOfDeficit: number | null;
    avg7dSleepHours: number | null;
    avg7dSleepQuality: number | null;
    sleepAvg0DrinkNights: number | null;
    sleepAvg2PlusDrinkNights: number | null;
  };
  fitnessAndSchedule: {
    workoutsLast7d: number;
    workoutsLast30d: number;
    upcoming7dLoad: Record<string, string>;
  };
  foodBudget: {
    hasBudget: boolean;
    limit: number;
    spentThisMonth: number;
    remaining: number;
    safeDailySpend: number;
    daysLeftInMonth: number;
    isOverPace: boolean;
  };
}

function dateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDays(base: Date, delta: number): Date {
  const r = new Date(base);
  r.setDate(r.getDate() + delta);
  return r;
}

function round1(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(1)) : 0;
}

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const val = nums.reduce((a, b) => a + b, 0) / nums.length;
  return Number.isFinite(val) ? round1(val) : null;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Aggregates the user's last 30 days into an anonymized, privacy-safe numeric JSON snapshot.
 * Zero names, emails, merchant descriptions, or personal notes are included.
 */
export function buildCoachSnapshot(
  dataset: InsightsDataset,
  now = new Date()
): CoachSnapshot {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayStr = dateKey(today);
  const d6Ago = dateKey(shiftDays(today, -6));
  const d14Ago = dateKey(shiftDays(today, -14));
  const d20Ago = dateKey(shiftDays(today, -20));
  const d29Ago = dateKey(shiftDays(today, -29));

  const profile = dataset.bodyProfile ?? DEFAULT_BODY_PROFILE;
  const weightLogs: WeightLog[] = dataset.weightLogs ?? [];
  const toLbs = (w: WeightLog) => (w.unit === "kg" ? w.weight * 2.20462 : w.weight);

  const validWeights = weightLogs
    .filter(w => Number.isFinite(w.weight) && w.weight > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  const latestWeightLbs = validWeights.length > 0 ? round1(toLbs(validWeights[0])) : null;
  const curr7Weights = validWeights.filter(w => w.date >= d6Ago && w.date <= todayStr).map(toLbs);
  const priorWeights = validWeights.filter(w => w.date >= d20Ago && w.date <= d14Ago).map(toLbs);

  const avg7dWeightLbs = avg(curr7Weights);
  const avgPriorWeight = avg(priorWeights);
  const delta14dWeightLbs =
    avg7dWeightLbs !== null && avgPriorWeight !== null
      ? round1(avg7dWeightLbs - avgPriorWeight)
      : null;

  const refWeightLbs = latestWeightInLbs(validWeights, latestWeightLbs);
  const tdeeCalc = computeTdeeAndTargets(profile, refWeightLbs);
  const targetCalories = dataset.nutritionGoals?.calories || tdeeCalc.targetCalories;
  const targetProteinG = dataset.nutritionGoals?.protein || tdeeCalc.protein;

  // 7-day average logged calories (incl. standalone alcohol) & protein
  const alcLogs: AlcoholLog[] = dataset.alcoholLogs ?? [];
  const calByDay = new Map<string, number>();
  const proByDay = new Map<string, number>();
  for (const m of dataset.calMeals ?? []) {
    if (m.date >= d6Ago && m.date <= todayStr) {
      calByDay.set(m.date, (calByDay.get(m.date) ?? 0) + (Number(m.calories) || 0));
      proByDay.set(m.date, (proByDay.get(m.date) ?? 0) + (Number(m.protein) || 0));
    }
  }
  for (const a of alcLogs) {
    if (a.countedInMeal === true) continue;
    if (a.date >= d6Ago && a.date <= todayStr) {
      const est = Number(a.estimatedCalories);
      const kcal = Number.isFinite(est) && est > 0 ? est : Math.round((Number(a.drinks) || 0) * DEFAULT_KCAL_PER_DRINK);
      if (kcal > 0) {
        calByDay.set(a.date, (calByDay.get(a.date) ?? 0) + kcal);
      }
    }
  }
  const avg7dCalories = avg(Array.from(calByDay.values()));
  const avg7dProteinG = avg(Array.from(proByDay.values()));

  // Alcohol & Recovery
  const alcWeek = alcLogs.filter(a => a.date >= d6Ago && a.date <= todayStr);
  const alc30 = alcLogs.filter(a => a.date >= d29Ago && a.date <= todayStr);
  const drinksThisWeek = round1(alcWeek.reduce((s, a) => s + (Number(a.drinks) || 0), 0));
  const drinksLast30d = round1(alc30.reduce((s, a) => s + (Number(a.drinks) || 0), 0));
  const weeklyAlcoholKcal = Math.round(
    alcWeek.reduce((s, a) => {
      const est = Number(a.estimatedCalories);
      return s + (Number.isFinite(est) && est > 0 ? est : Math.round((Number(a.drinks) || 0) * DEFAULT_KCAL_PER_DRINK));
    }, 0)
  );
  const weeklyDeficitKcal = Math.abs(profile.weeklyPaceLbs || 0) * 3500;
  const weeklyAlcoholPctOfDeficit =
    weeklyDeficitKcal > 0 ? Math.round((weeklyAlcoholKcal / weeklyDeficitKcal) * 100) : null;

  const drinksByDate = new Map<string, number>();
  for (const a of alcLogs) {
    drinksByDate.set(a.date, (drinksByDate.get(a.date) ?? 0) + (Number(a.drinks) || 0));
  }

  const sleepLogs = dataset.sleepLogs ?? [];
  const sleep7 = sleepLogs.filter(s => s.date >= d6Ago && s.date <= todayStr);
  const avg7dSleepHours = avg(sleep7.map(s => Number(s.hours) || 0));
  const avg7dSleepQuality = avg(sleep7.map(s => Number(s.quality) || 0));

  const sleep30 = sleepLogs.filter(s => s.date >= d29Ago && s.date <= todayStr);
  const sleepAvg0DrinkNights = avg(
    sleep30.filter(s => (drinksByDate.get(s.date) ?? 0) === 0).map(s => Number(s.hours) || 0)
  );
  const sleepAvg2PlusDrinkNights = avg(
    sleep30.filter(s => (drinksByDate.get(s.date) ?? 0) >= 2).map(s => Number(s.hours) || 0)
  );

  // Fitness & Schedule
  const workouts = dataset.calWorkouts ?? [];
  const workoutsLast7d = workouts.filter(w => w.date >= d6Ago && w.date <= todayStr).length;
  const workoutsLast30d = workouts.filter(w => w.date >= d29Ago && w.date <= todayStr).length;

  const upcoming7dLoad: Record<string, string> = {};
  for (let i = 0; i < 7; i++) {
    const dt = shiftDays(today, i);
    const key = dateKey(dt);
    const label = i === 0 ? `Today (${DAY_NAMES[dt.getDay()]})` : DAY_NAMES[dt.getDay()];
    upcoming7dLoad[label] = findDailyWindows(dataset.calEvents ?? [], key).loadRating;
  }

  // Food Budget
  const fb = computeFoodBudgetStatus(
    dataset.budgetCategories ?? [],
    dataset.monthlyBudgetCategories ?? [],
    dataset.categories ?? [],
    dataset.budgetTransactions ?? [],
    today
  );

  return {
    generatedDate: todayStr,
    bodyAndNutrition: {
      latestWeightLbs,
      avg7dWeightLbs,
      delta14dWeightLbs,
      goalMode: profile.goalMode,
      targetCalories,
      targetProteinG,
      estimatedTdee: tdeeCalc.tdee,
      avg7dCalories: avg7dCalories !== null ? Math.round(avg7dCalories) : null,
      avg7dProteinG: avg7dProteinG !== null ? Math.round(avg7dProteinG) : null,
      mealDaysLogged7d: calByDay.size,
    },
    alcoholAndRecovery: {
      drinksThisWeek,
      drinksLast30d,
      weeklyAlcoholKcal,
      weeklyAlcoholPctOfDeficit,
      avg7dSleepHours,
      avg7dSleepQuality,
      sleepAvg0DrinkNights,
      sleepAvg2PlusDrinkNights,
    },
    fitnessAndSchedule: {
      workoutsLast7d,
      workoutsLast30d,
      upcoming7dLoad,
    },
    foodBudget: {
      hasBudget: fb.hasBudget,
      limit: fb.totalAllocated,
      spentThisMonth: fb.totalSpent,
      remaining: fb.remaining,
      safeDailySpend: Math.max(0, fb.dailyRemainingPace),
      daysLeftInMonth: fb.daysLeftInMonth,
      isOverPace: fb.isOverPace,
    },
  };
}
