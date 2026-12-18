import type { CalEvent } from "../app/App";

export type EventRepeatFrequency =
  | "none"
  | "daily"
  | "weekly"
  | "biweekly"
  | "monthly"
  | "yearly"
  | "custom";

export type EventCustomRepeatUnit = "day" | "week" | "month" | "year";
export type EventRepeatEndType = "never" | "date" | "count";

export interface EventRepeatRule {
  frequency: EventRepeatFrequency;
  interval?: number;
  unit?: EventCustomRepeatUnit;
  daysOfWeek?: number[];
  endType?: EventRepeatEndType;
  endDate?: string;
  count?: number;
}

export interface ExpandedCalEvent extends CalEvent {
  /** YYYY-MM-DD of this rendered occurrence */
  occurrenceDate: string;
  /** Parent event id (same as `id`) */
  parentId: string;
  /** True when generated from a recurring rule */
  isRecurringInstance: boolean;
}

// ─── Pure Date String Helpers (timezone-safe local YYYY-MM-DD) ───────────────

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

function daysInMonth(year: number, monthZeroIndexed: number): number {
  return new Date(year, monthZeroIndexed + 1, 0).getDate();
}

function makeClampedDate(year: number, monthZeroIndexed: number, day: number): Date {
  const clamped = Math.min(day, daysInMonth(year, monthZeroIndexed));
  return new Date(year, monthZeroIndexed, clamped, 0, 0, 0, 0);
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
 * Generates occurrence start dates (YYYY-MM-DD) for a repeating event up to `maxDateStr`.
 * Respects `never`, `date`, and `count` end conditions cleanly.
 */
function generateOccurrenceStartDates(
  event: CalEvent,
  rule: EventRepeatRule,
  rangeStart: string,
  rangeEnd: string
): string[] {
  if (!event.startDate || rangeEnd < event.startDate) return [];

  const startD = parseDateStr(event.startDate);
  const startDow = startD.getDay();
  const anchorDay = startD.getDate();
  const anchorMonth = startD.getMonth();
  const anchorYear = startD.getFullYear();

  const { unit, interval, daysOfWeek } = resolveEffectiveUnitAndInterval(rule, startDow);

  const endByDate =
    rule.endType === "date" && rule.endDate
      ? rule.endDate
      : !event.repeat && event.repeatDays?.length && event.endDate
      ? event.endDate
      : undefined;

  const hardEnd = endByDate && endByDate < rangeEnd ? endByDate : rangeEnd;
  if (hardEnd < event.startDate) return [];

  const maxCount =
    rule.endType === "count" ? Math.max(1, Math.floor(rule.count ?? 1)) : Infinity;

  const results: string[] = [];
  let emittedCount = 0;

  if (unit === "day") {
    let cursorStr = event.startDate;
    // Fast-forward if no count limit and cursor is way before rangeStart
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
    if (maxCount === Infinity && event.startDate < rangeStart) {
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
        if (occStr < event.startDate) continue;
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
    let step = 0;
    if (maxCount === Infinity && event.startDate < rangeStart) {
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
      const occStr = formatDateStr(makeClampedDate(y, m, anchorDay));
      if (occStr > hardEnd) break;
      if (occStr >= event.startDate) {
        emittedCount++;
        if (occStr >= rangeStart) results.push(occStr);
        if (emittedCount >= maxCount) break;
      }
      step += interval;
    }
    return results;
  }

  // unit === "year"
  let stepY = 0;
  if (maxCount === Infinity && event.startDate < rangeStart) {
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
    if (occStr >= event.startDate) {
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
      // Recurring event: support multi-day span only when event uses new `repeat` rule cleanly
      const spanDays = ev.repeat
        ? Math.max(0, ev.endDate && ev.endDate >= ev.startDate ? diffDaysDateStr(ev.startDate, ev.endDate) : 0)
        : 0;

      // Expand search start slightly earlier if recurring occurrences can span multiple days
      const searchStart =
        spanDays > 0 ? addDaysToDateStr(rangeStart, -Math.min(spanDays, 31)) : rangeStart;

      const occStarts = generateOccurrenceStartDates(ev, rule, searchStart, rangeEnd);
      const seenDays = new Set<string>();

      for (const occStart of occStarts) {
        for (let offset = 0; offset <= spanDays; offset++) {
          const dayStr = offset === 0 ? occStart : addDaysToDateStr(occStart, offset);
          if (dayStr < rangeStart || dayStr > rangeEnd) continue;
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

export function eventOccursOnDate(event: CalEvent, dateStr: string): boolean {
  return expandEventsForRange([event], dateStr, dateStr).length > 0;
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
  const occs = generateOccurrenceStartDates(event, rule, fromStr, horizonStr);
  if (occs.length === 0) return null;
  return parseDateStr(occs[0]);
}

const DOW_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatRepeatSummary(event: CalEvent): string {
  const rule = normalizeRepeatRule(event);
  if (!rule) return "Does not repeat";

  let base = "";
  const interval = Math.max(1, rule.interval ?? 1);

  switch (rule.frequency) {
    case "daily":
      base = "Every day";
      break;
    case "weekly":
      base = "Every week";
      break;
    case "biweekly":
      base = "Every 2 weeks";
      break;
    case "monthly":
      base = "Every month";
      break;
    case "yearly":
      base = "Every year";
      break;
    case "custom": {
      const unit = rule.unit ?? "week";
      const plural = interval === 1 ? "" : "s";
      base = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}${plural}`;
      if (unit === "week" && rule.daysOfWeek?.length) {
        const daysLabel = [...rule.daysOfWeek]
          .sort((a, b) => a - b)
          .map(d => DOW_SHORT[d])
          .join(", ");
        base += ` (${daysLabel})`;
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
