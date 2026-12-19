import type { CalEvent } from "../app/App";

export type HolidayCategory = "federal" | "observance";

export interface USHolidayEvent extends CalEvent {
  date: string;
  allDay: true;
  isHoliday: true;
  holidayCategory: HolidayCategory;
}

export const SHOW_US_HOLIDAYS_KEY = "osp_show_us_holidays";
export const INCLUDE_OBSERVANCES_KEY = "osp_include_holiday_observances";

export function loadHolidayPrefs(): { showHolidays: boolean; includeObservances: boolean } {
  try {
    const rawShow = localStorage.getItem(SHOW_US_HOLIDAYS_KEY);
    const rawObs = localStorage.getItem(INCLUDE_OBSERVANCES_KEY);
    return {
      showHolidays: rawShow === null ? true : rawShow === "true",
      includeObservances: rawObs === null ? true : rawObs === "true",
    };
  } catch {
    return { showHolidays: true, includeObservances: true };
  }
}

export function saveHolidayPrefs(prefs: { showHolidays: boolean; includeObservances: boolean }): void {
  try {
    localStorage.setItem(SHOW_US_HOLIDAYS_KEY, String(prefs.showHolidays));
    localStorage.setItem(INCLUDE_OBSERVANCES_KEY, String(prefs.includeObservances));
  } catch {
    /* ignore quota errors */
  }
}

function fmtDate(year: number, month1: number, day: number): string {
  return `${year}-${String(month1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Return the day-of-month (1–31) of the nth occurrence of `weekday` (0=Sun..6=Sat)
 * in `month1` (1–12) of `year`.
 */
function nthWeekdayOfMonth(year: number, month1: number, weekday: number, n: number): number {
  const firstDow = new Date(year, month1 - 1, 1).getDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (n - 1) * 7;
}

/**
 * Return the day-of-month (1–31) of the last occurrence of `weekday` (0=Sun..6=Sat)
 * in `month1` (1–12) of `year`.
 */
function lastWeekdayOfMonth(year: number, month1: number, weekday: number): number {
  const lastDay = new Date(year, month1, 0).getDate();
  const lastDow = new Date(year, month1 - 1, lastDay).getDay();
  const diff = (lastDow - weekday + 7) % 7;
  return lastDay - diff;
}

/**
 * Standard Meeus/Jones/Butcher algorithm for Gregorian Easter Sunday.
 */
function computeEasterSunday(year: number): { month1: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month1 = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month1, day };
}

function makeHoliday(
  year: number,
  slug: string,
  title: string,
  dateStr: string,
  holidayCategory: HolidayCategory
): USHolidayEvent {
  return {
    id: `holiday-${year}-${slug}`,
    title,
    date: dateStr,
    startDate: dateStr,
    endDate: dateStr,
    startTime: "",
    endTime: "",
    allDay: true,
    groupId: null,
    notes: holidayCategory === "federal" ? "US Federal Holiday" : "US Observance",
    repeatDays: [],
    isExternal: true,
    isHoliday: true,
    holidayCategory,
    externalColor: holidayCategory === "federal" ? "#D99B43" : "#76ABAE",
    externalFeedLabel: holidayCategory === "federal" ? "US Federal Holiday" : "US Observance",
  };
}

export function getUSHolidaysForYear(year: number, includeObservances = true): USHolidayEvent[] {
  const federal: USHolidayEvent[] = [
    makeHoliday(year, "new-years-day", "New Year's Day", fmtDate(year, 1, 1), "federal"),
    makeHoliday(
      year,
      "mlk-day",
      "Martin Luther King Jr. Day",
      fmtDate(year, 1, nthWeekdayOfMonth(year, 1, 1, 3)),
      "federal"
    ),
    makeHoliday(
      year,
      "presidents-day",
      "Presidents' Day",
      fmtDate(year, 2, nthWeekdayOfMonth(year, 2, 1, 3)),
      "federal"
    ),
    makeHoliday(
      year,
      "memorial-day",
      "Memorial Day",
      fmtDate(year, 5, lastWeekdayOfMonth(year, 5, 1)),
      "federal"
    ),
    makeHoliday(year, "juneteenth", "Juneteenth", fmtDate(year, 6, 19), "federal"),
    makeHoliday(year, "independence-day", "Independence Day", fmtDate(year, 7, 4), "federal"),
    makeHoliday(
      year,
      "labor-day",
      "Labor Day",
      fmtDate(year, 9, nthWeekdayOfMonth(year, 9, 1, 1)),
      "federal"
    ),
    makeHoliday(
      year,
      "columbus-day",
      "Columbus Day / Indigenous Peoples' Day",
      fmtDate(year, 10, nthWeekdayOfMonth(year, 10, 1, 2)),
      "federal"
    ),
    makeHoliday(year, "veterans-day", "Veterans Day", fmtDate(year, 11, 11), "federal"),
    makeHoliday(
      year,
      "thanksgiving",
      "Thanksgiving Day",
      fmtDate(year, 11, nthWeekdayOfMonth(year, 11, 4, 4)),
      "federal"
    ),
    makeHoliday(year, "christmas-day", "Christmas Day", fmtDate(year, 12, 25), "federal"),
  ];

  if (!includeObservances) return federal;

  const easter = computeEasterSunday(year);
  const observances: USHolidayEvent[] = [
    makeHoliday(year, "valentines-day", "Valentine's Day", fmtDate(year, 2, 14), "observance"),
    makeHoliday(year, "st-patricks-day", "St. Patrick's Day", fmtDate(year, 3, 17), "observance"),
    makeHoliday(year, "easter", "Easter Sunday", fmtDate(year, easter.month1, easter.day), "observance"),
    makeHoliday(
      year,
      "mothers-day",
      "Mother's Day",
      fmtDate(year, 5, nthWeekdayOfMonth(year, 5, 0, 2)),
      "observance"
    ),
    makeHoliday(
      year,
      "fathers-day",
      "Father's Day",
      fmtDate(year, 6, nthWeekdayOfMonth(year, 6, 0, 3)),
      "observance"
    ),
    makeHoliday(year, "halloween", "Halloween", fmtDate(year, 10, 31), "observance"),
    makeHoliday(year, "christmas-eve", "Christmas Eve", fmtDate(year, 12, 24), "observance"),
    makeHoliday(year, "new-years-eve", "New Year's Eve", fmtDate(year, 12, 31), "observance"),
  ];

  return [...federal, ...observances].sort((a, b) => a.date.localeCompare(b.date));
}

export function getUSHolidaysForRange(
  startDate: string,
  endDate: string,
  includeObservances = true
): USHolidayEvent[] {
  const startYear = Number(startDate.slice(0, 4));
  const endYear = Number(endDate.slice(0, 4));
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) return [];
  const results: USHolidayEvent[] = [];
  for (let y = startYear; y <= endYear; y++) {
    const yearHolidays = getUSHolidaysForYear(y, includeObservances);
    for (const h of yearHolidays) {
      if (h.date >= startDate && h.date <= endDate) {
        results.push(h);
      }
    }
  }
  return results;
}
