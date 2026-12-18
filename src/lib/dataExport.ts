import type { CalMeal, CalWorkout } from "../app/App";
import type { Account, BudgetTransaction, Category } from "../components/BudgetView";
import { resolveWorkoutCalories } from "./calorieEstimator";
import type { PlannerDataPayload } from "./plannerStorage";

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function todayStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function exportFullBackupJson(payload: PlannerDataPayload): void {
  const json = JSON.stringify(payload, null, 2);
  triggerDownload(
    `one-stop-planner-backup-${todayStamp()}.json`,
    json,
    "application/json;charset=utf-8"
  );
}

export function exportBudgetTransactionsCsv(
  transactions: BudgetTransaction[],
  categories: Category[],
  accounts: Account[]
): void {
  const header = ["Date", "Type", "Description", "Category", "Account", "Amount"];
  const rows = transactions
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(t => {
      const cat = t.categoryId ? categories.find(c => c.id === t.categoryId)?.name ?? "Uncategorized" : "Uncategorized";
      const acc = accounts.find(a => a.id === t.accountId)?.name ?? "";
      return [t.date, t.type, t.description, cat, acc, t.amount.toFixed(2)];
    });
  const csv = [header, ...rows].map(r => r.map(escapeCsvCell).join(",")).join("\n");
  triggerDownload(
    `budget-transactions-${todayStamp()}.csv`,
    csv,
    "text/csv;charset=utf-8"
  );
}

function parseMinutes(t: string): number {
  if (!t || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function exportWorkoutHistoryCsv(
  workouts: CalWorkout[],
  bodyWeightLbs?: number
): void {
  const header = ["Date", "Type", "Title", "Duration (min)", "Calories", "Notes"];
  const rows = workouts
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(w => {
      const dur = Math.max(0, parseMinutes(w.endTime) - parseMinutes(w.startTime));
      const cal = resolveWorkoutCalories(w, bodyWeightLbs).calories;
      return [
        w.date,
        w.workoutType ?? "lift",
        w.name,
        dur,
        cal,
        w.notes || w.cardio?.notes || w.sport?.notes || "",
      ];
    });
  const csv = [header, ...rows].map(r => r.map(escapeCsvCell).join(",")).join("\n");
  triggerDownload(
    `workout-history-${todayStamp()}.csv`,
    csv,
    "text/csv;charset=utf-8"
  );
}

export function exportNutritionLogCsv(meals: CalMeal[]): void {
  const header = ["Date", "Meal Slot", "Food", "Servings", "Calories", "Protein (g)", "Carbs (g)", "Fat (g)"];
  const rows = meals
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(m => [
      m.date,
      m.mealType,
      m.name,
      m.servings ?? 1,
      m.calories,
      m.protein,
      m.carbs,
      m.fat,
    ]);
  const csv = [header, ...rows].map(r => r.map(escapeCsvCell).join(",")).join("\n");
  triggerDownload(
    `nutrition-log-${todayStamp()}.csv`,
    csv,
    "text/csv;charset=utf-8"
  );
}
