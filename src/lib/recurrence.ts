import type { CalEvent, CalTask } from "../app/App";

export type EventRepeatFrequency =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "yearly"
  | "custom";

export type EventCustomRepeatUnit = "day" | "week" | "month" | "year";
export type EventRepeatEndType = "never" | "date" | "count";
export type MonthlyRepeatMode = "dayOfMonth" | "firstDay" | "lastDay" | "nthWeekday";

export interface EventRepeatRule {
  frequency: EventRepeatFrequency;
  interval?: number;
  unit?: EventCustomRepeatUnit;
  daysOfWeek?: number[];
  monthlyMode?: MonthlyRepeatMode;
  dayOfMonth?: number; // 1–31 (clamped to end of shorter months)
  nthWeek?: 1 | 2 | 3 | 4 | -1; // -1 = Last
  nthWeekday?: 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sun .. 6 = Sat
  endType?: EventRepeatEndType;
  endDate?: string; // YYYY-MM-DD
  count?: number;
}

/** Shared alias used by both Events and Tasks */
export type RepeatRule = EventRepeatRule;

export interface ExpandedCalEvent extends CalEvent {
  /** YYYY-MM-DD of this rendered occurrence */
  occurrenceDate: string;
  /** Parent event id (same as `id`) */
  parentId: string;
  /** True when generated from a recurring rule */
  isRecurringInstance: boolean;
}

export interface ExpandedCalTask extends CalTask {
  /** YYYY-MM-DD of this rendered occurrence */
  occurrenceDate: string;
  /** Parent task id (same as `id`) */
  parentId: string;
  /** Original parent task id alias for click handlers */
  originalId: string;
  /** True when generated from a recurring rule */
  isRecurringInstance: boolean;
  /** Completion status specifically for this occurrence date */
  isCompletedForDate: boolean;
}

export interface DueSubtaskEntry {
  subtask: { id: string; title: string; dueDate: string; done: boolean };
  parentTask: CalTask;
  parentOnSameDate: boolean;
}

// ─── Pure Date String Helpers (timezone-safe local YYYY-MM-DD) ───────────────

const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DOW_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function ordinalSuffix(n: number): string {
  const v = Math.abs(n) % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  const last = v % 10;
  if (last === 1) return `${n}st`;
  if (last === 2) return `${n}nd`;
  if (last === 3) return `${n}rd`;
  return `${n}th`;
}

export function parseDateStr(dateStr: string): Date {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  const [y, m, day] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, day, 0, 0, 0, 0);
}

export function formatDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr);
  d.setDate(d.getDate() + days);
  return formatDateStr(d);
}

