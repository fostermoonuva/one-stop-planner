// ─── Deterministic Universal Quick-Capture Parser ────────────────────────────
import type { Category } from "../components/BudgetView";

export type QuickCaptureIntent = "expense" | "event" | "task" | "food";

export interface ParsedQuickCapture {
  intent: QuickCaptureIntent;
  raw: string;
  // Expense
  amount?: number;
  description?: string;
  categoryId?: string | null;
  categoryLabel?: string;
  // Event / Task
  title?: string;
  dateStr?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  // Food
  foodQuery?: string;
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function addDays(base: Date, days: number): Date {
  const r = new Date(base);
  r.setHours(0, 0, 0, 0);
  r.setDate(r.getDate() + days);
  return r;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

function parseDateToken(text: string, now: Date): { dateStr: string; matched: string | null } {
  const lower = text.toLowerCase();
  const base = new Date(now);
  base.setHours(0, 0, 0, 0);

  if (/\btomorrow\b/.test(lower)) {
    return { dateStr: toDateKey(addDays(base, 1)), matched: "tomorrow" };
  }
  if (/\btoday\b/.test(lower)) {
    return { dateStr: toDateKey(base), matched: "today" };
  }

  const dowMatch = lower.match(/\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/);
  if (dowMatch) {
    const targetDow = WEEKDAY_MAP[dowMatch[1]];
    let delta = targetDow - base.getDay();
    if (delta <= 0) delta += 7;
    return { dateStr: toDateKey(addDays(base, delta)), matched: dowMatch[0] };
  }

  return { dateStr: toDateKey(base), matched: null };
}

function parseTimeToken(text: string): { startTime: string; endTime: string; matched: string } | null {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] || "0");
  const ap = m[3].toLowerCase();
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  const startTotal = Math.min(23 * 60 + 59, h * 60 + min);
  const endTotal = Math.min(23 * 60 + 59, startTotal + 60);
  const fmt = (tot: number) => `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
  return { startTime: fmt(startTotal), endTime: fmt(endTotal), matched: m[0] };
}

function fuzzyMatchCategory(text: string, categories: Category[]): Category | null {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 2);
  if (tokens.length === 0) return null;

  for (const cat of categories) {
    const catLower = cat.name.toLowerCase();
    for (const tok of tokens) {
      if (catLower.includes(tok) || tok.includes(catLower.split("/")[0])) {
        return cat;
      }
    }
  }
  return null;
}

export function parseQuickCapture(
  rawInput: string,
  categories: Category[] = [],
  now = new Date()
): ParsedQuickCapture | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  // 1. Food intent: starts with "log ", "ate ", "eat ", "food:"
  const foodMatch = raw.match(/^(?:log|ate|eat|food:?)\s+(.+)$/i);
  if (foodMatch && !raw.includes("$")) {
    return {
      intent: "food",
      raw,
      foodQuery: foodMatch[1].trim(),
    };
  }

  // 2. Explicit Task intent: starts with "todo:" or "task:"
  const taskPrefixMatch = raw.match(/^(?:todo|task):?\s+(.+)$/i);
  if (taskPrefixMatch) {
    const body = taskPrefixMatch[1].trim();
    const dt = parseDateToken(body, now);
    const cleaned = dt.matched
      ? body.replace(new RegExp(`\\b${dt.matched}\\b`, "i"), "").replace(/\s{2,}/g, " ").trim()
      : body;
    return {
      intent: "task",
      raw,
      title: cleaned || body,
      dateStr: dt.dateStr,
    };
  }

  // 3. Expense intent: contains $amount
  const priceMatch = raw.match(/\$(\d+(?:\.\d{1,2})?)/);
  if (priceMatch) {
    const amount = Number(priceMatch[1]);
    const withoutPrice = raw.replace(priceMatch[0], " ").replace(/\s{2,}/g, " ").trim();
    const matchedCat = fuzzyMatchCategory(withoutPrice, categories);
    // Strip trailing category token if matched verbatim
    let desc = withoutPrice;
    if (matchedCat) {
      const catFirstWord = matchedCat.name.toLowerCase().split(/[^a-z0-9]+/)[0];
      if (catFirstWord && desc.toLowerCase().endsWith(catFirstWord)) {
        desc = desc.slice(0, desc.length - catFirstWord.length).trim();
      }
    }
    return {
      intent: "expense",
      raw,
      amount,
      description: desc || withoutPrice || "Expense",
      categoryId: matchedCat?.id ?? null,
      categoryLabel: matchedCat?.name ?? "Uncategorized",
      dateStr: toDateKey(now),
    };
  }

  // 4. Event intent: contains an explicit clock time (e.g. "Dentist Fri 2pm", "Lunch tomorrow 12:30pm")
  const timeToken = parseTimeToken(raw);
  if (timeToken) {
    const dt = parseDateToken(raw, now);
    let cleaned = raw.replace(timeToken.matched, " ");
    if (dt.matched) {
      cleaned = cleaned.replace(new RegExp(`\\b${dt.matched}\\b`, "i"), " ");
    }
    cleaned = cleaned.replace(/\bat\b/i, " ").replace(/\s{2,}/g, " ").trim();
    return {
      intent: "event",
      raw,
      title: cleaned || "New Event",
      dateStr: dt.dateStr,
      startTime: timeToken.startTime,
      endTime: timeToken.endTime,
    };
  }

  // 5. Fallback -> Task
  const dt = parseDateToken(raw, now);
  const cleaned = dt.matched
    ? raw.replace(new RegExp(`\\b${dt.matched}\\b`, "i"), " ").replace(/\s{2,}/g, " ").trim()
    : raw;
  return {
    intent: "task",
    raw,
    title: cleaned || raw,
    dateStr: dt.dateStr,
  };
}
