import { supabase } from "./supabase";

export interface PlannerDataPayload {
  calEvents: unknown[];
  calTasks: unknown[];
  calMeals: unknown[];
  calWorkouts: unknown[];
  calGoals: unknown[];
  goalLogs: unknown[];
  groups: unknown[];
  activeWorkout: unknown | null;
  customExercises?: unknown[];
  customStretches?: unknown[];
  workoutTemplates?: unknown[];
  bodyWeightLbs?: number | null;
  userFoods?: unknown[];
  savedMeals?: unknown[];
  nutritionGoals?: unknown | null;
  sleepLogs?: unknown[];
  weightLogs?: unknown[];
  hydrationLogs?: unknown[];
  bodyProfile?: unknown | null;
  alcoholLogs?: unknown[];
  recurringTransactions?: unknown[];
  externalCalendarFeeds?: unknown[];
  dailyReflections?: unknown[];
  budgetCategories: unknown[];
  budgetTransactions: unknown[];
  accounts: unknown[];
  categories: unknown[];
  monthlyBudgetCategories: unknown[];
  transactionItems: unknown[];
  categoryGroupSets: unknown[];
  outlookProjection: unknown | null;
  budgetMetadata: unknown | null;
  surplusCarryovers: unknown[];
}

export type EventAlertOption = "none" | "at_time" | "5min" | "15min" | "30min" | "1hour" | "1day";
export type TaskAlertOption = "none" | "at_due" | "15min" | "1hour" | "9am_due_date";

export interface NotificationSettings {
  eventDefaultAlert: EventAlertOption;
  taskDefaultAlert: TaskAlertOption;
  goalDailyReminderTime: string | null;
  budgetAlert80Percent: boolean;
  budgetAlertUpcomingBills: boolean;
}

const TABLE = "planner_data";
const NOTIFICATION_TABLE = "user_notification_settings";

export async function loadPlannerData(userId: string): Promise<PlannerDataPayload | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data?.data || typeof data.data !== "object") return null;
  return data.data as PlannerDataPayload;
}

