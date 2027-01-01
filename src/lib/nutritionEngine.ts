import type { CalMeal } from "../app/App";
import type { WeightLog } from "./healthTypes";
import type { NutritionGoals } from "../data/commonFoods";
import type {
  BudgetCategory,
  BudgetTransaction,
  Category,
  MonthlyBudgetCategory,
} from "../components/BudgetView";

export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type GoalMode = "cut" | "maintain" | "lean_bulk";
export type BiologicalSex = "male" | "female";

export interface BodyProfile {
  heightCm: number;
  age: number;
  sex: BiologicalSex;
  activityLevel: ActivityLevel;
  goalMode: GoalMode;
  goalWeightLbs: number;
  weeklyPaceLbs: number; // e.g., -1.0, -0.5, 0, +0.5
  adaptiveEnabled: boolean;
}

export interface AlcoholLog {
  id: string; // RFC-4122 UUID
  date: string; // YYYY-MM-DD (local date)
  drinks: number; // 0.5 increments
  estimatedCalories: number; // defaults to 120 kcal/drink
  drinkType?: string;
  notes?: string;
  countedInMeal?: boolean; // true when auto-logged from a meal in calMeals
}

export interface DailyNutritionTotals {
  foodCalories: number;
  alcoholCalories: number;
  totalConsumedCalories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * Single source of truth for daily calorie & macro totals.
 * Includes standalone alcoholLogs (where countedInMeal !== true) in consumed calories,
 * while keeping protein, carbs, and fat strictly from calMeals.
 */
export function getDailyNutritionTotals(
  date: string,
  calMeals: CalMeal[],
  alcoholLogs: AlcoholLog[] = []
): DailyNutritionTotals {
  let foodCalories = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  for (const m of calMeals) {
    if (m.date !== date) continue;
    foodCalories += Number(m.calories) || 0;
    protein += Number(m.protein) || 0;
    carbs += Number(m.carbs) || 0;
    fat += Number(m.fat) || 0;
  }

  let alcoholCalories = 0;
  for (const log of alcoholLogs) {
    if (log.date !== date || log.countedInMeal === true) continue;
    const est = Number(log.estimatedCalories);
    const fallback = Math.round((Number(log.drinks) || 0) * DEFAULT_KCAL_PER_DRINK);
    alcoholCalories += Number.isFinite(est) && est > 0 ? est : fallback;
  }

  return {
    foodCalories: Math.round(foodCalories),
    alcoholCalories: Math.round(alcoholCalories),
    totalConsumedCalories: Math.round(foodCalories + alcoholCalories),
    protein,
    carbs,
    fat,
  };
}

export const DEFAULT_BODY_PROFILE: BodyProfile = {
  heightCm: 178,
  age: 26,
  sex: "male",
  activityLevel: "moderate",
  goalMode: "cut",
  goalWeightLbs: 170,
  weeklyPaceLbs: -0.75,
  adaptiveEnabled: true,
};

export const DEFAULT_KCAL_PER_DRINK = 120;

export const ACTIVITY_META: Record<ActivityLevel, { label: string; multiplier: number; hint: string }> = {
  sedentary:   { label: "Sedentary",         multiplier: 1.2,   hint: "Desk job, little exercise" },
  light:       { label: "Light (1–3d/wk)",   multiplier: 1.375, hint: "1–3 workouts/week" },
  moderate:    { label: "Moderate (3–5d/wk)",multiplier: 1.55,  hint: "3–5 workouts/week" },
  active:      { label: "Active (6–7d/wk)",  multiplier: 1.725, hint: "6–7 workouts/week" },
  very_active: { label: "Very Active",       multiplier: 1.9,   hint: "Hard training / physical job" },
};

export const ALCOHOL_KEYWORDS = [
  "beer", "wine", "ipa", "seltzer", "vodka", "tequila", "whiskey",
  "cocktail", "bourbon", "gin", "rum", "margarita", "martini", "lager", "stout", "cider",
];

export function detectAlcoholKeyword(text: string): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  for (const kw of ALCOHOL_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}s?\\b`, "i");
    if (regex.test(lower)) return kw;
  }
  return null;
}

export function cmToFtIn(cm: number): { ft: number; inches: number } {
  const safeCm = Number.isFinite(cm) && cm > 0 ? cm : 178;
  const totalIn = safeCm / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inches = Math.round(totalIn - ft * 12);
  if (inches === 12) return { ft: ft + 1, inches: 0 };
  return { ft, inches };
}

export function ftInToCm(ft: number, inches: number): number {
  const totalIn = Math.max(36, Math.min(96, (ft || 0) * 12 + (inches || 0)));
  return Number((totalIn * 2.54).toFixed(1));
}

export function latestWeightInLbs(weightLogs: WeightLog[], fallbackLbs?: number | null): number {
  if (weightLogs.length > 0) {
    const sorted = [...weightLogs].sort((a, b) => b.date.localeCompare(a.date));
    const latest = sorted[0];
    if (Number.isFinite(latest.weight) && latest.weight > 0) {
      return latest.unit === "kg" ? latest.weight * 2.20462 : latest.weight;
    }
  }
  if (fallbackLbs && Number.isFinite(fallbackLbs) && fallbackLbs > 0) return fallbackLbs;
  return 170;
}

export interface CalculatedMacroTargets {
  bmr: number;
  tdee: number;
  targetCalories: number;
  dailyDeficit: number; // positive = deficit, negative = surplus
  protein: number;
  carbs: number;
  fat: number;
  usedWeightLbs: number;
}

/**
 * Deterministic Mifflin-St Jeor TDEE & macro target calculation.
 * Guarded against NaN / Infinity / zero weights.
 */
export function computeTdeeAndTargets(
  profile: BodyProfile,
  weightLbs: number
): CalculatedMacroTargets {
  const safeWeightLbs = Number.isFinite(weightLbs) && weightLbs > 40 ? weightLbs : 170;
  const weightKg = safeWeightLbs * 0.45359237;
  const heightCm = Number.isFinite(profile.heightCm) && profile.heightCm > 90 ? profile.heightCm : 178;
  const age = Number.isFinite(profile.age) && profile.age >= 13 && profile.age <= 110 ? profile.age : 26;

  // Mifflin-St Jeor
  const sexOffset = profile.sex === "male" ? 5 : -161;
  const bmrRaw = 10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset;
  const bmr = Math.max(1000, Math.round(bmrRaw));

  const multiplier = ACTIVITY_META[profile.activityLevel]?.multiplier ?? 1.55;
  const tdee = Math.max(1200, Math.round(bmr * multiplier));

  const pace =
    profile.goalMode === "maintain"
      ? 0
      : Number.isFinite(profile.weeklyPaceLbs)
      ? profile.weeklyPaceLbs
      : profile.goalMode === "cut"
      ? -0.75
      : 0.5;

  const dailyDelta = Math.round(pace * 500); // ~500 kcal/day per 1 lb/week
  const floor = profile.sex === "male" ? 1400 : 1200;
  const targetCalories = Math.max(floor, Math.round((tdee + dailyDelta) / 10) * 10);
  const dailyDeficit = tdee - targetCalories;

  // Protein: 0.8–1.0 g/lb of goal weight (1.0 for cut, 0.9 for maintain, 0.85 for lean bulk)
  const goalWt =
    Number.isFinite(profile.goalWeightLbs) && profile.goalWeightLbs > 60
      ? profile.goalWeightLbs
      : safeWeightLbs;
  const proPerLb = profile.goalMode === "cut" ? 1.0 : profile.goalMode === "maintain" ? 0.9 : 0.85;
  const protein = Math.max(60, Math.round((goalWt * proPerLb) / 5) * 5);

  // Fat: ~25% of target calories (min 40g)
  const fat = Math.max(40, Math.round((targetCalories * 0.25) / 9 / 5) * 5);

  // Carbs: remaining calories
  const remainingKcal = Math.max(0, targetCalories - protein * 4 - fat * 9);
  const carbs = Math.max(40, Math.round(remainingKcal / 4 / 5) * 5);

  return {
    bmr,
    tdee,
    targetCalories,
    dailyDeficit,
    protein,
    carbs,
    fat,
    usedWeightLbs: Number(safeWeightLbs.toFixed(1)),
  };
}

export function buildNutritionGoalsFromTargets(
  targets: CalculatedMacroTargets,
  existing: NutritionGoals
): NutritionGoals {
  return {
    ...existing,
    calories: targets.targetCalories,
    protein: targets.protein,
    carbs: targets.carbs,
    fat: targets.fat,
    mode:
      targets.dailyDeficit > 150
        ? "cut"
        : targets.dailyDeficit < -150
        ? "lean_bulk"
        : "maintain",
  };
}

export interface AdaptiveAdjustmentResult {
  hasEnoughData: boolean;
  loggedWeightDays: number;
  loggedMealDays: number;
  currentAvgWeight: number | null;
  priorAvgWeight: number | null;
  observedWeeklyChangeLbs: number | null;
  avgDailyCalories: number | null;
  estimatedTrueTdee: number | null;
  suggestedAdjustmentKcal: number; // e.g., -125, +100
  message: string;
}

function toKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * 14-day adaptive loop: compares current 7-day weight average vs. 2 weeks ago
 * against average logged calories to estimate True TDEE and suggest a kcal adjustment.
 */
export function computeAdaptiveAdjustment(
  profile: BodyProfile,
  weightLogs: WeightLog[],
  calMeals: CalMeal[],
  now = new Date(),
  alcoholLogs: AlcoholLog[] = []
): AdaptiveAdjustmentResult {
  const empty: AdaptiveAdjustmentResult = {
    hasEnoughData: false,
    loggedWeightDays: 0,
    loggedMealDays: 0,
    currentAvgWeight: null,
    priorAvgWeight: null,
    observedWeeklyChangeLbs: null,
    avgDailyCalories: null,
    estimatedTrueTdee: null,
    suggestedAdjustmentKcal: 0,
    message: "",
  };

  if (!profile.adaptiveEnabled) return empty;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const shift = (days: number) => {
    const r = new Date(today);
    r.setDate(r.getDate() + days);
    return toKey(r);
  };

  const currStart = shift(-6);
  const currEnd = shift(0);
  const priorStart = shift(-20);
  const priorEnd = shift(-14);
  const mealWindowStart = shift(-13);

  const toLbs = (w: WeightLog) => (w.unit === "kg" ? w.weight * 2.20462 : w.weight);

  const currWeights = weightLogs.filter(w => w.date >= currStart && w.date <= currEnd && w.weight > 0);
  const priorWeights = weightLogs.filter(w => w.date >= priorStart && w.date <= priorEnd && w.weight > 0);

  const mealByDay = new Map<string, number>();
  for (const m of calMeals) {
    if (m.date >= mealWindowStart && m.date <= currEnd && Number.isFinite(m.calories)) {
      mealByDay.set(m.date, (mealByDay.get(m.date) ?? 0) + m.calories);
    }
  }
  for (const a of alcoholLogs) {
    if (a.countedInMeal === true) continue;
    if (a.date >= mealWindowStart && a.date <= currEnd) {
      const est = Number(a.estimatedCalories);
      const kcal = Number.isFinite(est) && est > 0 ? est : Math.round((Number(a.drinks) || 0) * DEFAULT_KCAL_PER_DRINK);
      if (kcal > 0) {
        mealByDay.set(a.date, (mealByDay.get(a.date) ?? 0) + kcal);
      }
    }
  }

  const distinctWeightDays = new Set(weightLogs.filter(w => w.date >= priorStart && w.date <= currEnd).map(w => w.date)).size;
  const distinctMealDays = mealByDay.size;

  if (currWeights.length < 3 || priorWeights.length < 2 || distinctMealDays < 10) {
    return {
      ...empty,
      loggedWeightDays: distinctWeightDays,
      loggedMealDays: distinctMealDays,
    };
  }

  const currAvg = currWeights.reduce((s, w) => s + toLbs(w), 0) / currWeights.length;
  const priorAvg = priorWeights.reduce((s, w) => s + toLbs(w), 0) / priorWeights.length;
  const observedWeeklyChangeLbs = (currAvg - priorAvg) / 2; // 2-week span

  const mealTotals = Array.from(mealByDay.values());
  const avgDailyCalories = mealTotals.reduce((a, b) => a + b, 0) / mealTotals.length;

  // True TDEE = avg intake - (daily weight change in kcal)
  const dailyEnergyImbalance = observedWeeklyChangeLbs * 500;
  const estimatedTrueTdee = Math.max(1100, Math.round(avgDailyCalories - dailyEnergyImbalance));

  const targetPace = profile.goalMode === "maintain" ? 0 : profile.weeklyPaceLbs;
  const paceGapLbs = targetPace - observedWeeklyChangeLbs;
  const rawAdj = paceGapLbs * 500;
  // Clamp to safe adjustment range and round to nearest 25 kcal
  const clamped = Math.max(-300, Math.min(300, rawAdj));
  const suggestedAdjustmentKcal = Math.round(clamped / 25) * 25;

  let message = "";
  if (Math.abs(suggestedAdjustmentKcal) < 75) {
    message = `Weight trend (${observedWeeklyChangeLbs > 0 ? "+" : ""}${observedWeeklyChangeLbs.toFixed(2)} lb/wk) is right on track with your target.`;
  } else if (suggestedAdjustmentKcal < 0) {
    const label = Math.abs(observedWeeklyChangeLbs) < 0.2 ? "Weight trend is flat" : "Losing slower than target";
    message = `${label} — suggested adjustment: ${suggestedAdjustmentKcal} kcal/day (est. TDEE ${estimatedTrueTdee} kcal).`;
  } else {
    const label = Math.abs(observedWeeklyChangeLbs) < 0.2 ? "Weight trend is flat" : "Losing faster than target";
    message = `${label} — suggested adjustment: +${suggestedAdjustmentKcal} kcal/day (est. TDEE ${estimatedTrueTdee} kcal).`;
  }

  return {
    hasEnoughData: true,
    loggedWeightDays: distinctWeightDays,
    loggedMealDays: distinctMealDays,
    currentAvgWeight: Number(currAvg.toFixed(1)),
    priorAvgWeight: Number(priorAvg.toFixed(1)),
    observedWeeklyChangeLbs: Number(observedWeeklyChangeLbs.toFixed(2)),
    avgDailyCalories: Math.round(avgDailyCalories),
    estimatedTrueTdee,
    suggestedAdjustmentKcal,
    message,
  };
}

// ─── Food & Alcohol Budget Loop ───────────────────────────────────────────────

const FOOD_BUDGET_PATTERNS = [
  "groceries", "grocery", "dining", "food", "restaurant", "restaurants",
  "alcohol", "bar", "bars", "takeout", "eat", "cafe", "coffee", "drinks",
];

const ALCOHOL_BUDGET_PATTERNS = ["alcohol", "bar", "bars", "drinks", "liquor", "wine", "beer"];

export function isFoodBudgetCategoryName(name?: string | null): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return FOOD_BUDGET_PATTERNS.some(p => lower.includes(p));
}

export function isAlcoholBudgetCategoryName(name?: string | null): boolean {
  if (!name) return false;
  const lower = name.toLowerCase();
  return ALCOHOL_BUDGET_PATTERNS.some(p => lower.includes(p));
}

export interface FoodBudgetStatus {
  hasBudget: boolean;
  totalAllocated: number;
  totalSpent: number;
  remaining: number;
  daysLeftInMonth: number;
  dailyRemainingPace: number;
  expectedDailyPace: number;
  isOverPace: boolean;
  alcoholSpentThisMonth: number;
  matchedCategoryNames: string[];
}

export function computeFoodBudgetStatus(
  budgetCategories: BudgetCategory[] = [],
  monthlyBudgetCategories: MonthlyBudgetCategory[] = [],
  categories: Category[] = [],
  budgetTransactions: BudgetTransaction[] = [],
  now = new Date()
): FoodBudgetStatus {
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeftInMonth = Math.max(1, daysInMonth - now.getDate() + 1);

  const foodCatIds = new Set<string>();
  const alcoholCatIds = new Set<string>();
  const matchedNames = new Set<string>();
  let totalAllocated = 0;

  const catById = new Map<string, Category>();
  for (const c of categories) catById.set(c.id, c);

  // Modern monthlyBudgetCategories
  const monthRows = monthlyBudgetCategories.filter(m => m.monthKey === monthKey);
  if (monthRows.length > 0) {
    for (const row of monthRows) {
      const cat = catById.get(row.categoryId);
      const name = cat?.name ?? "";
      if (isFoodBudgetCategoryName(name)) {
        foodCatIds.add(row.categoryId);
        matchedNames.add(name);
        totalAllocated += Number(row.allocatedAmount) || 0;
      }
      if (isAlcoholBudgetCategoryName(name)) {
        alcoholCatIds.add(row.categoryId);
      }
    }
  } else {
    // Legacy budgetCategories fallback
    for (const bc of budgetCategories) {
      if (isFoodBudgetCategoryName(bc.name)) {
        foodCatIds.add(bc.id);
        matchedNames.add(bc.name);
        totalAllocated += Number(bc.monthlyCap) || 0;
      }
      if (isAlcoholBudgetCategoryName(bc.name)) {
        alcoholCatIds.add(bc.id);
      }
    }
  }

  let totalSpent = 0;
  let alcoholSpentThisMonth = 0;

  for (const tx of budgetTransactions) {
    if (tx.type !== "expense" || tx.excludeFromBudget || !tx.date?.startsWith(monthKey)) continue;
    if (tx.categoryId && categories.find(c => c.id === tx.categoryId)?.excludeFromBudget) continue;
    const txCat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
    const descMatch = isFoodBudgetCategoryName(tx.description);
    const alcDescMatch = isAlcoholBudgetCategoryName(tx.description);

    if (
      (tx.categoryId && foodCatIds.has(tx.categoryId)) ||
      (txCat && isFoodBudgetCategoryName(txCat.name)) ||
      descMatch
    ) {
      totalSpent += Number(tx.amount) || 0;
    }

    if (
      (tx.categoryId && alcoholCatIds.has(tx.categoryId)) ||
      (txCat && isAlcoholBudgetCategoryName(txCat.name)) ||
      alcDescMatch
    ) {
      alcoholSpentThisMonth += Number(tx.amount) || 0;
    }
  }

  const remaining = totalAllocated - totalSpent;
  const dailyRemainingPace = remaining / daysLeftInMonth;
  const expectedDailyPace = totalAllocated > 0 ? totalAllocated / daysInMonth : 0;
  const isOverPace = totalAllocated > 0 && (remaining < 0 || dailyRemainingPace < expectedDailyPace * 0.85);

  return {
    hasBudget: totalAllocated > 0,
    totalAllocated: Number(totalAllocated.toFixed(2)),
    totalSpent: Number(totalSpent.toFixed(2)),
    remaining: Number(remaining.toFixed(2)),
    daysLeftInMonth,
    dailyRemainingPace: Number(dailyRemainingPace.toFixed(2)),
    expectedDailyPace: Number(expectedDailyPace.toFixed(2)),
    isOverPace,
    alcoholSpentThisMonth: Number(alcoholSpentThisMonth.toFixed(2)),
    matchedCategoryNames: Array.from(matchedNames),
  };
}