export function diffDaysDateStr(startStr: string, endStr: string): number {
  const a = parseDateStr(startStr);
  const b = parseDateStr(endStr);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function daysInMonth(year: number, monthZeroIndexed: number): number {
  return new Date(year, monthZeroIndexed + 1, 0).getDate();
}

function makeClampedDate(year: number, monthZeroIndexed: number, day: number): Date {
  const clamped = Math.max(1, Math.min(day, daysInMonth(year, monthZeroIndexed)));
  return new Date(year, monthZeroIndexed, clamped, 0, 0, 0, 0);
}

/** Resolves the nth weekday (1..4 or -1 for last) inside a given year/month. Returns null if e.g. 5th doesn't exist. */
export function getNthWeekdayDate(
  year: number,
  monthZeroIndexed: number,
  nthWeek: 1 | 2 | 3 | 4 | -1,
  weekday: number
): Date | null {
  const dim = daysInMonth(year, monthZeroIndexed);
  if (nthWeek === -1) {
    const lastDay = new Date(year, monthZeroIndexed, dim, 0, 0, 0, 0);
    const diff = (lastDay.getDay() - weekday + 7) % 7;
    return new Date(year, monthZeroIndexed, dim - diff, 0, 0, 0, 0);
  }
  const firstDay = new Date(year, monthZeroIndexed, 1, 0, 0, 0, 0);
  const offset = (weekday - firstDay.getDay() + 7) % 7;
  const targetDay = 1 + offset + (nthWeek - 1) * 7;
  if (targetDay > dim) return null;
  return new Date(year, monthZeroIndexed, targetDay, 0, 0, 0, 0);
}

/** Computes which ordinal week (1–4, or -1 if it's the last occurrence of that weekday in the month) an anchor date falls on. */
export function getAnchorNthWeek(dateStr: string): { nthWeek: 1 | 2 | 3 | 4 | -1; weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6 } {
  const d = parseDateStr(dateStr);
  const day = d.getDate();
  const dim = daysInMonth(d.getFullYear(), d.getMonth());
  const weekday = d.getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  const nth = Math.ceil(day / 7);
  if (day + 7 > dim) return { nthWeek: -1, weekday };
  return { nthWeek: (Math.min(4, Math.max(1, nth)) as 1 | 2 | 3 | 4), weekday };
}

function getWeekStartSunday(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  r.setDate(r.getDate() - r.getDay());
  return r;
}

// ─── Recurrence Normalization & Matching ─────────────────────────────────────

export function normalizeRepeatRule(event: CalEvent): EventRepeatRule | null {
  if (event.repeat) {
    if (event.repeat.frequency === "none") return null;
    return event.repeat;
  }
  if (event.repeatDays && event.repeatDays.length > 0) {
    return {
      frequency: "custom",
      interval: 1,
      unit: "week",
      daysOfWeek: event.repeatDays,
      endType: event.endDate ? "date" : "never",
      endDate: event.endDate || undefined,
    };
  }
  return null;
}

export function normalizeTaskRepeatRule(task: CalTask): EventRepeatRule | null {
  if (task.repeat) {
    if (task.repeat.frequency === "none") return null;
    return task.repeat;
  }
  if (task.repeatDays && task.repeatDays.length > 0) {
    return {
      frequency: "custom",
      interval: 1,
      unit: "week",
      daysOfWeek: task.repeatDays,
      endType: "never",
    };
  }
  return null;
}

export function isTaskCompletedOnDate(task: CalTask, dateStr: string): boolean {
  const rule = normalizeTaskRepeatRule(task);
  if (!rule) return Boolean(task.done);
  return Array.isArray(task.completedDates) && task.completedDates.includes(dateStr);
}

function resolveEffectiveUnitAndInterval(
  rule: EventRepeatRule,
  startDow: number
): {
  unit: EventCustomRepeatUnit;
  interval: number;
  daysOfWeek: number[];
} {
  const interval = Math.max(1, Math.floor(rule.interval ?? 1));
  switch (rule.frequency) {
    case "daily":
      return { unit: "day", interval: 1, daysOfWeek: [] };
    case "weekdays":
      return { unit: "week", interval: 1, daysOfWeek: [1, 2, 3, 4, 5] };
    case "weekly":
      return {
        unit: "week",
        interval: 1,
        daysOfWeek: rule.daysOfWeek?.length ? rule.daysOfWeek : [startDow],
      };
    case "biweekly":
      return {
        unit: "week",
        interval: 2,
        daysOfWeek: rule.daysOfWeek?.length ? rule.daysOfWeek : [startDow],
      };
    case "monthly":
      return { unit: "month", interval: 1, daysOfWeek: [] };
    case "yearly":
      return { unit: "year", interval: 1, daysOfWeek: [] };
    case "custom": {
      const unit: EventCustomRepeatUnit = rule.unit ?? "week";
      return {
        unit,
        interval,
        daysOfWeek:
          unit === "week"
            ? rule.daysOfWeek?.length
              ? rule.daysOfWeek
              : [startDow]
            : [],
      };
    }
    default:
      return { unit: "day", interval: 1, daysOfWeek: [] };
  }
}

/**
 * Generates occurrence start dates (YYYY-MM-DD) for a repeating anchor date in [rangeStart, rangeEnd].
 * Supports daily, weekdays, weekly, biweekly, multi-day custom weeks,
 * monthly (dayOfMonth clamped, firstDay, lastDay, nthWeekday), and yearly.
 */
function generateOccurrenceStartDatesForAnchor(
  anchorDateStr: string,
  rule: EventRepeatRule,
  rangeStart: string,
  rangeEnd: string,
  legacyEndDate?: string
): string[] {
  if (!anchorDateStr || rangeEnd < anchorDateStr) return [];

  const startD = parseDateStr(anchorDateStr);
  const startDow = startD.getDay();
  const anchorDay = startD.getDate();
  const anchorMonth = startD.getMonth();
  const anchorYear = startD.getFullYear();

  const { unit, interval, daysOfWeek } = resolveEffectiveUnitAndInterval(rule, startDow);

  const endByDate =
    rule.endType === "date" && rule.endDate
      ? rule.endDate
      : legacyEndDate || undefined;

  const hardEnd = endByDate && endByDate < rangeEnd ? endByDate : rangeEnd;
  if (hardEnd < anchorDateStr) return [];

  const maxCount =
    rule.endType === "count" ? Math.max(1, Math.floor(rule.count ?? 1)) : Infinity;

  const results: string[] = [];
  let emittedCount = 0;

  if (unit === "day") {
    let cursorStr = anchorDateStr;
    if (maxCount === Infinity && cursorStr < rangeStart) {
      const gap = diffDaysDateStr(cursorStr, rangeStart);
      const jumps = Math.floor(gap / interval);
      if (jumps > 0) cursorStr = addDaysToDateStr(cursorStr, jumps * interval);
    }
    let guard = 0;
    while (cursorStr <= hardEnd && emittedCount < maxCount && guard < 4000) {
      guard++;
      emittedCount++;
      if (cursorStr >= rangeStart) results.push(cursorStr);
      cursorStr = addDaysToDateStr(cursorStr, interval);
    }
    return results;
  }

  if (unit === "week") {
    const allowedSet = new Set(daysOfWeek.length ? daysOfWeek : [startDow]);
    const anchorSunday = getWeekStartSunday(startD);

    let weekIndex = 0;
    if (maxCount === Infinity && anchorDateStr < rangeStart) {
      const rangeSunday = getWeekStartSunday(parseDateStr(rangeStart));
      const weeksBetween = Math.floor(
        Math.round((rangeSunday.getTime() - anchorSunday.getTime()) / 86400000) / 7
      );
      const block = Math.floor(Math.max(0, weeksBetween) / interval);
      weekIndex = block * interval;
    }

    let guard = 0;
    while (guard < 1000) {
      guard++;
      const weekSunday = new Date(anchorSunday);
      weekSunday.setDate(anchorSunday.getDate() + weekIndex * 7);
      const weekSundayStr = formatDateStr(weekSunday);
      if (weekSundayStr > hardEnd) break;

      const sortedDays = Array.from(allowedSet).sort((a, b) => a - b);
      for (const dow of sortedDays) {
        const occDate = new Date(weekSunday);
        occDate.setDate(weekSunday.getDate() + dow);
        const occStr = formatDateStr(occDate);
        if (occStr < anchorDateStr) continue;
        if (occStr > hardEnd) return results;
        emittedCount++;
        if (occStr >= rangeStart) results.push(occStr);
        if (emittedCount >= maxCount) return results;
      }
      weekIndex += interval;
    }
    return results;
  }

  if (unit === "month") {
    const mode: MonthlyRepeatMode = rule.monthlyMode ?? "dayOfMonth";
    const targetDay = rule.dayOfMonth ?? anchorDay;
    const anchorNth = getAnchorNthWeek(anchorDateStr);
    const nthWeek: 1 | 2 | 3 | 4 | -1 = rule.nthWeek ?? anchorNth.nthWeek;
    const nthWeekday: number = rule.nthWeekday ?? anchorNth.weekday;

    let step = 0;
    if (maxCount === Infinity && anchorDateStr < rangeStart) {
      const rs = parseDateStr(rangeStart);
      const monthsBetween =
        (rs.getFullYear() - anchorYear) * 12 + (rs.getMonth() - anchorMonth);
      if (monthsBetween > 0) {
        step = Math.max(0, Math.floor(monthsBetween / interval) - 1) * interval;
      }
    }

    let guard = 0;
    while (guard < 1200) {
      guard++;
      const totalMonths = anchorMonth + step;
      const y = anchorYear + Math.floor(totalMonths / 12);
      const m = ((totalMonths % 12) + 12) % 12;

      let occDate: Date | null = null;
      if (mode === "firstDay") {
        occDate = new Date(y, m, 1, 0, 0, 0, 0);
      } else if (mode === "lastDay") {
        occDate = new Date(y, m, daysInMonth(y, m), 0, 0, 0, 0);
      } else if (mode === "nthWeekday") {
        occDate = getNthWeekdayDate(y, m, nthWeek, nthWeekday);
      } else {
        occDate = makeClampedDate(y, m, targetDay);
      }

      if (occDate) {
        const occStr = formatDateStr(occDate);
        if (occStr > hardEnd) break;
        if (occStr >= anchorDateStr) {
          emittedCount++;
          if (occStr >= rangeStart) results.push(occStr);
          if (emittedCount >= maxCount) break;
        }
      }
      step += interval;
    }
    return results;
  }

  // unit === "year"
  let stepY = 0;
  if (maxCount === Infinity && anchorDateStr < rangeStart) {
    const rs = parseDateStr(rangeStart);
    const yearsBetween = rs.getFullYear() - anchorYear;
    if (yearsBetween > 0) {
      stepY = Math.max(0, Math.floor(yearsBetween / interval) - 1) * interval;
    }
  }
  let guard = 0;
  while (guard < 300) {
    guard++;
    const occStr = formatDateStr(makeClampedDate(anchorYear + stepY, anchorMonth, anchorDay));
    if (occStr > hardEnd) break;
    if (occStr >= anchorDateStr) {
      emittedCount++;
      if (occStr >= rangeStart) results.push(occStr);
      if (emittedCount >= maxCount) break;
    }
    stepY += interval;
  }
  return results;
}

/**
 * Pure recurrence expansion helper for Month, Week, Day, and Home views.
 * Returns one ExpandedCalEvent per visible day occurrence in [rangeStart, rangeEnd].
 */
export function expandEventsForRange(
  events: CalEvent[],
  rangeStart: string,
  rangeEnd: string
): ExpandedCalEvent[] {
  if (!events.length || rangeEnd < rangeStart) return [];

  const expanded: ExpandedCalEvent[] = [];

  for (const ev of events) {
    if (!ev.startDate) continue;
    const rule = normalizeRepeatRule(ev);

    if (!rule) {
      const effectiveEnd =
        ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      if (effectiveEnd < rangeStart || ev.startDate > rangeEnd) continue;

      const visStart = ev.startDate > rangeStart ? ev.startDate : rangeStart;
      const visEnd = effectiveEnd < rangeEnd ? effectiveEnd : rangeEnd;
      let cursor = visStart;
      let guard = 0;
      while (cursor <= visEnd && guard < 400) {
        guard++;
        expanded.push({
          ...ev,
          occurrenceDate: cursor,
          parentId: ev.id,
          isRecurringInstance: false,
        });
        cursor = addDaysToDateStr(cursor, 1);
      }
    } else {
      const spanDays = ev.repeat
        ? Math.max(0, ev.endDate && ev.endDate >= ev.startDate ? diffDaysDateStr(ev.startDate, ev.endDate) : 0)
        : 0;
      const searchStart =
        spanDays > 0 ? addDaysToDateStr(rangeStart, -Math.min(spanDays, 31)) : rangeStart;
      const legacyEnd = !ev.repeat && ev.repeatDays?.length && ev.endDate ? ev.endDate : undefined;

      const occStarts = generateOccurrenceStartDatesForAnchor(
        ev.startDate,
        rule,
        searchStart,
        rangeEnd,
        legacyEnd
      );
      const seenDays = new Set<string>();

      const excludedSet = new Set(ev.excludedDates ?? []);
      for (const occStart of occStarts) {
        if (excludedSet.has(occStart)) continue;
        for (let offset = 0; offset <= spanDays; offset++) {
          const dayStr = offset === 0 ? occStart : addDaysToDateStr(occStart, offset);
          if (dayStr < rangeStart || dayStr > rangeEnd) continue;
          if (excludedSet.has(dayStr)) continue;
          if (seenDays.has(dayStr)) continue;
          seenDays.add(dayStr);
          expanded.push({
            ...ev,
            occurrenceDate: dayStr,
            parentId: ev.id,
            isRecurringInstance: true,
          });
        }
      }
    }
  }

  return expanded;
}

/**
 * Pure recurrence expansion helper for Tasks across [rangeStart, rangeEnd].
 * Supports per-occurrence completion via `task.completedDates`.
 */
export function expandTasksForRange(
  tasks: CalTask[],
  rangeStart: string,
  rangeEnd: string
): ExpandedCalTask[] {
  if (!tasks.length || rangeEnd < rangeStart) return [];
  const expanded: ExpandedCalTask[] = [];

  for (const task of tasks) {
    if (!task.dueDate) continue;
    const rule = normalizeTaskRepeatRule(task);
    if (!rule) {
      if (task.dueDate >= rangeStart && task.dueDate <= rangeEnd) {
        expanded.push({
          ...task,
          occurrenceDate: task.dueDate,
          parentId: task.id,
          originalId: task.id,
          isRecurringInstance: false,
          isCompletedForDate: Boolean(task.done),
        });
      }
    } else {
      const occs = generateOccurrenceStartDatesForAnchor(
        task.dueDate,
        rule,
        rangeStart,
        rangeEnd
      );
      const excludedSet = new Set(task.excludedDates ?? []);
      for (const occStr of occs) {
        if (excludedSet.has(occStr)) continue;
        const isOccDone = isTaskCompletedOnDate(task, occStr);
        expanded.push({
          ...task,
          done: isOccDone,
          occurrenceDate: occStr,
          parentId: task.id,
          originalId: task.id,
          isRecurringInstance: true,
          isCompletedForDate: isOccDone,
        });
      }
    }
  }

  return expanded;
}

export function eventOccursOnDate(event: CalEvent, dateStr: string): boolean {
  return expandEventsForRange([event], dateStr, dateStr).length > 0;
}

export function taskOccursOnDate(task: CalTask, dateStr: string): boolean {
  return expandTasksForRange([task], dateStr, dateStr).length > 0;
}

/** Scans all tasks for subtasks whose own `dueDate === dateStr`. */
export function getSubtasksDueOnDate(
  tasks: CalTask[],
  dateStr: string
): DueSubtaskEntry[] {
  if (!tasks.length || !dateStr) return [];
  const results: DueSubtaskEntry[] = [];
  for (const task of tasks) {
    if (!task.subtasks || task.subtasks.length === 0) continue;
    const parentOnSameDate = taskOccursOnDate(task, dateStr);
    for (const subtask of task.subtasks) {
      if (subtask.dueDate === dateStr) {
        results.push({ subtask, parentTask: task, parentOnSameDate });
      }
    }
  }
  return results;
}

export function getNextOccurrenceDateForEvent(event: CalEvent, from: Date): Date | null {
  const f = new Date(from);
  f.setHours(0, 0, 0, 0);
  const fromStr = formatDateStr(f);

  const rule = normalizeRepeatRule(event);
  if (!rule) {
    const effectiveEnd =
      event.endDate && event.endDate >= event.startDate ? event.endDate : event.startDate;
    if (effectiveEnd < fromStr) return null;
    const nextStr = event.startDate >= fromStr ? event.startDate : fromStr;
    return parseDateStr(nextStr);
  }

  const horizonStr = addDaysToDateStr(fromStr, 370);
  const legacyEnd = !event.repeat && event.repeatDays?.length && event.endDate ? event.endDate : undefined;
  const occs = generateOccurrenceStartDatesForAnchor(event.startDate, rule, fromStr, horizonStr, legacyEnd);
  if (occs.length === 0) return null;
  return parseDateStr(occs[0]);
}

/** Human-readable repeat summary for any RepeatRule + anchorDate. */
export function formatRepeatRule(rule: EventRepeatRule | null | undefined, anchorDate: string): string {
  if (!rule || rule.frequency === "none") return "Does not repeat";

  const anchor = parseDateStr(anchorDate);
  const anchorDow = anchor.getDay();
  const anchorDay = anchor.getDate();
  const anchorMonth = MONTH_FULL[anchor.getMonth()];
  const interval = Math.max(1, Math.floor(rule.interval ?? 1));

  const formatMonthlyPart = (prefix: string) => {
    const mode = rule.monthlyMode ?? "dayOfMonth";
    if (mode === "firstDay") return `${prefix} on the 1st`;
    if (mode === "lastDay") return `${prefix} on the last day`;
    if (mode === "nthWeekday") {
      const nth = rule.nthWeek ?? getAnchorNthWeek(anchorDate).nthWeek;
      const wd = rule.nthWeekday ?? anchorDow;
      const nthLabel = nth === -1 ? "last" : ordinalSuffix(nth);
      return `${prefix} on the ${nthLabel} ${DOW_FULL[wd]}`;
    }
    const day = rule.dayOfMonth ?? anchorDay;
    return `${prefix} on the ${ordinalSuffix(day)}`;
  };

  let base = "";
  switch (rule.frequency) {
    case "daily":
      base = "Every day";
      break;
    case "weekdays":
      base = "Every weekday (Mon–Fri)";
      break;
    case "weekly": {
      const days = rule.daysOfWeek?.length ? rule.daysOfWeek : [anchorDow];
      if (days.length === 1) {
        base = `Every week on ${DOW_FULL[days[0]]}`;
      } else {
        base = `Every week on ${[...days].sort((a, b) => a - b).map(d => DOW_SHORT[d]).join(", ")}`;
      }
      break;
    }
    case "biweekly": {
      const days = rule.daysOfWeek?.length ? rule.daysOfWeek : [anchorDow];
      if (days.length === 1) {
        base = `Every 2 weeks on ${DOW_FULL[days[0]]}`;
      } else {
        base = `Every 2 weeks on ${[...days].sort((a, b) => a - b).map(d => DOW_SHORT[d]).join(", ")}`;
      }
      break;
    }
    case "monthly":
      base = formatMonthlyPart("Monthly");
      break;
    case "yearly":
      base = `Yearly on ${anchorMonth} ${ordinalSuffix(anchorDay)}`;
      break;
    case "custom": {
      const unit = rule.unit ?? "week";
      if (unit === "day") {
        base = interval === 1 ? "Every day" : `Every ${interval} days`;
      } else if (unit === "week") {
        const prefix = interval === 1 ? "Every week" : `Every ${interval} weeks`;
        const days = rule.daysOfWeek?.length ? rule.daysOfWeek : [anchorDow];
        base = `${prefix} on ${[...days].sort((a, b) => a - b).map(d => DOW_SHORT[d]).join(", ")}`;
      } else if (unit === "month") {
        const prefix = interval === 1 ? "Monthly" : `Every ${interval} months`;
        base = formatMonthlyPart(prefix);
      } else {
        const prefix = interval === 1 ? "Yearly" : `Every ${interval} years`;
        base = `${prefix} on ${anchorMonth} ${ordinalSuffix(anchorDay)}`;
      }
      break;
    }
    default:
      base = "Does not repeat";
  }

  if (rule.endType === "date" && rule.endDate) {
    const d = parseDateStr(rule.endDate);
    base += ` · Until ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
  } else if (rule.endType === "count" && rule.count) {
    base += ` · ${rule.count} time${rule.count === 1 ? "" : "s"}`;
  }

  return base;
}

export function formatRepeatSummary(event: CalEvent): string {
  const rule = normalizeRepeatRule(event);
  return formatRepeatRule(rule, event.startDate);
}