export async function savePlannerData(userId: string, payload: PlannerDataPayload): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase.from(TABLE).upsert(
    {
      user_id: userId,
      data: payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  if (error) throw error;
}

export function readLocalPlannerBackup(userId: string): PlannerDataPayload | null {
  try {
    const raw = localStorage.getItem(`lifeplanner_v2:${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as PlannerDataPayload;
  } catch {
    return null;
  }
}

export function writeLocalPlannerBackup(userId: string, payload: PlannerDataPayload): void {
  try {
    localStorage.setItem(`lifeplanner_v2:${userId}`, JSON.stringify(payload));
  } catch {
    /* quota */
  }
}

/** Legacy key from before auth — migrate once on first cloud login */
export function readLegacyLocalPlanner(): PlannerDataPayload | null {
  try {
    const raw = localStorage.getItem("lifeplanner_v2");
    if (!raw) return null;
    return JSON.parse(raw) as PlannerDataPayload;
  } catch {
    return null;
  }
}

export async function loadNotificationSettings(userId: string): Promise<NotificationSettings | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from(NOTIFICATION_TABLE)
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    eventDefaultAlert: (data.event_default_alert as EventAlertOption) || "15min",
    taskDefaultAlert: (data.task_default_alert as TaskAlertOption) || "15min",
    goalDailyReminderTime: data.goal_daily_reminder_time || null,
    budgetAlert80Percent: data.budget_alert_80_percent ?? true,
    budgetAlertUpcomingBills: data.budget_alert_upcoming_bills ?? true,
  };
}

export async function saveNotificationSettings(userId: string, settings: NotificationSettings): Promise<void> {
  if (!supabase) return;

  const { error } = await supabase.from(NOTIFICATION_TABLE).upsert(
    {
      user_id: userId,
      event_default_alert: settings.eventDefaultAlert,
      task_default_alert: settings.taskDefaultAlert,
      goal_daily_reminder_time: settings.goalDailyReminderTime,
      budget_alert_80_percent: settings.budgetAlert80Percent,
      budget_alert_upcoming_bills: settings.budgetAlertUpcomingBills,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );

  if (error) throw error;
}

// ─── UUID Helpers ─────────────────────────────────────────────────────────────

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id?: string | null): boolean {
  return typeof id === "string" && UUID_REGEX.test(id);
}

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ─── Explicit Alert Row Sync (`events`, `tasks`, `goals`) ─────────────────────

function eventAlertOffsetMinutes(option?: EventAlertOption | null): number | null {
  switch (option) {
    case "at_time": return 0;
    case "5min":    return 5;
    case "15min":   return 15;
    case "30min":   return 30;
    case "1hour":   return 60;
    case "1day":    return 1440;
    case "none":
    default:        return null;
  }
}

function taskAlertOffsetMinutes(option?: TaskAlertOption | null): number | null {
  switch (option) {
    case "at_due":       return 0;
    case "15min":        return 15;
    case "1hour":        return 60;
    case "9am_due_date": return -1; // sentinel for 09:00 local on due date
    case "none":
    default:             return null;
  }
}

/**
 * Compute UTC ISO `alert_timestamp` from local date + time minus lead time.
 */
export function computeLocalAlertTimestamp(
  dateStr?: string | null,
  timeStr?: string | null,
  offsetMinutes?: number | null,
): string | null {
  if (!dateStr || offsetMinutes === null || offsetMinutes === undefined) return null;
  const parts = String(dateStr).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;

  let hh = 9;
  let mm = 0;
  if (offsetMinutes === -1) {
    hh = 9;
    mm = 0;
  } else if (timeStr && /^\d{1,2}:\d{2}/.test(String(timeStr))) {
    const [h, min] = String(timeStr).split(":").map(Number);
    if (Number.isFinite(h) && Number.isFinite(min)) {
      hh = h;
      mm = min;
    }
  } else {
    return null;
  }

  const localMs = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
  if (!Number.isFinite(localMs)) return null;
  const leadMs = offsetMinutes === -1 ? 0 : offsetMinutes * 60 * 1000;
  return new Date(localMs - leadMs).toISOString();
}

async function resolveActiveUserId(fallbackUserId: string): Promise<string> {
  if (!supabase) return fallbackUserId;
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.id || fallbackUserId;
  } catch {
    return fallbackUserId;
  }
}

export async function syncEventRow(
  fallbackUserId: string,
  event: {
    id: string;
    title: string;
    startDate: string;
    startTime?: string;
    allDay?: boolean;
    alertOption?: EventAlertOption;
    notificationTimes?: EventAlertOption[];
    alertTimestamp?: string;
    isExternal?: boolean;
  },
): Promise<{ error: string | null; id?: string }> {
  if (!supabase || event.isExternal) return { error: null };

  const userId = await resolveActiveUserId(fallbackUserId);
  const safeId = isValidUuid(event.id) ? event.id : generateUuid();
  const chosenAlert = event.notificationTimes?.[0] ?? event.alertOption ?? "none";
  const offset = eventAlertOffsetMinutes(chosenAlert);
  const alertTimestamp = event.allDay
    ? null
    : event.alertTimestamp ?? computeLocalAlertTimestamp(event.startDate, event.startTime, offset);

  const payload = {
    id: safeId,
    user_id: userId,
    title: event.title,
    date: event.startDate,
    start_time: event.allDay ? null : event.startTime || null,
    alert_timestamp: alertTimestamp,
    alert_sent: false,
  };

  let { error } = await supabase.from("events").upsert(payload, { onConflict: "id" });

  // Fallback if the table uses `start_date` instead of `date`
  if (error && /column .*date.* does not exist/i.test(error.message)) {
    const altPayload = {
      id: safeId,
      user_id: userId,
      title: event.title,
      start_date: event.startDate,
      start_time: event.allDay ? null : event.startTime || null,
      alert_timestamp: alertTimestamp,
      alert_sent: false,
    };
    const retry = await supabase.from("events").upsert(altPayload, { onConflict: "id" });
    error = retry.error;
  }

  if (error) {
    console.error("Supabase events save failed:", error);
    return { error: error.message };
  }
  return { error: null, id: safeId !== event.id ? safeId : undefined };
}

export async function deleteEventRow(id: string): Promise<{ error: string | null }> {
  if (!supabase || !isValidUuid(id)) return { error: null };
  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) {
    console.error("Supabase events delete failed:", error);
    return { error: error.message };
  }
  return { error: null };
}

export async function syncTaskRow(
  fallbackUserId: string,
  task: {
    id: string;
    title: string;
    dueDate: string;
    dueTime?: string;
    done?: boolean;
    alertOption?: TaskAlertOption;
  },
): Promise<{ error: string | null; id?: string }> {
  if (!supabase) return { error: null };

  const userId = await resolveActiveUserId(fallbackUserId);
  const safeId = isValidUuid(task.id) ? task.id : generateUuid();
  const offset = taskAlertOffsetMinutes(task.alertOption ?? "none");
  const alertTimestamp = task.done
    ? null
    : computeLocalAlertTimestamp(task.dueDate, task.dueTime, offset);

  const payload = {
    id: safeId,
    user_id: userId,
    title: task.title,
    due_date: task.dueDate,
    due_time: task.dueTime || null,
    alert_timestamp: alertTimestamp,
    alert_sent: false,
  };

  let { error } = await supabase.from("tasks").upsert(payload, { onConflict: "id" });

  // Fallback if the table uses `date` instead of `due_date`
  if (error && /column .*due_date.* does not exist/i.test(error.message)) {
    const altPayload = {
      id: safeId,
      user_id: userId,
      title: task.title,
      date: task.dueDate,
      due_time: task.dueTime || null,
      alert_timestamp: alertTimestamp,
      alert_sent: false,
    };
    const retry = await supabase.from("tasks").upsert(altPayload, { onConflict: "id" });
    error = retry.error;
  }

  if (error) {
    console.error("Supabase tasks save failed:", error);
    return { error: error.message };
  }
  return { error: null, id: safeId !== task.id ? safeId : undefined };
}

export async function deleteTaskRow(id: string): Promise<{ error: string | null }> {
  if (!supabase || !isValidUuid(id)) return { error: null };
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) {
    console.error("Supabase tasks delete failed:", error);
    return { error: error.message };
  }
  return { error: null };
}

export async function syncGoalRow(
  fallbackUserId: string,
  goal: {
    id: string;
    title: string;
    alertTimestamp?: string | null;
  },
): Promise<{ error: string | null; id?: string }> {
  if (!supabase) return { error: null };

  const userId = await resolveActiveUserId(fallbackUserId);
  const safeId = isValidUuid(goal.id) ? goal.id : generateUuid();
  const payload = {
    id: safeId,
    user_id: userId,
    title: goal.title,
    alert_timestamp: goal.alertTimestamp ?? null,
    alert_sent: false,
  };

  const { error } = await supabase.from("goals").upsert(payload, { onConflict: "id" });
  if (error) {
    console.error("Supabase goals save failed:", error);
    return { error: error.message };
  }
  return { error: null, id: safeId !== goal.id ? safeId : undefined };
}

export async function deleteGoalRow(id: string): Promise<{ error: string | null }> {
  if (!supabase || !isValidUuid(id)) return { error: null };
  const { error } = await supabase.from("goals").delete().eq("id", id);
  if (error) {
    console.error("Supabase goals delete failed:", error);
    return { error: error.message };
  }
  return { error: null };
}
