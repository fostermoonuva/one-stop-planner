import type { CalEvent } from "../app/App";
import { getPreferredWeeklyReviewDay, isReviewCompleted } from "./insightsEngine";

export interface LinkedReviewMeta {
  type: "weekly" | "monthly";
  date: string; // YYYY-MM-DD
  periodKey: string; // week start YYYY-MM-DD or month YYYY-MM
  isCompleted: boolean;
}

export interface ReviewCalendarPrefs {
  showReviewEvents: boolean;
  reviewEventTime: string; // "" = All Day, or "HH:MM"
}

export const SHOW_REVIEW_EVENTS_KEY = "osp_show_review_events";
export const REVIEW_EVENT_TIME_KEY = "osp_review_event_time";

export function loadReviewCalendarPrefs(): ReviewCalendarPrefs {
  try {
    const rawShow = localStorage.getItem(SHOW_REVIEW_EVENTS_KEY);
    const rawTime = localStorage.getItem(REVIEW_EVENT_TIME_KEY);
    return {
      showReviewEvents: rawShow === null ? true : rawShow === "true",
      reviewEventTime: rawTime || "",
    };
  } catch {
    return { showReviewEvents: true, reviewEventTime: "" };
  }
}

export function saveReviewCalendarPrefs(prefs: ReviewCalendarPrefs): void {
  try {
    localStorage.setItem(SHOW_REVIEW_EVENTS_KEY, String(prefs.showReviewEvents));
    localStorage.setItem(REVIEW_EVENT_TIME_KEY, prefs.reviewEventTime || "");
  } catch {
    /* ignore storage errors */
  }
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDateKey(str: string): Date {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function addMinutesToTimeStr(hhmm: string, deltaMins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "18:30";
  const total = (h * 60 + m + deltaMins) % (24 * 60);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function getWeekStartKey(d: Date): string {
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - start.getDay());
  return toDateKey(start);
}

export function getReviewEventsForRange(
  startDateStr: string,
  endDateStr: string,
  opts?: {
    showReviewEvents?: boolean;
    reviewEventTime?: string;
    weeklyReviewDay?: number;
  }
): (CalEvent & { linkedReview: LinkedReviewMeta })[] {
  const prefs = loadReviewCalendarPrefs();
  const show = opts?.showReviewEvents ?? prefs.showReviewEvents;
  if (!show) return [];

  const timeStr = (opts?.reviewEventTime ?? prefs.reviewEventTime ?? "").trim();
  const hasTime = /^\d{2}:\d{2}$/.test(timeStr);
  const weeklyReviewDay = opts?.weeklyReviewDay ?? getPreferredWeeklyReviewDay();

  const start = parseDateKey(startDateStr);
  const end = parseDateKey(endDateStr);
  const results: (CalEvent & { linkedReview: LinkedReviewMeta })[] = [];

  const cursor = new Date(start);
  let guard = 0;
  while (cursor <= end && guard < 120) {
    guard++;
    const dateStr = toDateKey(cursor);
    const lastDayOfMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();

    if (cursor.getDay() === weeklyReviewDay) {
      const periodKey = getWeekStartKey(cursor);
      const isCompleted = isReviewCompleted("weekly", periodKey);
      results.push({
        id: `review-weekly-${dateStr}`,
        title: "Weekly Review",
        startDate: dateStr,
        endDate: dateStr,
        startTime: hasTime ? timeStr : "",
        endTime: hasTime ? addMinutesToTimeStr(timeStr, 30) : "",
        allDay: !hasTime,
        groupId: "",
        notes: "Open your Weekly Review in Insights.",
        repeatDays: [],
        linkedReview: {
          type: "weekly",
          date: dateStr,
          periodKey,
          isCompleted,
        },
      });
    }

    if (cursor.getDate() === lastDayOfMonth) {
      const periodKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
      const isCompleted = isReviewCompleted("monthly", periodKey);
      results.push({
        id: `review-monthly-${dateStr}`,
        title: "Monthly Review",
        startDate: dateStr,
        endDate: dateStr,
        startTime: hasTime ? (hasTime ? addMinutesToTimeStr(timeStr, cursor.getDay() === weeklyReviewDay ? 35 : 0) : timeStr) : "",
        endTime: hasTime ? addMinutesToTimeStr(timeStr, cursor.getDay() === weeklyReviewDay ? 65 : 30) : "",
        allDay: !hasTime,
        groupId: "",
        notes: "Open your Monthly Review in Insights.",
        repeatDays: [],
        linkedReview: {
          type: "monthly",
          date: dateStr,
          periodKey,
          isCompleted,
        },
      });
    }

    cursor.setDate(cursor.getDate() + 1);
  }

  return results;
}
