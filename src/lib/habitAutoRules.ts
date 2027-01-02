import { getDailyNutritionTotals, type AlcoholLog } from "./nutritionEngine";
import type { HydrationLog, SleepLog } from "./healthTypes";
import type { CalMeal, CalWorkout } from "../app/App";
import type { BudgetTransaction, Category } from "../components/BudgetView";
import type { NutritionGoals } from "../data/commonFoods";

export type HabitAutoRuleType =
  | "manual"
  | "workout_logged"
  | "protein_target"
  | "calorie_target"
  | "hydration_target"
  | "sleep_hours"
  | "zero_alcohol"
  | "no_dining_spend";

export interface HabitAutoRule {
  type: HabitAutoRuleType;
  threshold?: number; // e.g., 7 (hours), 90 (% of protein/calorie target), 8 (cups)
  workoutModality?: "any" | "lift" | "cardio" | "stretch" | "sport";
}

export interface HabitAutoEvalContext {
  calWorkouts: CalWorkout[];
  calMeals: CalMeal[];
  alcoholLogs?: AlcoholLog[];
  hydrationLogs?: HydrationLog[];
  sleepLogs?: SleepLog[];
  budgetTransactions?: BudgetTransaction[];
  categories?: Category[];
  nutritionGoals?: NutritionGoals;
}

export interface HabitAutoEvalResult {
  met: boolean;
  badge: string;
  detail: string;
}

export const HABIT_AUTO_RULE_OPTIONS: {
  value: HabitAutoRuleType;
  label: string;
  shortLabel: string;
}[] = [
  { value: "manual", label: "Manual (check off yourself)", shortLabel: "Manual" },
  { value: "workout_logged", label: "Auto: Workout logged", shortLabel: "Workout" },
  { value: "protein_target", label: "Auto: Protein target (%)", shortLabel: "Protein" },
  { value: "calorie_target", label: "Auto: Within calorie target (%)", shortLabel: "Calories" },
  { value: "hydration_target", label: "Auto: Hydration cups", shortLabel: "Water" },
  { value: "sleep_hours", label: "Auto: Sleep hours", shortLabel: "Sleep" },
  { value: "zero_alcohol", label: "Auto: Zero alcohol logged", shortLabel: "0 Drinks" },
  { value: "no_dining_spend", label: "Auto: No dining out spend", shortLabel: "No Dining" },
];

export function formatHabitAutoRuleBadge(rule?: HabitAutoRule | null): string | null {
  if (!rule || rule.type === "manual") return null;
  switch (rule.type) {
    case "workout_logged": {
      const m = rule.workoutModality ?? "any";
      return m === "any" ? "Auto · Workout" : `Auto · ${m.charAt(0).toUpperCase() + m.slice(1)}`;
    }
    case "protein_target":
      return `Auto · ≥${rule.threshold ?? 90}% Protein`;
    case "calorie_target":
      return `Auto · ≤${rule.threshold ?? 100}% kcal`;
    case "hydration_target":
      return `Auto · ≥${rule.threshold ?? 8} cups`;
    case "sleep_hours":
      return `Auto · ≥${rule.threshold ?? 7}h Sleep`;
    case "zero_alcohol":
      return "Auto · 0 Drinks";
    case "no_dining_spend":
      return "Auto · No Dining";
    default:
      return null;
  }
}

function classifyModality(w: CalWorkout): "lift" | "cardio" | "stretch" | "sport" {
  const raw = String(w.workoutType || w.name || "").toLowerCase();
  if (raw.includes("cardio") || raw.includes("run") || raw.includes("bike") || raw.includes("walk") || raw.includes("swim") || raw.includes("row") || raw.includes("hiit")) {
    return "cardio";
  }
  if (raw.includes("stretch") || raw.includes("mobility") || raw.includes("yoga") || raw.includes("recovery")) {
    return "stretch";
  }
  if (raw.includes("sport") || raw.includes("soccer") || raw.includes("basket") || raw.includes("tennis") || raw.includes("golf") || raw.includes("climb")) {
    return "sport";
  }
  return "lift";
}

const DINING_KEYWORDS = [
  "dining",
  "restaurant",
  "takeout",
  "uber eats",
  "ubereats",
  "doordash",
  "grubhub",
  "fast food",
  "chipotle",
  "cafe",
];

