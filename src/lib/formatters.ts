import type { MealType } from "../app/App";

const USD_EXACT_FMT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const USD_WHOLE_FMT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Exact two-decimal USD string. Negatives always render as `-$84.00`. */
export function formatCurrency(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const normalized = Object.is(safe, -0) ? 0 : safe;
  return USD_EXACT_FMT.format(normalized);
}

/** Whole-dollar USD string (for tight summary readouts). Negatives always render as `-$84`. */
export function formatCurrencyWhole(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const normalized = Object.is(safe, -0) ? 0 : safe;
  return USD_WHOLE_FMT.format(normalized);
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Formats a `YYYY-MM-DD` ISO date string into a readable label like `Dec 27, 2026` (or `Dec 27` when `includeYear` is false). */
export function formatDisplayDate(isoDate: string, includeYear = true): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const month = MONTH_SHORT[(m || 1) - 1] ?? "Jan";
  return includeYear ? `${month} ${d}, ${y}` : `${month} ${d}`;
}

/** Default meal slot based on local time of day. */
export function getDefaultMealTypeByTime(date = new Date()): MealType {
  const hour = date.getHours();
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

/** Returns `⌘K` on macOS/iOS devices and `Ctrl K` on Windows/Linux/other. */
export function getCommandShortcutLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl K";
  const platform = (navigator.platform || "").toLowerCase();
  const ua = (navigator.userAgent || "").toLowerCase();
  const isApple = platform.includes("mac") || platform.includes("iphone") || platform.includes("ipad") || /macintosh|mac os x|iphone|ipad/.test(ua);
  return isApple ? "⌘K" : "Ctrl K";
}
