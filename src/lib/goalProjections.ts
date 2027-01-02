import { computeWeightMovingAverage, type WeightLog } from "./healthTypes";
import type { BodyProfile } from "./nutritionEngine";
import type { BudgetTransaction } from "../components/BudgetView";

export type GoalETAStatus = "insufficient" | "reached" | "on_pace" | "off_pace" | "paused";

export interface GoalETAResult {
  status: GoalETAStatus;
  label: string;
  projectedDate?: string; // YYYY-MM-DD
  rateLabel?: string;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseDateStr(str: string): Date {
  const [y, m, d] = str.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function fmtShortDate(d: Date): string {
  return `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

function fmtMonthYear(d: Date): string {
  return `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Computes a realistic ETA for the user's configured goal weight using
 * 7-day moving average weight trend from the last 10+ days.
 */
export function getWeightGoalETA(
  weightLogs: WeightLog[],
  bodyProfile?: BodyProfile
): GoalETAResult | null {
  const goalWeight = bodyProfile?.goalWeightLbs;
  if (!goalWeight || !Number.isFinite(goalWeight) || goalWeight <= 0) return null;

  const { points: series, weeklyRate } = computeWeightMovingAverage(weightLogs, "lbs");
  if (series.length < 10) {
    return {
      status: "insufficient",
      label: `Log ${Math.max(1, 10 - series.length)} more weigh-in${10 - series.length === 1 ? "" : "s"} for goal ETA`,
    };
  }

  const first = series[0];
  const last = series[series.length - 1];
  const spanDays = Math.round((parseDateStr(last.date).getTime() - parseDateStr(first.date).getTime()) / 86400000);
  if (spanDays < 10) {
    return {
      status: "insufficient",
      label: "Need 10+ days of weigh-ins for goal ETA",
    };
  }

  const currentAvg = last.ma7;
  const remaining = goalWeight - currentAvg;
  if (Math.abs(remaining) <= 0.5) {
    return { status: "reached", label: "Goal weight reached" };
  }

  const ratePerWeek = (() => {
    if (weeklyRate !== null && Number.isFinite(weeklyRate)) return weeklyRate;
    const targetCompareDate = new Date(parseDateStr(last.date));
    targetCompareDate.setDate(targetCompareDate.getDate() - 14);
    const comparePoint =
      series.find(p => parseDateStr(p.date) >= targetCompareDate) ?? first;
    const compareSpanDays = Math.max(
      7,
      Math.round((parseDateStr(last.date).getTime() - parseDateStr(comparePoint.date).getTime()) / 86400000)
    );
    return ((currentAvg - comparePoint.ma7) / compareSpanDays) * 7;
  })();

  const movingTowardGoal = (remaining < 0 && ratePerWeek < 0) || (remaining > 0 && ratePerWeek > 0);
  if (!movingTowardGoal || Math.abs(ratePerWeek) < 0.1) {
    return {
      status: "off_pace",
      label: "Trend flat — adjust intake to stay on pace",
    };
  }

  const weeksRemaining = Math.abs(remaining) / Math.abs(ratePerWeek);
  if (!Number.isFinite(weeksRemaining) || weeksRemaining > 156) {
    return {
      status: "off_pace",
      label: "Trend too slow for a realistic 3-year ETA",
    };
  }

  const projected = new Date(parseDateStr(last.date));
  projected.setDate(projected.getDate() + Math.round(weeksRemaining * 7));
  const rateStr = `${ratePerWeek > 0 ? "+" : ""}${ratePerWeek.toFixed(1)} lbs/wk`;

  return {
    status: "on_pace",
    label: `At ${rateStr} → est. ${fmtShortDate(projected)}`,
    projectedDate: `${projected.getFullYear()}-${String(projected.getMonth() + 1).padStart(2, "0")}-${String(projected.getDate()).padStart(2, "0")}`,
    rateLabel: rateStr,
  };
}

/**
 * Computes monthly net surpluses across the last 2–3 completed months from budgetTransactions.
 * Excludes off-budget expenses and internal transfers.
 */
export function computeMonthlyNetHistory(
  transactions: BudgetTransaction[],
  now = new Date()
): number[] {
  const byMonth = new Map<string, number>();
  for (const t of transactions) {
    if (!t.date || t.date.length < 7) continue;
    const mk = t.date.slice(0, 7);
    const amt = Number(t.amount) || 0;
    if (t.type === "income") {
      byMonth.set(mk, (byMonth.get(mk) ?? 0) + amt);
    } else if (t.type === "expense" && !t.excludeFromBudget) {
      byMonth.set(mk, (byMonth.get(mk) ?? 0) - amt);
    }
  }

  const currentMk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const completedKeys = Array.from(byMonth.keys())
    .filter(k => k < currentMk)
    .sort()
    .slice(-3);

  if (completedKeys.length >= 2) {
    return completedKeys.map(k => byMonth.get(k) ?? 0);
  }
  const currentNet = byMonth.get(currentMk);
  if (currentNet !== undefined) return [currentNet];
  return completedKeys.map(k => byMonth.get(k) ?? 0);
}

/**
 * Computes projected completion month for a numeric financial Target Goal.
 */
export function getFinancialGoalETA(
  currentValue: number,
  targetValue: number,
  monthlyNetHistory: number[],
  targetDate?: string,
  now = new Date()
): GoalETAResult | null {
  if (!Number.isFinite(targetValue) || targetValue <= 0) return null;
  if (currentValue >= targetValue) {
    return { status: "reached", label: "Target reached" };
  }
  if (monthlyNetHistory.length === 0) return null;

  const avgSurplus = monthlyNetHistory.reduce((s, n) => s + n, 0) / monthlyNetHistory.length;
  if (!Number.isFinite(avgSurplus) || avgSurplus <= 0) {
    return {
      status: "paused",
      label: "Current monthly net is negative — ETA paused",
    };
  }

  const remaining = targetValue - currentValue;
  const monthsRemaining = remaining / avgSurplus;
  if (!Number.isFinite(monthsRemaining) || monthsRemaining > 120) {
    return {
      status: "off_pace",
      label: `At +$${Math.round(avgSurplus).toLocaleString()}/mo net — over 10 yrs away`,
    };
  }

  const projected = new Date(now);
  projected.setDate(projected.getDate() + Math.round(monthsRemaining * 30.437));
  let label = `At +$${Math.round(avgSurplus).toLocaleString()}/mo net → est. ${fmtMonthYear(projected)} (${monthsRemaining.toFixed(1)} mo)`;

  if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    const due = parseDateStr(targetDate);
    const monthsUntilDue = (due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24 * 30.437);
    if (monthsUntilDue > 0) {
      if (projected <= due) {
        label += " · On pace";
      } else {
        const neededMonthly = remaining / monthsUntilDue;
        const extra = Math.max(1, Math.round(neededMonthly - avgSurplus));
        label += ` · Needs +$${extra.toLocaleString()}/mo to hit due date`;
      }
    }
  }

  return {
    status: "on_pace",
    label,
    projectedDate: `${projected.getFullYear()}-${String(projected.getMonth() + 1).padStart(2, "0")}-${String(projected.getDate()).padStart(2, "0")}`,
  };
}