export function evaluateHabitAutoRule(
  rule: HabitAutoRule | null | undefined,
  dateStr: string,
  ctx: HabitAutoEvalContext | undefined
): HabitAutoEvalResult | null {
  if (!rule || rule.type === "manual" || !ctx) return null;

  switch (rule.type) {
    case "workout_logged": {
      const modality = rule.workoutModality ?? "any";
      const matches = ctx.calWorkouts.filter(w => {
        if (w.date !== dateStr) return false;
        if (modality === "any") return true;
        return classifyModality(w) === modality;
      });
      const met = matches.length > 0;
      const badge = formatHabitAutoRuleBadge(rule) ?? "Auto · Workout";
      return {
        met,
        badge,
        detail: met ? `${matches[0].name} logged` : "Waiting for workout",
      };
    }

    case "protein_target": {
      const pct = rule.threshold ?? 90;
      const target = ctx.nutritionGoals?.protein || 150;
      const totals = getDailyNutritionTotals(dateStr, ctx.calMeals, ctx.alcoholLogs ?? []);
      const needed = target * (pct / 100);
      const met = target > 0 && totals.protein >= needed;
      return {
        met,
        badge: formatHabitAutoRuleBadge(rule) ?? "Auto · Protein",
        detail: `${Math.round(totals.protein)}g / ${Math.round(needed)}g`,
      };
    }

    case "calorie_target": {
      const pct = rule.threshold ?? 100;
      const target = ctx.nutritionGoals?.calories || 2200;
      const totals = getDailyNutritionTotals(dateStr, ctx.calMeals, ctx.alcoholLogs ?? []);
      const hasAnyLog =
        ctx.calMeals.some(m => m.date === dateStr) || totals.alcoholCalories > 0;
      const cap = target * (pct / 100);
      const met = hasAnyLog && totals.totalConsumedCalories <= cap;
      return {
        met,
        badge: formatHabitAutoRuleBadge(rule) ?? "Auto · Calories",
        detail: hasAnyLog
          ? `${Math.round(totals.totalConsumedCalories).toLocaleString()} / ${Math.round(cap).toLocaleString()} kcal`
          : "Log meals to evaluate",
      };
    }

    case "hydration_target": {
      const log = (ctx.hydrationLogs ?? []).find(h => h.date === dateStr);
      const cups = log?.cups ?? 0;
      const goal = rule.threshold ?? log?.goalCups ?? 8;
      const met = cups >= goal;
      return {
        met,
        badge: formatHabitAutoRuleBadge(rule) ?? "Auto · Water",
        detail: `${cups} / ${goal} cups`,
      };
    }

    case "sleep_hours": {
      const target = rule.threshold ?? 7;
      const log = (ctx.sleepLogs ?? []).find(s => s.date === dateStr);
      const hours = log?.hours ?? 0;
      const met = hours >= target;
      return {
        met,
        badge: formatHabitAutoRuleBadge(rule) ?? "Auto · Sleep",
        detail: hours > 0 ? `${hours}h / ${target}h` : "Log sleep to evaluate",
      };
    }

    case "zero_alcohol": {
      const drinks = (ctx.alcoholLogs ?? [])
        .filter(a => a.date === dateStr)
        .reduce((sum, a) => sum + (Number(a.drinks) || 0), 0);
      const met = drinks === 0;
      return {
        met,
        badge: "Auto · 0 Drinks",
        detail: met ? "0 drinks logged" : `${drinks} drink${drinks === 1 ? "" : "s"} logged`,
      };
    }

    case "no_dining_spend": {
      const catMap = new Map((ctx.categories ?? []).map(c => [c.id, c.name.toLowerCase()]));
      const diningTx = (ctx.budgetTransactions ?? []).filter(t => {
        if (t.date !== dateStr || t.type !== "expense") return false;
        const catName = t.categoryId ? catMap.get(t.categoryId) ?? "" : "";
        const desc = (t.description ?? "").toLowerCase();
        return DINING_KEYWORDS.some(kw => catName.includes(kw) || desc.includes(kw));
      });
      const met = diningTx.length === 0;
      return {
        met,
        badge: "Auto · No Dining",
        detail: met ? "No dining spend" : `${diningTx.length} dining expense${diningTx.length === 1 ? "" : "s"}`,
      };
    }

    default:
      return null;
  }
}
