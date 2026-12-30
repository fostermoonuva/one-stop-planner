import type { CalTask } from "../app/App";
import { formatDisplayDate } from "./formatters";

/** Returns `true` when a non-repeating task is incomplete and its local `YYYY-MM-DD` due date is strictly before `todayStr`. */
export function isTaskOverdue(task: CalTask, todayStr: string): boolean {
  if (task.done) return false;
  // Recurring tasks expand per occurrence and must never flood the Overdue list
  if ((task.repeat && task.repeat.frequency !== "none") || (task.repeatDays && task.repeatDays.length > 0)) {
    return false;
  }
  if (!task.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) return false;
  return task.dueDate < todayStr;
}

/** Integer days past due using local calendar dates (no UTC shift bugs). */
export function getOverdueDays(task: CalTask, todayStr: string): number {
  if (!isTaskOverdue(task, todayStr)) return 0;
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const [dy, dm, dd] = task.dueDate.split("-").map(Number);
  const todayLocal = new Date(ty, (tm || 1) - 1, td || 1);
  const dueLocal = new Date(dy, (dm || 1) - 1, dd || 1);
  return Math.max(1, Math.round((todayLocal.getTime() - dueLocal.getTime()) / 86400000));
}

/** Human-readable overdue tag, e.g., `"Dec 27 · Yesterday"` or `"Dec 26 · 2d overdue"`. */
export function formatOverdueLabel(task: CalTask, todayStr: string): string {
  const days = getOverdueDays(task, todayStr);
  const dateLabel = formatDisplayDate(task.dueDate, false);
  if (days <= 1) return `${dateLabel} · Yesterday`;
  return `${dateLabel} · ${days}d overdue`;
}

export interface PartitionedPendingTasks {
  overdue: CalTask[];
  dueToday: CalTask[];
  upcoming: CalTask[];
}

/** Splits all incomplete tasks into overdue, dueToday, and upcoming buckets using local `YYYY-MM-DD` comparison. */
export function partitionPendingTasks(
  tasks: CalTask[],
  todayStr: string
): PartitionedPendingTasks {
  const overdue: CalTask[] = [];
  const dueToday: CalTask[] = [];
  const upcoming: CalTask[] = [];

  for (const t of tasks) {
    if (t.done) continue;
    if (!t.dueDate) {
      upcoming.push(t);
    } else if (t.dueDate < todayStr) {
      overdue.push(t);
    } else if (t.dueDate === todayStr) {
      dueToday.push(t);
    } else {
      upcoming.push(t);
    }
  }

  // Sort oldest-first for overdue, chronological for upcoming
  overdue.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || "").localeCompare(b.dueTime || ""));
  dueToday.sort((a, b) => (a.dueTime || "99:99").localeCompare(b.dueTime || "99:99"));
  upcoming.sort((a, b) => (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99"));

  return { overdue, dueToday, upcoming };
}
