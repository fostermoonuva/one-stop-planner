import type {
  CalEvent,
  CalTask,
  CalGoal,
  GoalLog,
  Group,
  CalWorkout,
  CalMeal,
} from "../app/App";
import type {
  BudgetTransaction,
  MonthlyBudgetCategory,
  Category,
  BudgetCategory,
  Account,
} from "../components/BudgetView";
import type { NutritionGoals } from "../data/commonFoods";
import { eventOccursOnDate } from "./recurrence";
import { loadAppPreferences } from "./appPreferences";
import type { SleepLog, WeightLog } from "./healthTypes";
import {
  computeFoodBudgetStatus,
  getDailyNutritionTotals,
  DEFAULT_KCAL_PER_DRINK,
  type AlcoholLog,
  type BodyProfile,
} from "./nutritionEngine";

export interface DailyReflection {
  id: string;
  date: string; // YYYY-MM-DD
  mood: 1 | 2 | 3 | 4 | 5;
  highlight: string;
  tags?: string[];
}

// ─── Storage Constants ────────────────────────────────────────────────────────

const DISMISSED_INSIGHTS_KEY = "osp_dismissed_insights";
const WEEKLY_REVIEW_DAY_KEY = "osp_weekly_review_day";
const COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

const DEFAULT_CAL_TARGET = 2000;
const DEFAULT_PRO_TARGET = 150;

const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const FOOD_KEYWORDS = [
  "food", "dining", "restaurant", "eat", "takeout", "delivery",
  "cafe", "coffee", "lunch", "dinner", "breakfast", "grocery", "groceries", "snack",
];

// ─── Public Types ─────────────────────────────────────────────────────────────

export type LoadRating = "Light" | "Moderate" | "Busy";
export type BriefMode = "morning" | "midday" | "night";
export type TrendCategory = "fitness" | "budget" | "schedule" | "cross";

export interface TimeWindow {
  startMin: number;
  endMin: number;
  durationMin: number;
  label: string;
  reason?: string;
}

export interface DailyWindowsResult {
  dateStr: string;
  eventCount: number;
  loadRating: LoadRating;
  openGaps: TimeWindow[];
  bestWorkoutWindow: TimeWindow | null;
  bestLunchWindow: TimeWindow | null;
  firstEventStartMin: number | null;
  firstEventTitle: string | null;
  workoutLoggedToday?: boolean;
  preferredWorkoutStartMin?: number | null;
}

export interface CrossDomainTrend {
  id: string;
  category: TrendCategory;
  title: string;
  detail: string;
  metricBadge: string;
}

export interface TrendReadiness {
  trackedDays: number;
  workoutDays: number;
  restDays: number;
  busyDays: number;
  lightDays: number;
  mealLoggedDays: number;
  minBucketTarget: number;
  daysNeededForBaseline: number;
}

export interface MiddayNudge {
  id: string;
  kind: "protein" | "workout" | "trend";
  title: string;
  detail: string;
  metricBadge?: string;
  dismissible: boolean;
}

export interface MiddaySummary {
  accomplished: {
    tasksDone: number;
    habitsDone: number;
    workoutsLogged: number;
    caloriesLogged: number;
    proteinLogged: number;
  };
  remaining: {
    tasksOpen: number;
    habitsLeft: number;
    proteinLeft: number;
    caloriesLeft: number;
    upcomingEventsCount: number;
    nextEventLabel: string | null;
    openWorkoutWindow: TimeWindow | null;
  };
}

export interface DailyBriefResult {
  mode: BriefMode;
  headline: string;
  subline: string;
  loadRating: LoadRating;
  workoutWindow: TimeWindow | null;
  workoutLoggedToday: boolean;
  lunchWindow: TimeWindow | null;
  // Morning specific
  workoutStreakDays: number;
  daysSinceLastWorkout: number | null;
  budgetAlertText: string | null;
  dailySafeToSpend: number | null;
  // Midday specific
  middayItems: MiddayNudge[];
  middaySummary: MiddaySummary;
  // Night specific
  scorecard: {
    tasksDone: number;
    tasksTotal: number;
    habitsDone: number;
    habitsTotal: number;
    spentToday: number;
    proteinToday: number;
    proteinTarget: number;
    caloriesToday: number;
    caloriesTarget: number;
  };
  unfinishedTasks: { id: string; title: string }[];
  tomorrowFirstEventLabel: string | null;
  tomorrowLoadRating: LoadRating;
}

export interface DayLoadEntry {
  dateStr: string;
  dayName: string;
  dateLabel: string;
  eventCount: number;
  loadRating: LoadRating;
}

export interface WeeklyOverviewResult {
  startDateStr: string;
  endDateStr: string;
  rangeLabel: string;
  totalWorkouts: number;
  avgDailyProtein: number;
  avgDailyCalories: number;
  mealLoggedDays: number;
  habitCompletionPct: number;
  totalSpent: number;
  highestScoringDay: {
    dateStr: string;
    label: string;
    score: number;
  } | null;
  next7DaysLoad: DayLoadEntry[];
}

export interface MonthlyCategorySummary {
  id: string;
  name: string;
  color: string;
  spent: number;
  allocated: number;
  pct: number;
}

export interface MonthlyOverviewResult {
  monthKey: string;
  monthLabel: string;
  pillars: {
    income: number;
    spending: number;
    taxes: number;
    invest: number;
    saving: number;
  };
  topCategories: MonthlyCategorySummary[];
  totalWorkouts: number;
  longestHabitStreak: number;
  topTrend: CrossDomainTrend | null;
}

export interface InsightsDataset {
  calEvents: CalEvent[];
  calTasks: CalTask[];
  calGoals: CalGoal[];
  goalLogs: GoalLog[];
  calWorkouts: CalWorkout[];
  calMeals: CalMeal[];
  budgetTransactions: BudgetTransaction[];
  monthlyBudgetCategories: MonthlyBudgetCategory[];
  categories?: Category[];
  budgetCategories?: BudgetCategory[];
  accounts?: Account[];
  nutritionGoals?: NutritionGoals;
  sleepLogs?: SleepLog[];
  weightLogs?: WeightLog[];
  dailyReflections?: DailyReflection[];
  alcoholLogs?: AlcoholLog[];
  bodyProfile?: BodyProfile | null;
}

// ─── Internal Date & Format Helpers ───────────────────────────────────────────

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDateKey(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function shiftDate(d: Date, deltaDays: number): Date {
  const next = new Date(d);
  next.setDate(d.getDate() + deltaDays);
  next.setHours(0, 0, 0, 0);
  return next;
}

function timeToMinutes(t: string): number {
  if (!t || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const hr12 = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${hr12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${suffix}`;
}

function formatWindow(startMin: number, endMin: number): TimeWindow {
  return {
    startMin,
    endMin,
    durationMin: Math.max(0, endMin - startMin),
    label: `${formatMinutes(startMin)} – ${formatMinutes(endMin)}`,
  };
}

function eventAppliesOnDate(e: CalEvent, dateStr: string, _dow: number): boolean {
  return eventOccursOnDate(e, dateStr);
}

function taskAppliesOnDate(t: CalTask, dateStr: string, dow: number): boolean {
  if (t.repeatDays && t.repeatDays.length > 0) {
    return dateStr >= t.dueDate && t.repeatDays.includes(dow);
  }
  return t.dueDate === dateStr;
}

function isHabitGoal(g: CalGoal): boolean {
  return (g.goalType ?? "habit") === "habit";
}

function isFlexibleWeeklyGoal(g: CalGoal): boolean {
  return isHabitGoal(g) && g.frequencyType === "weekly_target" && (g.weeklyTargetDays ?? 0) > 0;
}

export interface FlexibleWeeklyProgress {
  completed: number;
  target: number;
  remaining: number;
  isMet: boolean;
  daysLeftInWeek: number;
  weekStartStr: string;
  weekEndStr: string;
}

export function getFlexibleWeeklyProgress(
  goal: CalGoal,
  goalLogs: GoalLog[],
  anchorDate = new Date()
): FlexibleWeeklyProgress {
  const anchor = new Date(anchorDate);
  anchor.setHours(0, 0, 0, 0);
  const dow = anchor.getDay(); // 0=Sun..6=Sat
  const weekStart = shiftDate(anchor, -dow);
  const weekEnd = shiftDate(weekStart, 6);
  const weekStartStr = toDateKey(weekStart);
  const weekEndStr = toDateKey(weekEnd);
  const target = Math.max(1, Math.min(7, goal.weeklyTargetDays ?? 1));

  const uniqueDays = new Set(
    goalLogs
      .filter(l => l.goalId === goal.id && l.date >= weekStartStr && l.date <= weekEndStr)
      .map(l => l.date)
  );
  const completed = uniqueDays.size;
  const remaining = Math.max(0, target - completed);
  const daysLeftInWeek = 7 - dow; // includes today

  return {
    completed,
    target,
    remaining,
    isMet: completed >= target,
    daysLeftInWeek,
    weekStartStr,
    weekEndStr,
  };
}

function buildFlexibleGoalNudges(
  dataset: InsightsDataset,
  nowDate = new Date()
): CrossDomainTrend[] {
  const nudges: CrossDomainTrend[] = [];
  const today = new Date(nowDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const dow = today.getDay();
  const flexGoals = dataset.calGoals.filter(isFlexibleWeeklyGoal);
  if (flexGoals.length === 0) return nudges;

  const todayWin = findDailyWindows(dataset.calEvents, todayStr);
  const hasOpenGap =
    todayWin.bestWorkoutWindow !== null && todayWin.bestWorkoutWindow.durationMin >= 45;
  const isLightToday = todayWin.loadRating === "Light" || hasOpenGap;

  // Upcoming light days in the rest of this Sun–Sat week
  const weekLightDayNames: string[] = [];
  for (let d = dow; d <= 6; d++) {
    const dayDate = shiftDate(today, d - dow);
    const dayLoad = findDailyWindows(dataset.calEvents, toDateKey(dayDate)).loadRating;
    if (dayLoad === "Light") weekLightDayNames.push(DAY_NAMES_SHORT[dayDate.getDay()]);
  }

  for (const g of flexGoals) {
    const fp = getFlexibleWeeklyProgress(g, dataset.goalLogs, today);
    if (fp.isMet) continue;
    const doneToday = dataset.goalLogs.some(l => l.goalId === g.id && l.date === todayStr);

    // 1. End-of-Week Catch-Up Alert (Thu–Sun, or whenever remaining >= daysLeftInWeek)
    if ((dow >= 4 || dow === 0) && fp.remaining >= fp.daysLeftInWeek) {
      nudges.push({
        id: `flex-catchup-${g.id}-${fp.weekStartStr}`,
        category: "cross",
        title: `${fp.daysLeftInWeek} day${fp.daysLeftInWeek === 1 ? "" : "s"} left to hit "${g.title}"`,
        detail: `You've logged ${fp.completed}/${fp.target} days this week. Fit in ${fp.remaining} more session${fp.remaining === 1 ? "" : "s"} before Saturday.`,
        metricBadge: `${fp.completed}/${fp.target} this wk`,
      });
      continue;
    }

    // 2. Start-of-Week Planning Nudge (Sun / Mon)
    if ((dow === 0 || dow === 1) && weekLightDayNames.length > 0) {
      nudges.push({
        id: `flex-plan-${g.id}-${fp.weekStartStr}`,
        category: "schedule",
        title: `${weekLightDayNames.length} light day${weekLightDayNames.length === 1 ? "" : "s"} this week for "${g.title}"`,
        detail: `Best open spots: ${weekLightDayNames.join(", ")} — ideal for hitting ${fp.target} day${fp.target === 1 ? "" : "s"}/wk.`,
        metricBadge: `${fp.target} days/wk`,
      });
      continue;
    }

    // 3. Light-Day Opportunity Nudge
    if (isLightToday && !doneToday) {
      nudges.push({
        id: `flex-light-${g.id}-${todayStr}`,
        category: "schedule",
        title: `Light schedule — great chance for "${g.title}"`,
        detail: `Your day looks open (${fp.completed}/${fp.target} this week). Knock out a flexible session today.`,
        metricBadge: `${fp.completed}/${fp.target} this wk`,
      });
    }
  }

  return nudges;
}

function goalAppliesOnDate(g: CalGoal, dow: number): boolean {
  return isHabitGoal(g) && (isFlexibleWeeklyGoal(g) || (g.days?.includes(dow) ?? false));
}

function classifyLoad(eventCount: number): LoadRating {
  if (eventCount <= 1) return "Light";
  if (eventCount <= 3) return "Moderate";
  return "Busy";
}

interface ResolvedCategory {
  id: string;
  name: string;
  color: string;
  allocatedAmount: number;
}

function resolveMonthCategories(
  monthKey: string,
  monthlyBudgetCategories: MonthlyBudgetCategory[],
  categories: Category[] = [],
  legacyBudgetCategories: BudgetCategory[] = []
): ResolvedCategory[] {
  const fromMonthly = monthlyBudgetCategories
    .filter(mc => mc.monthKey === monthKey)
    .map(mc => {
      const cat = categories.find(c => c.id === mc.categoryId);
      if (!cat) return null;
      return {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        allocatedAmount: mc.allocatedAmount,
      };
    })
    .filter((x): x is ResolvedCategory => x !== null);

  if (fromMonthly.length > 0) return fromMonthly;

  return legacyBudgetCategories
    .filter(c => c.type === "expense")
    .map(c => ({
      id: c.id,
      name: c.name,
      color: c.color,
      allocatedAmount: c.monthlyCap,
    }));
}

function isFoodTransaction(
  tx: BudgetTransaction,
  categories: Category[] = [],
  legacyBudgetCategories: BudgetCategory[] = []
): boolean {
  if (tx.type !== "expense") return false;
  const cat = tx.categoryId
    ? categories.find(c => c.id === tx.categoryId) ??
      legacyBudgetCategories.find(c => c.id === tx.categoryId)
    : undefined;
  const catName = (cat?.name ?? "").toLowerCase();
  const desc = (tx.description ?? "").toLowerCase();
  return FOOD_KEYWORDS.some(kw => catName.includes(kw) || desc.includes(kw));
}

function getConsecutiveWorkoutStreak(calWorkouts: CalWorkout[], refDate: Date): {
  streak: number;
  daysSinceLast: number | null;
} {
  const workoutDates = new Set(calWorkouts.map(w => w.date));
  const todayStr = toDateKey(refDate);
  const yesterdayStr = toDateKey(shiftDate(refDate, -1));

  let streak = 0;
  let cursor = workoutDates.has(todayStr)
    ? new Date(refDate)
    : workoutDates.has(yesterdayStr)
    ? shiftDate(refDate, -1)
    : null;

  if (cursor) {
    for (let i = 0; i < 365; i++) {
      if (workoutDates.has(toDateKey(cursor))) {
        streak++;
        cursor = shiftDate(cursor, -1);
      } else {
        break;
      }
    }
  }

  let daysSinceLast: number | null = null;
  if (calWorkouts.length > 0) {
    const sortedDates = [...workoutDates]
      .filter(d => d <= todayStr)
      .sort((a, b) => b.localeCompare(a));
    if (sortedDates.length > 0) {
      const lastDate = parseDateKey(sortedDates[0]);
      daysSinceLast = Math.max(0, Math.round((refDate.getTime() - lastDate.getTime()) / 86400000));
    }
  }

  return { streak, daysSinceLast };
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

// ─── A. Schedule Gap-Finder & Habit-Aware Workout Recommender ─────────────────

function ceilToNext15Min(mins: number): number {
  return Math.ceil(mins / 15) * 15;
}

function roundToNearest15Min(mins: number): number {
  return Math.round(mins / 15) * 15;
}

function computeWeightedMedian(entries: { value: number; weight: number }[]): number | null {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => a.value - b.value);
  const totalWeight = sorted.reduce((s, e) => s + e.weight, 0);
  const half = totalWeight / 2;
  let acc = 0;
  for (const e of sorted) {
    acc += e.weight;
    if (acc >= half) return e.value;
  }
  return sorted[sorted.length - 1].value;
}

export function getPreferredWorkoutStartMinutes(
  calWorkouts: CalWorkout[],
  refDate = new Date(),
  lookbackDays = 60
): { preferredStartMin: number | null; sampleCount: number } {
  const refDay = new Date(refDate);
  refDay.setHours(0, 0, 0, 0);
  const refStr = toDateKey(refDay);
  const cutoffStr = toDateKey(shiftDate(refDay, -lookbackDays));
  const targetDow = refDay.getDay();

  const entries: { value: number; weight: number }[] = [];
  for (const w of calWorkouts) {
    if (!w.date || !w.startTime || !w.startTime.includes(":")) continue;
    if (w.date < cutoffStr || w.date > refStr) continue;
    const mins = timeToMinutes(w.startTime);
    if (mins < 4 * 60 || mins > 23 * 60) continue;
    const wDow = parseDateKey(w.date).getDay();
    entries.push({ value: mins, weight: wDow === targetDow ? 2 : 1 });
  }

  if (entries.length < 3) {
    return { preferredStartMin: null, sampleCount: entries.length };
  }

  const median = computeWeightedMedian(entries);
  return {
    preferredStartMin: median !== null ? roundToNearest15Min(median) : null,
    sampleCount: entries.length,
  };
}

export function findDailyWindows(
  calEvents: CalEvent[],
  dateStr: string,
  options: {
    now?: Date;
    calTasks?: CalTask[];
    calWorkouts?: CalWorkout[];
  } = {}
): DailyWindowsResult {
  const DEFAULT_DAY_START = 7 * 60;  // 07:00
  const DAY_END = 21 * 60;           // 21:00 (9:00 PM)
  const LUNCH_START = 11 * 60 + 30;  // 11:30
  const LUNCH_END = 14 * 60;         // 14:00
  const TARGET_WORKOUT_MIN = 120;    // 2-hour block (workout + cleanup)
  const MIN_FALLBACK_MIN = 60;       // Fallback if no 2-hour gap remains

  const now = options.now ?? new Date();
  const isTodayTarget = dateStr === toDateKey(now);
  const nowTotalMin = now.getHours() * 60 + now.getMinutes();
  const DAY_START = isTodayTarget
    ? Math.max(DEFAULT_DAY_START, ceilToNext15Min(nowTotalMin))
    : DEFAULT_DAY_START;

  const d = parseDateKey(dateStr);
  const dow = d.getDay();
  const eventsOnDay = calEvents.filter(
    e => !(e as { isHoliday?: boolean }).isHoliday && eventAppliesOnDate(e, dateStr, dow)
  );

  const eventBlocks = eventsOnDay
    .filter(e => !e.allDay && Boolean(e.startTime))
    .map(e => {
      const start = timeToMinutes(e.startTime);
      const rawEnd = e.endTime ? timeToMinutes(e.endTime) : start + 60;
      const end = rawEnd > start ? rawEnd : start + 60;
      return { title: e.title, start, end };
    });

  // Include time-blocked (timed, unfinished) tasks as busy blocks for gap scanning only
  const taskBlocks = (options.calTasks ?? [])
    .filter(t => !t.done && Boolean(t.dueTime) && taskAppliesOnDate(t, dateStr, dow))
    .map(t => {
      const start = timeToMinutes(t.dueTime);
      const dur = Math.max(15, t.durationMinutes ?? 30);
      return { title: t.title, start, end: start + dur };
    });

  const timedEventSorted = [...eventBlocks].sort((a, b) => a.start - b.start);
  const firstTimed = timedEventSorted[0] ?? null;

  const allBusyBlocks = [...eventBlocks, ...taskBlocks].sort((a, b) => a.start - b.start);

  // Merge busy blocks within [DAY_START, DAY_END]
  const clamped = allBusyBlocks
    .map(b => ({
      start: Math.max(DAY_START, b.start),
      end: Math.min(DAY_END, b.end),
    }))
    .filter(b => b.end > b.start);

  const merged: { start: number; end: number }[] = [];
  for (const block of clamped) {
    const prev = merged[merged.length - 1];
    if (prev && block.start <= prev.end) {
      prev.end = Math.max(prev.end, block.end);
    } else {
      merged.push({ ...block });
    }
  }

  const openGaps: TimeWindow[] = [];
  let cursor = DAY_START;
  for (const block of merged) {
    if (block.start > cursor) {
      openGaps.push(formatWindow(cursor, block.start));
    }
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < DAY_END) {
    openGaps.push(formatWindow(cursor, DAY_END));
  }

  const calWorkouts = options.calWorkouts ?? [];
  const workoutLoggedToday = calWorkouts.some(w => w.date === dateStr);
  const { preferredStartMin } = getPreferredWorkoutStartMinutes(calWorkouts, d);

  // Best Workout Window: Habit-aware 2-hour block (fallback >= 60m)
  let bestWorkoutWindow: TimeWindow | null = null;
  if (!workoutLoggedToday) {
    const twoHourGaps = openGaps.filter(g => g.durationMin >= TARGET_WORKOUT_MIN);
    const candidateGaps =
      twoHourGaps.length > 0
        ? twoHourGaps
        : openGaps.filter(g => g.durationMin >= MIN_FALLBACK_MIN);

    if (candidateGaps.length > 0) {
      if (preferredStartMin !== null) {
        const preferredLabel = formatMinutes(preferredStartMin);
        const scored = candidateGaps.map(gap => {
          const blockLen = Math.min(TARGET_WORKOUT_MIN, gap.durationMin);
          let start: number;
          let exactMatch = false;
          if (preferredStartMin >= gap.startMin && preferredStartMin <= gap.endMin - blockLen) {
            // Gap comfortably covers usual start time
            start = preferredStartMin;
            exactMatch = true;
          } else if (gap.endMin - blockLen < preferredStartMin) {
            // Gap is earlier than usual time → anchor block to end of gap
            start = gap.endMin - blockLen;
          } else {
            // Gap is later than usual time → anchor block to start of gap
            start = gap.startMin;
          }
          const end = start + blockLen;
          const dist = Math.abs(start - preferredStartMin);
          const isExactish = exactMatch || dist <= 30;
          const reason = isExactish
            ? `Matches your usual ~${preferredLabel} routine`
            : blockLen >= TARGET_WORKOUT_MIN
            ? `Closest 2-hr slot to your usual ~${preferredLabel} routine`
            : `Closest open slot to your usual ~${preferredLabel} routine`;
          return { start, end, dist, reason };
        });

        scored.sort((a, b) => a.dist - b.dist || a.start - b.start);
        const best = scored[0];
        bestWorkoutWindow = {
          ...formatWindow(best.start, best.end),
          reason: best.reason,
        };
      } else {
        const firstGap = candidateGaps[0];
        const blockLen = Math.min(TARGET_WORKOUT_MIN, firstGap.durationMin);
        bestWorkoutWindow = {
          ...formatWindow(firstGap.startMin, firstGap.startMin + blockLen),
          reason:
            blockLen >= TARGET_WORKOUT_MIN
              ? "Next 2-hr open slot today"
              : "Next open slot today",
        };
      }
    }
  }

  // Best Lunch Window: >= 30m overlap with 11:30–14:00
  let bestLunchWindow: TimeWindow | null = null;
  for (const gap of openGaps) {
    const overlapStart = Math.max(gap.startMin, LUNCH_START);
    const overlapEnd = Math.min(gap.endMin, LUNCH_END);
    if (overlapEnd - overlapStart >= 30) {
      bestLunchWindow = formatWindow(overlapStart, overlapEnd);
      break;
    }
  }

  return {
    dateStr,
    eventCount: eventsOnDay.length,
    loadRating: classifyLoad(eventsOnDay.length),
    openGaps,
    bestWorkoutWindow,
    bestLunchWindow,
    firstEventStartMin: firstTimed ? firstTimed.start : null,
    firstEventTitle: firstTimed ? firstTimed.title : null,
    workoutLoggedToday,
    preferredWorkoutStartMin: preferredStartMin,
  };
}

// ─── C. Cross-Domain Trend Detector ───────────────────────────────────────────

export function getTrendReadiness(dataset: InsightsDataset, referenceDate = new Date()): TrendReadiness {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const lookbackStart = toDateKey(shiftDate(today, -59));

  const allDates: string[] = [
    ...dataset.calWorkouts.map(w => w.date),
    ...dataset.calMeals.map(m => m.date),
    ...dataset.budgetTransactions.map(t => t.date),
    ...dataset.goalLogs.map(l => l.date),
    ...dataset.calTasks.map(t => t.dueDate),
  ].filter(d => d && d <= todayStr && d >= lookbackStart);

  if (allDates.length === 0) {
    return {
      trackedDays: 0,
      workoutDays: 0,
      restDays: 0,
      busyDays: 0,
      lightDays: 0,
      mealLoggedDays: 0,
      minBucketTarget: 5,
      daysNeededForBaseline: 5,
    };
  }

  const earliest = allDates.sort()[0];
  const workoutSet = new Set(dataset.calWorkouts.map(w => w.date));
  const mealDaySet = new Set(dataset.calMeals.map(m => m.date));

  let trackedDays = 0;
  let workoutDays = 0;
  let restDays = 0;
  let busyDays = 0;
  let lightDays = 0;
  let mealLoggedDays = 0;

  let cur = parseDateKey(earliest);
  while (toDateKey(cur) <= todayStr) {
    const k = toDateKey(cur);
    trackedDays++;
    if (workoutSet.has(k)) workoutDays++;
    else restDays++;

    if (mealDaySet.has(k)) mealLoggedDays++;

    const windows = findDailyWindows(dataset.calEvents, k);
    if (windows.loadRating === "Busy") busyDays++;
    if (windows.loadRating === "Light") lightDays++;

    cur = shiftDate(cur, 1);
  }

  const minPairProgress = Math.max(
    Math.min(workoutDays, restDays),
    Math.min(busyDays, lightDays)
  );
  const daysNeededForBaseline = Math.max(0, 5 - minPairProgress);

  return {
    trackedDays,
    workoutDays,
    restDays,
    busyDays,
    lightDays,
    mealLoggedDays,
    minBucketTarget: 5,
    daysNeededForBaseline,
  };
}

export function detectCrossDomainTrends(
  dataset: InsightsDataset,
  referenceDate = new Date()
): CrossDomainTrend[] {
  const trends: CrossDomainTrend[] = [];
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const lookbackStart = toDateKey(shiftDate(today, -59));

  const categories = dataset.categories ?? [];
  const legacyCats = dataset.budgetCategories ?? [];

  // Identify active tracking window (last 60 days, starting from earliest logged datum)
  const datedEntries = [
    ...dataset.calWorkouts.map(w => w.date),
    ...dataset.calMeals.map(m => m.date),
    ...dataset.budgetTransactions.map(t => t.date),
    ...dataset.goalLogs.map(l => l.date),
    ...dataset.calTasks.map(t => t.dueDate),
  ].filter(d => d && d >= lookbackStart && d <= todayStr);

  if (datedEntries.length > 0) {
    const earliest = datedEntries.sort()[0];
    const dayKeys: string[] = [];
    let cur = parseDateKey(earliest);
    while (toDateKey(cur) <= todayStr) {
      dayKeys.push(toDateKey(cur));
      cur = shiftDate(cur, 1);
    }

    const workoutDates = new Set(dataset.calWorkouts.map(w => w.date));

    // Precompute per-day food spend, protein, and productivity
    const foodSpendByDay = new Map<string, number>();
    for (const tx of dataset.budgetTransactions) {
      if (tx.date >= earliest && tx.date <= todayStr && isFoodTransaction(tx, categories, legacyCats)) {
        foodSpendByDay.set(tx.date, (foodSpendByDay.get(tx.date) ?? 0) + tx.amount);
      }
    }

    const proteinByDay = new Map<string, number>();
    const mealDays = new Set<string>();
    for (const m of dataset.calMeals) {
      if (m.date >= earliest && m.date <= todayStr) {
        mealDays.add(m.date);
        proteinByDay.set(m.date, (proteinByDay.get(m.date) ?? 0) + m.protein);
      }
    }

    // 1. Busy Days vs. Dining/Food Spend
    const busyFood: number[] = [];
    const lightFood: number[] = [];
    for (const k of dayKeys) {
      const load = findDailyWindows(dataset.calEvents, k).loadRating;
      const spend = foodSpendByDay.get(k) ?? 0;
      if (load === "Busy") busyFood.push(spend);
      else if (load === "Light") lightFood.push(spend);
    }
    if (busyFood.length >= 5 && lightFood.length >= 5) {
      const avgBusy = avg(busyFood);
      const avgLight = avg(lightFood);
      const base = Math.max(avgBusy, avgLight);
      const pctDiff = avgLight > 0
        ? Math.round(((avgBusy - avgLight) / avgLight) * 100)
        : avgBusy > 0 ? 100 : 0;
      if (base > 0 && Math.abs(pctDiff) >= 15) {
        const higher = pctDiff > 0;
        trends.push({
          id: "trend-busy-food-spend",
          category: "cross",
          title: higher
            ? "Busy days drive higher food spending"
            : "Light days see higher dining spend",
          detail: `You average $${avgBusy.toFixed(0)}/day on food during Busy days (4+ events) vs. $${avgLight.toFixed(0)}/day on Light days.`,
          metricBadge: `${pctDiff > 0 ? "+" : ""}${pctDiff}% food spend`,
        });
      }
    }

    // 2. Workout Days vs. Food Spend
    const workoutFood: number[] = [];
    const restFood: number[] = [];
    for (const k of dayKeys) {
      const spend = foodSpendByDay.get(k) ?? 0;
      if (workoutDates.has(k)) workoutFood.push(spend);
      else restFood.push(spend);
    }
    if (workoutFood.length >= 5 && restFood.length >= 5) {
      const avgWo = avg(workoutFood);
      const avgRest = avg(restFood);
      const base = Math.max(avgWo, avgRest);
      const pctDiff = avgRest > 0
        ? Math.round(((avgWo - avgRest) / avgRest) * 100)
        : avgWo > 0 ? 100 : 0;
      if (base > 0 && Math.abs(pctDiff) >= 15) {
        trends.push({
          id: "trend-workout-food-spend",
          category: "cross",
          title: pctDiff > 0
            ? "Workout days coincide with higher food spend"
            : "You spend less on food on workout days",
          detail: `Food spending averages $${avgWo.toFixed(0)}/day when you train vs. $${avgRest.toFixed(0)}/day on rest days.`,
          metricBadge: `${pctDiff > 0 ? "+" : ""}${pctDiff}% vs rest`,
        });
      }
    }

    // 3. Workout Days vs. Protein Hit Rate (>= 90% of configured target)
    const proTarget = dataset.nutritionGoals?.protein || DEFAULT_PRO_TARGET;
    const workoutProteinHits: number[] = [];
    const restProteinHits: number[] = [];
    const proteinFloor = proTarget * 0.9;
    for (const k of dayKeys) {
      if (!mealDays.has(k)) continue;
      const hit = (proteinByDay.get(k) ?? 0) >= proteinFloor ? 1 : 0;
      if (workoutDates.has(k)) workoutProteinHits.push(hit);
      else restProteinHits.push(hit);
    }
    if (workoutProteinHits.length >= 5 && restProteinHits.length >= 5) {
      const rateWo = Math.round(avg(workoutProteinHits) * 100);
      const rateRest = Math.round(avg(restProteinHits) * 100);
      const diffPts = Math.abs(rateWo - rateRest);
      const relDiff = rateRest > 0 ? diffPts / rateRest : (rateWo > 0 ? 1 : 0);
      if (diffPts >= 15 || (relDiff >= 0.15 && Math.max(rateWo, rateRest) > 0)) {
        trends.push({
          id: "trend-workout-protein-hit",
          category: "fitness",
          title: rateWo >= rateRest
            ? "Workouts boost your protein consistency"
            : "Rest days lead to higher protein hit rate",
          detail: `You hit >=90% protein (${Math.round(proteinFloor)}g) on ${rateWo}% of workout days vs. ${rateRest}% of rest days.`,
          metricBadge: `${rateWo}% vs ${rateRest}%`,
        });
      }
    }

    // 4. Workout Days vs. Daily Productivity (avg task/goal completion %)
    const workoutProd: number[] = [];
    const restProd: number[] = [];
    for (const k of dayKeys) {
      const dObj = parseDateKey(k);
      const dow = dObj.getDay();
      const tasks = dataset.calTasks.filter(t => taskAppliesOnDate(t, k, dow));
      const goals = dataset.calGoals.filter(g => goalAppliesOnDate(g, dow));
      const totalItems = tasks.length + goals.length;
      if (totalItems === 0) continue;

      const doneTasks = tasks.filter(t => t.done).length;
      const doneGoals = goals.filter(g =>
        dataset.goalLogs.some(l => l.goalId === g.id && l.date === k)
      ).length;
      const completionPct = ((doneTasks + doneGoals) / totalItems) * 100;

      if (workoutDates.has(k)) workoutProd.push(completionPct);
      else restProd.push(completionPct);
    }
    if (workoutProd.length >= 5 && restProd.length >= 5) {
      const avgWo = Math.round(avg(workoutProd));
      const avgRest = Math.round(avg(restProd));
      const relDiff = avgRest > 0
        ? Math.round(((avgWo - avgRest) / avgRest) * 100)
        : avgWo > 0 ? 100 : 0;
      if (Math.abs(avgWo - avgRest) >= 15 || (Math.abs(relDiff) >= 15 && Math.max(avgWo, avgRest) > 0)) {
        trends.push({
          id: "trend-workout-productivity",
          category: "cross",
          title: avgWo >= avgRest
            ? "Training correlates with stronger daily follow-through"
            : "Rest days show higher task & habit completion",
          detail: `Task & goal completion averages ${avgWo}% on workout days compared to ${avgRest}% on rest days.`,
          metricBadge: `${avgWo}% vs ${avgRest}%`,
        });
      }
    }
  }

  // 5. Budget Velocity vs. Month Progress (% spent exceeds % month elapsed by >= 20%)
  const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const monthElapsedPct = Math.round((today.getDate() / daysInMonth) * 100);
  const monthCats = resolveMonthCategories(
    monthKey,
    dataset.monthlyBudgetCategories,
    categories,
    legacyCats
  );
  const monthExpenses = dataset.budgetTransactions.filter(
    t => t.date.startsWith(monthKey) && t.type === "expense" && !t.excludeFromBudget
  );

  let fastestPacingCat: { name: string; spentPct: number; gap: number; spent: number; cap: number } | null = null;
  for (const cat of monthCats) {
    if (cat.allocatedAmount <= 0) continue;
    const spent = monthExpenses
      .filter(t => t.categoryId === cat.id)
      .reduce((s, t) => s + t.amount, 0);
    const spentPct = Math.round((spent / cat.allocatedAmount) * 100);
    const gap = spentPct - monthElapsedPct;
    if (gap >= 20 && (!fastestPacingCat || gap > fastestPacingCat.gap)) {
      fastestPacingCat = {
        name: cat.name,
        spentPct,
        gap,
        spent,
        cap: cat.allocatedAmount,
      };
    }
  }

  if (fastestPacingCat) {
    trends.push({
      id: "trend-budget-velocity",
      category: "budget",
      title: `${fastestPacingCat.name} is pacing ${fastestPacingCat.gap}% ahead of month`,
      detail: `${fastestPacingCat.spentPct}% spent ($${fastestPacingCat.spent.toFixed(0)} of $${fastestPacingCat.cap.toFixed(0)}) while the month is ${monthElapsedPct}% complete.`,
      metricBadge: `${fastestPacingCat.spentPct}% vs ${monthElapsedPct}% mo`,
    });
  }

  // Sleep correlations (strict guardrails: >= 5 days in both buckets and >= 15% delta)
  const sleepLogs = (dataset.sleepLogs ?? []).filter(
    l => l.date >= lookbackStart && l.date <= todayStr
  );
  if (sleepLogs.length >= 10) {
    const wellRested = sleepLogs.filter(l => l.hours >= 7);
    const shortSleep = sleepLogs.filter(l => l.hours < 7);

    if (wellRested.length >= 5 && shortSleep.length >= 5) {
      const woDates = new Set(dataset.calWorkouts.map(w => w.date));

      // 1. Sleep vs. Daily Productivity
      const prodForDates = (logs: SleepLog[]): number[] => {
        const vals: number[] = [];
        for (const sl of logs) {
          const d = parseDateKey(sl.date);
          const dow = d.getDay();
          const dayTasks = dataset.calTasks.filter(t => taskAppliesOnDate(t, sl.date, dow));
          const dayGoals = dataset.calGoals.filter(g => goalAppliesOnDate(g, dow));
          const total = dayTasks.length + dayGoals.length;
          if (total === 0) continue;
          const done =
            dayTasks.filter(t => t.done).length +
            dayGoals.filter(g =>
              dataset.goalLogs.some(gl => gl.goalId === g.id && gl.date === sl.date)
            ).length;
          vals.push((done / total) * 100);
        }
        return vals;
      };
      const wrProd = prodForDates(wellRested);
      const ssProd = prodForDates(shortSleep);
      if (wrProd.length >= 5 && ssProd.length >= 5) {
        const avgWr = avg(wrProd);
        const avgSs = avg(ssProd);
        const base = Math.max(1, Math.min(avgWr, avgSs));
        if (Math.abs(avgWr - avgSs) / base >= 0.15) {
          const higher = avgWr >= avgSs;
          trends.push({
            id: "trend-sleep-productivity",
            category: "cross",
            title: higher
              ? "Well-rested days drive higher task completion"
              : "Short sleep didn't lower recent completion",
            detail: `Avg completion is ${Math.round(avgWr)}% on 7h+ sleep days vs. ${Math.round(avgSs)}% on <7h sleep days.`,
            metricBadge: `${Math.round(avgWr)}% vs ${Math.round(avgSs)}%`,
          });
        }
      }

      // 2. Sleep vs. Workout Frequency
      const wrWoRate = (wellRested.filter(l => woDates.has(l.date)).length / wellRested.length) * 100;
      const ssWoRate = (shortSleep.filter(l => woDates.has(l.date)).length / shortSleep.length) * 100;
      const woBase = Math.max(1, Math.min(wrWoRate, ssWoRate));
      if (Math.abs(wrWoRate - ssWoRate) / woBase >= 0.15 && Math.abs(wrWoRate - ssWoRate) >= 10) {
        trends.push({
          id: "trend-sleep-workouts",
          category: "fitness",
          title:
            wrWoRate > ssWoRate
              ? "You work out more often after 7h+ sleep"
              : "More workouts logged on shorter-sleep days",
          detail: `Workout rate is ${Math.round(wrWoRate)}% on 7h+ sleep days vs. ${Math.round(ssWoRate)}% on <7h sleep days.`,
          metricBadge: `${Math.round(wrWoRate)}% vs ${Math.round(ssWoRate)}%`,
        });
      }

      // 3. Sleep vs. Food Spend
      const foodFor = (logs: SleepLog[]): number => {
        const sum = logs.reduce((acc, sl) => {
          const daySum = dataset.budgetTransactions
            .filter(
              tx =>
                tx.date === sl.date &&
                isFoodTransaction(tx, categories, legacyCats)
            )
            .reduce((s, tx) => s + tx.amount, 0);
          return acc + daySum;
        }, 0);
        return sum / logs.length;
      };
      const wrFood = foodFor(wellRested);
      const ssFood = foodFor(shortSleep);
      const foodBase = Math.max(1, Math.min(wrFood, ssFood));
      if (ssFood > wrFood && (ssFood - wrFood) / foodBase >= 0.15 && ssFood - wrFood >= 5) {
        const pctMore = Math.round(((ssFood - wrFood) / Math.max(1, wrFood)) * 100);
        trends.push({
          id: "trend-sleep-food-spend",
          category: "budget",
          title: `Food spending rises ${pctMore}% after short sleep`,
          detail: `Avg food spend is $${ssFood.toFixed(0)} on <7h sleep days vs. $${wrFood.toFixed(0)} on 7h+ sleep days.`,
          metricBadge: `+$${(ssFood - wrFood).toFixed(0)}/day`,
        });
      }
    }
  }

  // Mood correlations (strict guardrails: >= 5 days in both buckets and >= 15% delta)
  const reflections = (dataset.dailyReflections ?? []).filter(
    r => r.date >= lookbackStart && r.date <= todayStr
  );
  if (reflections.length >= 10) {
    const highMood = reflections.filter(r => r.mood >= 4);
    const lowMood = reflections.filter(r => r.mood <= 3);
    if (highMood.length >= 5 && lowMood.length >= 5) {
      const woDates = new Set(dataset.calWorkouts.map(w => w.date));
      const sleepByDate = new Map((dataset.sleepLogs ?? []).map(s => [s.date, s.hours]));

      const hmWoRate = (highMood.filter(r => woDates.has(r.date)).length / highMood.length) * 100;
      const lmWoRate = (lowMood.filter(r => woDates.has(r.date)).length / lowMood.length) * 100;
      if (Math.abs(hmWoRate - lmWoRate) / Math.max(1, Math.min(hmWoRate, lmWoRate)) >= 0.15 && Math.abs(hmWoRate - lmWoRate) >= 10) {
        trends.push({
          id: "trend-mood-workouts",
          category: "fitness",
          title: hmWoRate >= lmWoRate ? "High-mood days pair with more workouts" : "Workouts stay strong even on lower-mood days",
          detail: `Workout rate is ${Math.round(hmWoRate)}% on mood 4–5 days vs. ${Math.round(lmWoRate)}% on mood 1–3 days.`,
          metricBadge: `${Math.round(hmWoRate)}% vs ${Math.round(lmWoRate)}%`,
        });
      }

      const hmSleep = highMood.map(r => sleepByDate.get(r.date)).filter((x): x is number => typeof x === "number");
      const lmSleep = lowMood.map(r => sleepByDate.get(r.date)).filter((x): x is number => typeof x === "number");
      if (hmSleep.length >= 5 && lmSleep.length >= 5) {
        const hmGoodSleep = (hmSleep.filter(h => h >= 7).length / hmSleep.length) * 100;
        const lmGoodSleep = (lmSleep.filter(h => h >= 7).length / lmSleep.length) * 100;
        if (Math.abs(hmGoodSleep - lmGoodSleep) / Math.max(1, Math.min(hmGoodSleep, lmGoodSleep)) >= 0.15 && Math.abs(hmGoodSleep - lmGoodSleep) >= 10) {
          trends.push({
            id: "trend-mood-sleep",
            category: "cross",
            title: "Better sleep tracks with higher daily mood",
            detail: `7h+ sleep hit ${Math.round(hmGoodSleep)}% of mood 4–5 days vs. ${Math.round(lmGoodSleep)}% of mood 1–3 days.`,
            metricBadge: `${Math.round(hmGoodSleep)}% vs ${Math.round(lmGoodSleep)}%`,
          });
        }
      }

      const habitRateFor = (rows: DailyReflection[]): number[] => {
        const out: number[] = [];
        for (const r of rows) {
          const dow = parseDateKey(r.date).getDay();
          const scheduled = dataset.calGoals.filter(g => goalAppliesOnDate(g, dow));
          if (scheduled.length === 0) continue;
          const done = scheduled.filter(g => dataset.goalLogs.some(gl => gl.goalId === g.id && gl.date === r.date)).length;
          out.push((done / scheduled.length) * 100);
        }
        return out;
      };
      const hmHabits = habitRateFor(highMood);
      const lmHabits = habitRateFor(lowMood);
      if (hmHabits.length >= 5 && lmHabits.length >= 5) {
        const avgHm = avg(hmHabits);
        const avgLm = avg(lmHabits);
        if (Math.abs(avgHm - avgLm) / Math.max(1, Math.min(avgHm, avgLm)) >= 0.15) {
          trends.push({
            id: "trend-mood-habits",
            category: "cross",
            title: avgHm >= avgLm ? "Higher mood days boost habit completion" : "Habits hold steady across moods",
            detail: `Habit completion averages ${Math.round(avgHm)}% on mood 4–5 days vs. ${Math.round(avgLm)}% on mood 1–3 days.`,
            metricBadge: `${Math.round(avgHm)}% vs ${Math.round(avgLm)}%`,
          });
        }
      }
    }
  }

  // Flexible Weekly Goal schedule-aware nudges
  const flexNudges = buildFlexibleGoalNudges(dataset, referenceDate);
  trends.push(...flexNudges);

  // ── Phase 1 Interconnected Health, Alcohol & Food Budget Rules ─────────────
  const alcoholLogs = dataset.alcoholLogs ?? [];
  const foodBudget = computeFoodBudgetStatus(
    dataset.budgetCategories ?? [],
    dataset.monthlyBudgetCategories ?? [],
    dataset.categories ?? [],
    dataset.budgetTransactions ?? [],
    referenceDate
  );

  // (a) Food Budget vs. Protein
  if (foodBudget.hasBudget && foodBudget.isOverPace) {
    const proTarget = dataset.nutritionGoals?.protein ?? DEFAULT_PRO_TARGET;
    const recentStart = toDateKey(shiftDate(today, -6));
    const proByDay = new Map<string, number>();
    for (const m of dataset.calMeals) {
      if (m.date >= recentStart && m.date <= todayStr) {
        proByDay.set(m.date, (proByDay.get(m.date) ?? 0) + (m.protein || 0));
      }
    }
    const proDays = Array.from(proByDay.values());
    if (proDays.length >= 2) {
      const avgPro = avg(proDays);
      if (avgPro < proTarget * 0.85) {
        trends.push({
          id: "trend-food-budget-protein",
          category: "cross",
          title: "Tight food budget & protein below target",
          detail: `Food budget is at $${Math.max(0, foodBudget.dailyRemainingPace).toFixed(0)}/day left while protein averages ${Math.round(avgPro)}g vs ${proTarget}g target — try grocery meal prep.`,
          metricBadge: `${Math.round(avgPro)}g / ${proTarget}g`,
        });
      }
    }
  }

  // Group drinks by date for alcohol rules
  const drinksByDate = new Map<string, { drinks: number; calories: number }>();
  for (const al of alcoholLogs) {
    const prev = drinksByDate.get(al.date) ?? { drinks: 0, calories: 0 };
    drinksByDate.set(al.date, {
      drinks: prev.drinks + (Number(al.drinks) || 0),
      calories: prev.calories + (Number(al.estimatedCalories) || 0),
    });
  }

  // (b) Alcohol vs. Sleep (2+ drinks vs. 0 drinks)
  const sleepAll = dataset.sleepLogs ?? [];
  if (sleepAll.length >= 4 && alcoholLogs.length > 0) {
    const alcSleep = sleepAll.filter(s => (drinksByDate.get(s.date)?.drinks ?? 0) >= 2);
    const soberSleep = sleepAll.filter(s => (drinksByDate.get(s.date)?.drinks ?? 0) === 0);
    if (alcSleep.length >= 2 && soberSleep.length >= 3) {
      const alcAvgQ = avg(alcSleep.map(s => s.quality));
      const sobAvgQ = avg(soberSleep.map(s => s.quality));
      const alcAvgH = avg(alcSleep.map(s => s.hours));
      const sobAvgH = avg(soberSleep.map(s => s.hours));
      if (Math.abs(sobAvgQ - alcAvgQ) >= 0.4 || Math.abs(sobAvgH - alcAvgH) >= 0.4) {
        trends.push({
          id: "trend-alcohol-sleep",
          category: "cross",
          title: alcAvgQ < sobAvgQ ? "2+ drink nights dip sleep quality" : "Alcohol nights & sleep trend",
          detail: `Sleep averages ${alcAvgH.toFixed(1)}h (quality ${alcAvgQ.toFixed(1)}/5) after 2+ drinks vs ${sobAvgH.toFixed(1)}h (${sobAvgQ.toFixed(1)}/5) on 0-drink nights.`,
          metricBadge: `${alcAvgH.toFixed(1)}h vs ${sobAvgH.toFixed(1)}h`,
        });
      }
    }
  }

  // (c) Alcohol vs. Workouts & Deficit
  const weekStartStr = toDateKey(shiftDate(today, -6));
  const weekAlc = alcoholLogs.filter(a => a.date >= weekStartStr && a.date <= todayStr);
  if (weekAlc.length > 0) {
    const weekDrinks = weekAlc.reduce((s, a) => s + (Number(a.drinks) || 0), 0);
    const weekAlcKcal = weekAlc.reduce((s, a) => s + (Number(a.estimatedCalories) || 0), 0);
    const weeklyPaceAbs = Math.abs(dataset.bodyProfile?.weeklyPaceLbs ?? 0.5);
    const weeklyDeficitKcal = Math.max(500, weeklyPaceAbs * 3500);
    const pctOfDeficit = Math.round((weekAlcKcal / weeklyDeficitKcal) * 100);

    const woDates = new Set(dataset.calWorkouts.map(w => w.date));
    const drinkDates = Array.from(drinksByDate.entries())
      .filter(([d, v]) => d >= lookbackStart && d < todayStr && v.drinks >= 1)
      .map(([d]) => d);
    let nextDayWoNote = "";
    if (drinkDates.length >= 2) {
      const nextDayHits = drinkDates.filter(d => {
        const dt = parseDateKey(d);
        dt.setDate(dt.getDate() + 1);
        return woDates.has(toDateKey(dt));
      }).length;
      const rate = Math.round((nextDayHits / drinkDates.length) * 100);
      nextDayWoNote = ` Next-day workout rate after drinking: ${rate}%.`;
    }

    trends.push({
      id: "trend-alcohol-deficit",
      category: "fitness",
      title: `Alcohol is ${pctOfDeficit}% of your weekly deficit`,
      detail: `${weekDrinks.toFixed(1).replace(/\.0$/, "")} drinks (${Math.round(weekAlcKcal)} kcal) logged in the last 7 days.${nextDayWoNote}`,
      metricBadge: `${Math.round(weekAlcKcal)} kcal`,
    });
  }

  // (d) Alcohol Health + Cost (monthly drinks vs alcohol/bar/dining spend)
  const monthPrefix = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const monthDrinks = alcoholLogs
    .filter(a => a.date.startsWith(monthPrefix))
    .reduce((s, a) => s + (Number(a.drinks) || 0), 0);
  if (monthDrinks > 0 || foodBudget.alcoholSpentThisMonth > 0) {
    trends.push({
      id: "trend-alcohol-cost",
      category: "budget",
      title: "Monthly alcohol health & spend",
      detail: `${monthDrinks.toFixed(1).replace(/\.0$/, "")} drinks logged this month alongside $${foodBudget.alcoholSpentThisMonth.toFixed(0)} in alcohol/bar spend.`,
      metricBadge: `$${foodBudget.alcoholSpentThisMonth.toFixed(0)}`,
    });
  }

  return trends;
}

// ─── B. Time-Aware Daily Brief ────────────────────────────────────────────────

export function getDailyBrief(
  dataset: InsightsDataset,
  options: {
    now?: Date;
    dismissedIds?: string[];
  } = {}
): DailyBriefResult {
  const now = options.now ?? new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();
  const totalMins = hour * 60 + minute;

  const mode: BriefMode =
    hour < 11 ? "morning" : totalMins < 19 * 60 + 30 ? "midday" : "night";

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const todayDow = today.getDay();

  const tomorrow = shiftDate(today, 1);
  const tomorrowStr = toDateKey(tomorrow);

  const todayWindows = findDailyWindows(dataset.calEvents, todayStr, {
    now,
    calTasks: dataset.calTasks,
    calWorkouts: dataset.calWorkouts,
  });
  const tomorrowWindows = findDailyWindows(dataset.calEvents, tomorrowStr, {
    now,
    calTasks: dataset.calTasks,
    calWorkouts: dataset.calWorkouts,
  });

  // Fitness cadence
  const { streak: workoutStreakDays, daysSinceLast: daysSinceLastWorkout } =
    getConsecutiveWorkoutStreak(dataset.calWorkouts, today);

  // Budget guardrail
  const monthKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const daysLeftInMonth = Math.max(1, daysInMonth - today.getDate() + 1);
  const monthCats = resolveMonthCategories(
    monthKey,
    dataset.monthlyBudgetCategories,
    dataset.categories ?? [],
    dataset.budgetCategories ?? []
  );
  const monthExpenses = dataset.budgetTransactions.filter(
    t => t.date.startsWith(monthKey) && t.type === "expense" && !t.excludeFromBudget
  );

  let totalBudget = 0;
  const totalSpent = monthExpenses.reduce((s, t) => s + t.amount, 0);
  let highestUtilCat: { name: string; pct: number } | null = null;
  for (const cat of monthCats) {
    totalBudget += cat.allocatedAmount;
    const catSpent = monthExpenses
      .filter(t => t.categoryId === cat.id)
      .reduce((s, t) => s + t.amount, 0);
    if (cat.allocatedAmount > 0) {
      const pct = Math.round((catSpent / cat.allocatedAmount) * 100);
      if (pct >= 80 && (!highestUtilCat || pct > highestUtilCat.pct)) {
        highestUtilCat = { name: cat.name, pct };
      }
    }
  }

  const dailySafeToSpend = totalBudget > 0
    ? Math.max(0, Math.round((totalBudget - totalSpent) / daysLeftInMonth))
    : null;
  const budgetAlertText = highestUtilCat
    ? `${highestUtilCat.name} at ${highestUtilCat.pct}% of monthly cap`
    : dailySafeToSpend !== null
    ? `$${dailySafeToSpend}/day safe-to-spend`
    : null;

  // Nutrition & workout today (incl. standalone alcohol calories)
  const dayTotals = getDailyNutritionTotals(todayStr, dataset.calMeals, dataset.alcoholLogs ?? []);
  const proteinToday = dayTotals.protein;
  const caloriesToday = dayTotals.totalConsumedCalories;
  const todaysWorkouts = dataset.calWorkouts.filter(w => w.date === todayStr);
  const workoutToday = todaysWorkouts.length > 0;

  // Upcoming events remaining today
  const remainingEventsToday = dataset.calEvents
    .filter(e => eventAppliesOnDate(e, todayStr, todayDow))
    .filter(e => {
      if (e.allDay || !e.startTime) return false;
      const start = timeToMinutes(e.startTime);
      const end = e.endTime ? timeToMinutes(e.endTime) : start + 60;
      return end > totalMins;
    })
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  const nextRemainingEvent = remainingEventsToday[0] ?? null;
  const remainingOpenWorkoutWindow = !workoutToday ? todayWindows.bestWorkoutWindow : null;

  // Tasks, habits & spend today
  const todaysTasks = dataset.calTasks.filter(t => taskAppliesOnDate(t, todayStr, todayDow));
  const tasksDone = todaysTasks.filter(t => t.done).length;
  const tasksTotal = todaysTasks.length;
  const unfinishedTasks = todaysTasks
    .filter(t => !t.done && (!t.repeatDays || t.repeatDays.length === 0))
    .map(t => ({ id: t.id, title: t.title }));

  const todaysGoals = dataset.calGoals.filter(g => goalAppliesOnDate(g, todayDow));
  const habitsDone = todaysGoals.filter(g =>
    dataset.goalLogs.some(l => l.goalId === g.id && l.date === todayStr)
  ).length;
  const habitsTotal = todaysGoals.length;

  const spentToday = dataset.budgetTransactions
    .filter(t => t.date === todayStr && t.type === "expense" && !t.excludeFromBudget)
    .reduce((s, t) => s + t.amount, 0);

  // Cross-domain trends (excluding dismissed)
  const dismissedSet = new Set(options.dismissedIds ?? []);
  const activeTrends = detectCrossDomainTrends(dataset, now).filter(
    t => !dismissedSet.has(t.id)
  );

  const calTarget = dataset.nutritionGoals?.calories || DEFAULT_CAL_TARGET;
  const proTarget = dataset.nutritionGoals?.protein || DEFAULT_PRO_TARGET;

  // Midday priority items (max 2)
  const middayItems: MiddayNudge[] = [];
  const proteinPct = Math.round((proteinToday / proTarget) * 100);
  if (hour >= 15 && proteinPct < 50) {
    middayItems.push({
      id: "midday-protein-pacing",
      kind: "protein",
      title: `Protein pacing: ${proteinToday}g / ${proTarget}g (${proteinPct}%)`,
      detail: `Log a high-protein meal or snack to close the ${proTarget - proteinToday}g gap.`,
      metricBadge: `${proteinPct}% protein`,
      dismissible: false,
    });
  }
  if (!workoutToday && todayWindows.bestWorkoutWindow) {
    middayItems.push({
      id: "midday-workout-window",
      kind: "workout",
      title: `Workout window: ${todayWindows.bestWorkoutWindow.label}`,
      detail: todayWindows.bestWorkoutWindow.reason ?? `${todayWindows.bestWorkoutWindow.durationMin}m gap available on a ${todayWindows.loadRating.toLowerCase()} schedule.`,
      metricBadge: `${todayWindows.bestWorkoutWindow.durationMin}m open`,
      dismissible: false,
    });
  }
  if (middayItems.length < 2 && activeTrends.length > 0) {
    const topTrend = activeTrends[0];
    middayItems.push({
      id: topTrend.id,
      kind: "trend",
      title: topTrend.title,
      detail: topTrend.detail,
      metricBadge: topTrend.metricBadge,
      dismissible: true,
    });
  }

  // Headline + subline per mode
  let headline = "";
  let subline = "";

  const flexGoalNudges = buildFlexibleGoalNudges(dataset, now);

  if (mode === "morning") {
    const cadencePart = workoutStreakDays > 0
      ? `${workoutStreakDays}d workout streak`
      : daysSinceLastWorkout !== null
      ? `${daysSinceLastWorkout}d since last workout`
      : "Ready for a fresh workout block";
    const windowPart = workoutToday
      ? "Workout logged today"
      : todayWindows.bestWorkoutWindow
      ? `Workout window ${todayWindows.bestWorkoutWindow.label}`
      : "Schedule packed for the rest of today";
    const flexHint = flexGoalNudges[0]?.title ?? null;
    const overdueCount = dataset.calTasks.filter(t => !t.done && Boolean(t.dueDate) && t.dueDate < todayStr).length;
    const overdueHint =
      overdueCount > 0
        ? `${overdueCount} overdue task${overdueCount === 1 ? "" : "s"} — check ${overdueCount === 1 ? "it" : "them"} off or move to today`
        : null;
    headline = `Morning Brief · ${todayWindows.loadRating} Day (${todayWindows.eventCount} event${todayWindows.eventCount === 1 ? "" : "s"})`;
    subline = [
      overdueHint,
      flexHint,
      windowPart,
      todayWindows.bestLunchWindow ? `Lunch ${todayWindows.bestLunchWindow.label}` : null,
      cadencePart,
      budgetAlertText,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (mode === "midday") {
    if (middayItems.length > 0) {
      headline = middayItems[0].title;
      subline = middayItems[1]
        ? `Also: ${middayItems[1].title}`
        : middayItems[0].detail;
    } else {
      headline = `Midday Pulse · ${todayWindows.loadRating} schedule`;
      subline = `${tasksDone}/${tasksTotal} tasks done · ${proteinToday}/${proTarget}g protein · ${habitsDone}/${habitsTotal} habits`;
    }
  } else {
    const tomorrowFirst =
      tomorrowWindows.firstEventStartMin !== null
        ? `First event ${formatMinutes(tomorrowWindows.firstEventStartMin)}`
        : "Open morning";
    headline = `Night Brief · ${tasksDone}/${tasksTotal} tasks · ${habitsDone}/${habitsTotal} habits · $${spentToday.toFixed(0)} spent`;
    subline = `Nutrition: ${proteinToday}/${proTarget}g protein, ${caloriesToday}/${calTarget} cal · Tomorrow: ${tomorrowWindows.loadRating} (${tomorrowFirst})`;
  }

  return {
    mode,
    headline,
    subline,
    loadRating: todayWindows.loadRating,
    workoutWindow: todayWindows.bestWorkoutWindow,
    workoutLoggedToday: workoutToday,
    lunchWindow: todayWindows.bestLunchWindow,
    workoutStreakDays,
    daysSinceLastWorkout,
    budgetAlertText,
    dailySafeToSpend,
    middayItems: middayItems.slice(0, 2),
    middaySummary: {
      accomplished: {
        tasksDone,
        habitsDone,
        workoutsLogged: todaysWorkouts.length,
        caloriesLogged: caloriesToday,
        proteinLogged: proteinToday,
      },
      remaining: {
        tasksOpen: Math.max(0, tasksTotal - tasksDone),
        habitsLeft: Math.max(0, habitsTotal - habitsDone),
        proteinLeft: Math.max(0, proTarget - proteinToday),
        caloriesLeft: Math.max(0, calTarget - caloriesToday),
        upcomingEventsCount: remainingEventsToday.length,
        nextEventLabel: nextRemainingEvent
          ? `${formatMinutes(timeToMinutes(nextRemainingEvent.startTime))} · ${nextRemainingEvent.title}`
          : null,
        openWorkoutWindow: remainingOpenWorkoutWindow,
      },
    },
    scorecard: {
      tasksDone,
      tasksTotal,
      habitsDone,
      habitsTotal,
      spentToday,
      proteinToday,
      proteinTarget: proTarget,
      caloriesToday,
      caloriesTarget: calTarget,
    },
    unfinishedTasks,
    tomorrowFirstEventLabel:
      tomorrowWindows.firstEventStartMin !== null
        ? `${formatMinutes(tomorrowWindows.firstEventStartMin)}${tomorrowWindows.firstEventTitle ? ` (${tomorrowWindows.firstEventTitle})` : ""}`
        : null,
    tomorrowLoadRating: tomorrowWindows.loadRating,
  };
}

// ─── D. Weekly & Monthly Overviews ────────────────────────────────────────────

export function formatSlashDateRange(startDateStr: string, endDateStr: string): string {
  const [, sM, sD] = startDateStr.split("-").map(Number);
  const [, eM, eD] = endDateStr.split("-").map(Number);
  return `${sM}/${sD}-${eM}/${eD}`;
}

export function getWeeklyOverview(
  dataset: InsightsDataset,
  referenceDate = new Date(),
  startOfWeek?: "sunday" | "monday"
): WeeklyOverviewResult {
  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);
  const weekStartPref = startOfWeek ?? loadAppPreferences().startOfWeek;
  const dowOffset = weekStartPref === "monday" ? (today.getDay() + 6) % 7 : today.getDay();
  const startDate = shiftDate(today, -dowOffset);
  const endDate = shiftDate(startDate, 6);
  const startDateStr = toDateKey(startDate);
  const endDateStr = toDateKey(endDate);
  const rangeLabel = formatSlashDateRange(startDateStr, endDateStr);

  const totalWorkouts = dataset.calWorkouts.filter(
    w => w.date >= startDateStr && w.date <= endDateStr
  ).length;

  let proteinSum = 0;
  let calSum = 0;
  const mealDaySet = new Set<string>();
  for (const meal of dataset.calMeals) {
    if (meal.date >= startDateStr && meal.date <= endDateStr) {
      proteinSum += meal.protein;
      calSum += meal.calories;
      mealDaySet.add(meal.date);
    }
  }
  for (const al of dataset.alcoholLogs ?? []) {
    if (al.countedInMeal === true) continue;
    if (al.date >= startDateStr && al.date <= endDateStr) {
      const est = Number(al.estimatedCalories);
      const kcal = Number.isFinite(est) && est > 0 ? est : Math.round((Number(al.drinks) || 0) * DEFAULT_KCAL_PER_DRINK);
      if (kcal > 0) {
        calSum += kcal;
        mealDaySet.add(al.date);
      }
    }
  }
  const mealLoggedDays = mealDaySet.size;
  const avgDailyProtein = mealLoggedDays > 0 ? Math.round(proteinSum / mealLoggedDays) : 0;
  const avgDailyCalories = mealLoggedDays > 0 ? Math.round(calSum / mealLoggedDays) : 0;

  const totalSpent = dataset.budgetTransactions
    .filter(t => t.date >= startDateStr && t.date <= endDateStr && t.type === "expense" && !t.excludeFromBudget)
    .reduce((s, t) => s + t.amount, 0);

  let habitScheduledSlots = 0;
  let habitLoggedSlots = 0;
  let highestScoringDay: WeeklyOverviewResult["highestScoringDay"] = null;

  for (let i = 0; i < 7; i++) {
    const d = shiftDate(startDate, i);
    const k = toDateKey(d);
    const dow = d.getDay();

    const dayTasks = dataset.calTasks.filter(t => taskAppliesOnDate(t, k, dow));
    const dayTasksDone = dayTasks.filter(t => t.done).length;

    const dayGoals = dataset.calGoals.filter(g => goalAppliesOnDate(g, dow));
    const dayGoalsDone = dayGoals.filter(g =>
      dataset.goalLogs.some(l => l.goalId === g.id && l.date === k)
    ).length;

    habitScheduledSlots += dayGoals.length;
    habitLoggedSlots += dayGoalsDone;

    const dayEvents = dataset.calEvents.filter(e => eventAppliesOnDate(e, k, dow));
    const dayWorkouts = dataset.calWorkouts.filter(w => w.date === k);

    const taskScore = dayTasks.length > 0 ? (dayTasksDone / dayTasks.length) * 100 : 0;
    const goalScore = dayGoals.length > 0 ? (dayGoalsDone / dayGoals.length) * 100 : 0;
    const woBonus = dayWorkouts.length > 0 ? 100 : 0;
    const components: number[] = [];
    if (dayTasks.length > 0) components.push(taskScore);
    if (dayGoals.length > 0) components.push(goalScore);
    if (dayWorkouts.length > 0) components.push(woBonus);

    const dayActivity = dayTasks.length + dayGoals.length + dayWorkouts.length + dayEvents.length;
    if (dayActivity > 0 && components.length > 0) {
      const score = Math.round(avg(components));
      if (!highestScoringDay || score > highestScoringDay.score) {
        highestScoringDay = {
          dateStr: k,
          label: `${DAY_NAMES_SHORT[dow]}, ${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getDate()}`,
          score,
        };
      }
    }
  }

  const habitCompletionPct =
    habitScheduledSlots > 0 ? Math.round((habitLoggedSlots / habitScheduledSlots) * 100) : 0;

  // Next 7 Days Load Map (tomorrow through +7 days)
  const next7DaysLoad: DayLoadEntry[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = shiftDate(today, i);
    const k = toDateKey(d);
    const win = findDailyWindows(dataset.calEvents, k);
    next7DaysLoad.push({
      dateStr: k,
      dayName: i === 1 ? "Tmrw" : DAY_NAMES_SHORT[d.getDay()],
      dateLabel: `${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getDate()}`,
      eventCount: win.eventCount,
      loadRating: win.loadRating,
    });
  }

  return {
    startDateStr,
    endDateStr,
    rangeLabel,
    totalWorkouts,
    avgDailyProtein,
    avgDailyCalories,
    mealLoggedDays,
    habitCompletionPct,
    totalSpent,
    highestScoringDay,
    next7DaysLoad,
  };
}

export function getMonthlyOverview(
  dataset: InsightsDataset,
  options: { monthOffset?: 0 | -1; referenceDate?: Date } = {}
): MonthlyOverviewResult {
  const ref = options.referenceDate ?? new Date();
  const offset = options.monthOffset ?? 0;
  const targetDate = new Date(ref.getFullYear(), ref.getMonth() + offset, 1);
  const monthKey = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = `${MONTH_NAMES_SHORT[targetDate.getMonth()]} ${targetDate.getFullYear()}`;

  const monthTx = dataset.budgetTransactions.filter(t => t.date.startsWith(monthKey));
  const accounts = dataset.accounts ?? [];

  const isTaxTx = (t: BudgetTransaction): boolean => {
    if (t.transferSubtype === "tax_withholding") return true;
    const desc = (t.description || "").toLowerCase();
    const catName = t.categoryId
      ? (dataset.categories?.find(c => c.id === t.categoryId)?.name || "").toLowerCase()
      : "";
    return (
      desc.includes("tax") ||
      desc.includes("withhold") ||
      desc.includes("irs") ||
      catName.includes("tax") ||
      catName.includes("withhold")
    );
  };

  let income = 0;
  let spending = 0;
  let taxes = 0;
  let invest = 0;
  let savingsTransfers = 0;

  for (const t of monthTx) {
    const amt = Number(t.amount) || 0;
    if (t.type === "income") {
      income += amt;
    } else if (t.type === "transfer") {
      if (t.transferSubtype === "tax_withholding") {
        taxes += amt;
      } else if (
        t.transferSubtype === "investment_tba" ||
        t.transferSubtype === "investment_other"
      ) {
        invest += amt;
      } else if (t.toAccountId && accounts.find(a => a.id === t.toAccountId)?.type === "investment") {
        invest += amt;
      }
      const fromAcc = accounts.find(a => a.id === t.fromAccountId);
      const toAcc = accounts.find(a => a.id === t.toAccountId);
      const isFromSav = fromAcc?.type === "hysa" || fromAcc?.type === "savings";
      const isToSav = toAcc?.type === "hysa" || toAcc?.type === "savings";
      if (isToSav && !isFromSav) savingsTransfers += amt;
      else if (isFromSav && !isToSav) savingsTransfers -= amt;
    } else if (t.type === "expense") {
      if (t.excludeFromBudget) continue;
      if (t.categoryId && dataset.categories?.find(c => c.id === t.categoryId)?.excludeFromBudget) continue;
      if (isTaxTx(t)) taxes += amt;
      else spending += amt;
    }
  }

  const saving = income - spending - taxes - invest + savingsTransfers;

  // Top 3 spending categories
  const resolvedCats = resolveMonthCategories(
    monthKey,
    dataset.monthlyBudgetCategories,
    dataset.categories ?? [],
    dataset.budgetCategories ?? []
  );

  const categorySpendMap = new Map<string, number>();
  for (const tx of monthTx) {
    if (tx.type === "expense" && !tx.excludeFromBudget && !dataset.categories?.find(c => c.id === tx.categoryId)?.excludeFromBudget) {
      const key = tx.categoryId || "__uncategorized__";
      categorySpendMap.set(key, (categorySpendMap.get(key) ?? 0) + tx.amount);
    }
  }

  const topCategories: MonthlyCategorySummary[] = Array.from(categorySpendMap.entries())
    .map(([catId, spent]) => {
      const isUncategorized = catId === "__uncategorized__";
      const cat = !isUncategorized
        ? resolvedCats.find(c => c.id === catId) ??
          dataset.categories?.find(c => c.id === catId)
        : undefined;
      const allocated = !isUncategorized
        ? resolvedCats.find(c => c.id === catId)?.allocatedAmount ?? 0
        : 0;
      const pct = allocated > 0 ? Math.round((spent / allocated) * 100) : 0;
      return {
        id: catId,
        name: isUncategorized ? "Uncategorized" : (cat?.name ?? "Uncategorized"),
        color: isUncategorized ? "#9AA5B1" : (cat?.color ?? "#9AA5B1"),
        spent,
        allocated,
        pct,
      };
    })
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 3);

  const totalWorkouts = dataset.calWorkouts.filter(w => w.date.startsWith(monthKey)).length;

  // Longest habit streak across goals within or up to the target month
  const daysInMonth = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0).getDate();
  const today = new Date(ref);
  today.setHours(0, 0, 0, 0);
  const maxDay = offset === 0 ? Math.min(daysInMonth, today.getDate()) : daysInMonth;

  let longestHabitStreak = 0;
  for (const goal of dataset.calGoals) {
    let run = 0;
    for (let dayNum = 1; dayNum <= maxDay; dayNum++) {
      const d = new Date(targetDate.getFullYear(), targetDate.getMonth(), dayNum);
      if (!goalAppliesOnDate(goal, d.getDay())) continue;
      const k = toDateKey(d);
      const logged = dataset.goalLogs.some(l => l.goalId === goal.id && l.date === k);
      if (logged) {
        run++;
        if (run > longestHabitStreak) longestHabitStreak = run;
      } else {
        run = 0;
      }
    }
  }

  const trends = detectCrossDomainTrends(dataset, ref);
  const topTrend = trends[0] ?? null;

  return {
    monthKey,
    monthLabel,
    pillars: { income, spending, taxes, invest, saving },
    topCategories,
    totalWorkouts,
    longestHabitStreak,
    topTrend,
  };
}

// ─── E. Dismissal & Cooldown Helpers (localStorage) ───────────────────────────

export function getDismissedInsights(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DISMISSED_INSIGHTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getActiveDismissedIds(nowMs = Date.now()): string[] {
  const map = getDismissedInsights();
  return Object.entries(map)
    .filter(([, ts]) => typeof ts === "number" && nowMs - ts < COOLDOWN_MS)
    .map(([id]) => id);
}

export function isInsightDismissed(id: string, nowMs = Date.now()): boolean {
  const map = getDismissedInsights();
  const ts = map[id];
  return typeof ts === "number" && nowMs - ts < COOLDOWN_MS;
}

export function dismissInsight(id: string, nowMs = Date.now()): Record<string, number> {
  const map = getDismissedInsights();
  // Prune expired cooldown entries while saving
  const next: Record<string, number> = {};
  for (const [key, ts] of Object.entries(map)) {
    if (typeof ts === "number" && nowMs - ts < COOLDOWN_MS) {
      next[key] = ts;
    }
  }
  next[id] = nowMs;
  try {
    localStorage.setItem(DISMISSED_INSIGHTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write errors
  }
  return next;
}

export function getPreferredWeeklyReviewDay(): number {
  try {
    const raw = localStorage.getItem(WEEKLY_REVIEW_DAY_KEY);
    if (raw === null) return 0; // Default: Sunday
    const num = Number(raw);
    return Number.isInteger(num) && num >= 0 && num <= 6 ? num : 0;
  } catch {
    return 0;
  }
}

export function setPreferredWeeklyReviewDay(day: number): void {
  const clamped = Math.max(0, Math.min(6, Math.round(day)));
  try {
    localStorage.setItem(WEEKLY_REVIEW_DAY_KEY, String(clamped));
  } catch {
    // Ignore storage write errors
  }
}

export function isWeeklyReviewDue(date = new Date()): boolean {
  return date.getDay() === getPreferredWeeklyReviewDay();
}

export function isMonthlyReviewDue(date = new Date()): boolean {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return date.getDate() === lastDay;
}

const REVIEW_COMPLETED_KEY = "osp_reviews_completed_v1";
const REVIEW_BANNER_DISMISSED_KEY = "osp_review_banner_dismissed_v1";

export function isReviewCompleted(kind: "weekly" | "monthly", periodKey: string): boolean {
  try {
    const raw = localStorage.getItem(REVIEW_COMPLETED_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, boolean>;
    return Boolean(map[`${kind}:${periodKey}`]);
  } catch {
    return false;
  }
}

export function markReviewCompleted(
  kind: "weekly" | "monthly",
  periodKey: string,
  completed = true
): void {
  try {
    const raw = localStorage.getItem(REVIEW_COMPLETED_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    const k = `${kind}:${periodKey}`;
    if (completed) map[k] = true;
    else delete map[k];
    localStorage.setItem(REVIEW_COMPLETED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function isReviewBannerDismissedToday(
  kind: "weekly" | "monthly",
  date = new Date()
): boolean {
  try {
    const todayKey = toDateKey(date);
    const raw = localStorage.getItem(REVIEW_BANNER_DISMISSED_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[kind] === todayKey;
  } catch {
    return false;
  }
}

export function dismissReviewBannerToday(
  kind: "weekly" | "monthly",
  date = new Date()
): void {
  try {
    const todayKey = toDateKey(date);
    const raw = localStorage.getItem(REVIEW_BANNER_DISMISSED_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[kind] = todayKey;
    localStorage.setItem(REVIEW_BANNER_DISMISSED_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

// ─── E2. Health & Fitness Trends + Automated Review Highlights ────────────────

export interface DailyHealthTrendPoint {
  dateStr: string;
  label: string;
  shortDay: string;
  consumedCalories: number;
  burnedCalories: number;
  netCalories: number;
  protein: number;
  carbs: number;
  fat: number;
  hasMeals: boolean;
  workoutTypes: string[];
  workoutMinutes: number;
  sleepHours: number | null;
  sleepQuality: number | null;
}

export interface WorkoutSplitSummary {
  lift: number;
  cardio: number;
  stretch: number;
  sport: number;
  totalSessions: number;
  totalMinutes: number;
  totalCaloriesBurned: number;
  label: string;
}

export interface PeriodHealthTrends {
  days: DailyHealthTrendPoint[];
  calorieTarget: number;
  proteinTarget: number;
  avgCalories: number;
  avgProtein: number;
  avgCarbs: number;
  avgFat: number;
  totalBurnedCalories: number;
  proteinHitDays: number;
  mealLoggedDays: number;
  workoutSplit: WorkoutSplitSummary;
  sleepTargetHours: number;
  avgSleepHours: number | null;
  avgSleepQuality: number | null;
  sleepLoggedDays: number;
}

export interface ReviewHighlightItem {
  id: string;
  domain: "Nutrition" | "Workouts" | "Budget" | "Habits" | "Sleep";
  text: string;
}

export interface PeriodReviewHighlights {
  wentWell: ReviewHighlightItem[];
  needsImprovement: ReviewHighlightItem[];
}

function classifyWorkoutType(w: CalWorkout): "lift" | "cardio" | "stretch" | "sport" {
  const raw = String(w.workoutType || w.name || "").toLowerCase();
  if (raw.includes("cardio") || raw.includes("run") || raw.includes("bike") || raw.includes("walk") || raw.includes("swim") || raw.includes("row") || raw.includes("hiit")) {
    return "cardio";
  }
  if (raw.includes("stretch") || raw.includes("mobility") || raw.includes("yoga") || raw.includes("recovery")) {
    return "stretch";
  }
  if (raw.includes("sport") || raw.includes("soccer") || raw.includes("basket") || raw.includes("tennis") || raw.includes("golf") || raw.includes("climb")) {
    return "sport";
  }
  return "lift";
}

function workoutDurationMinutes(w: CalWorkout): number {
  const dur = Number((w as { durationMinutes?: number }).durationMinutes);
  if (Number.isFinite(dur) && dur > 0) return dur;
  if (w.startTime && w.endTime) {
    const parseMins = (t: string) => {
      const [hh, mm] = t.split(":").map(Number);
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 0;
      return hh * 60 + mm;
    };
    const diff = parseMins(w.endTime) - parseMins(w.startTime);
    if (diff > 0 && diff < 600) return diff;
  }
  return 45;
}

export function computePeriodHealthTrends(
  dataset: InsightsDataset,
  startDateStr: string,
  endDateStr: string,
  sleepTargetHours = 7.5
): PeriodHealthTrends {
  const calorieTarget = dataset.nutritionGoals?.calories || 2200;
  const proteinTarget = dataset.nutritionGoals?.protein || 150;

  const days: DailyHealthTrendPoint[] = [];
  const startParts = startDateStr.split("-").map(Number);
  const endParts = endDateStr.split("-").map(Number);
  const cursor = new Date(startParts[0], startParts[1] - 1, startParts[2], 0, 0, 0, 0);
  const endDate = new Date(endParts[0], endParts[1] - 1, endParts[2], 0, 0, 0, 0);

  let calSum = 0;
  let proSum = 0;
  let carbSum = 0;
  let fatSum = 0;
  let mealLoggedDays = 0;
  let proteinHitDays = 0;
  let totalBurnedCalories = 0;

  let lift = 0;
  let cardio = 0;
  let stretch = 0;
  let sport = 0;
  let totalMinutes = 0;

  let sleepHoursSum = 0;
  let sleepQualitySum = 0;
  let sleepQualityCount = 0;
  let sleepLoggedDays = 0;

  let guard = 0;
  while (cursor <= endDate && guard < 40) {
    guard++;
    const dateStr = toDateKey(cursor);
    const dow = cursor.getDay();
    const shortDay = DAY_NAMES_SHORT[dow];
    const label = `${MONTH_NAMES_SHORT[cursor.getMonth()]} ${cursor.getDate()}`;

    const dayTotals = getDailyNutritionTotals(dateStr, dataset.calMeals, dataset.alcoholLogs ?? []);
    const hasMeals =
      dataset.calMeals.some(m => m.date === dateStr) ||
      dayTotals.alcoholCalories > 0;
    const consumedCalories = Math.round(dayTotals.totalConsumedCalories);

    const dayWorkouts = dataset.calWorkouts.filter(w => w.date === dateStr);
    let burnedCalories = 0;
    let workoutMinutes = 0;
    const workoutTypes: string[] = [];
    for (const w of dayWorkouts) {
      const cat = classifyWorkoutType(w);
      if (cat === "lift") lift++;
      else if (cat === "cardio") cardio++;
      else if (cat === "stretch") stretch++;
      else sport++;
      workoutTypes.push(cat);
      const mins = workoutDurationMinutes(w);
      workoutMinutes += mins;
      totalMinutes += mins;
      const kcal = Number(w.caloriesBurned);
      const estBurn = Number.isFinite(kcal) && kcal > 0 ? kcal : Math.round(mins * (cat === "cardio" ? 9 : cat === "stretch" ? 3 : 6));
      burnedCalories += estBurn;
    }
    totalBurnedCalories += burnedCalories;

    if (hasMeals) {
      mealLoggedDays++;
      calSum += consumedCalories;
      proSum += dayTotals.protein;
      carbSum += dayTotals.carbs;
      fatSum += dayTotals.fat;
      if (proteinTarget > 0 && dayTotals.protein >= proteinTarget * 0.9) {
        proteinHitDays++;
      }
    }

    const sleepLog = (dataset.sleepLogs ?? []).find(s => s.date === dateStr);
    const sleepHours = sleepLog && Number.isFinite(sleepLog.hours) && sleepLog.hours > 0 ? sleepLog.hours : null;
    const sleepQuality = sleepLog && Number.isFinite(sleepLog.quality) && sleepLog.quality > 0 ? sleepLog.quality : null;
    if (sleepHours !== null) {
      sleepLoggedDays++;
      sleepHoursSum += sleepHours;
    }
    if (sleepQuality !== null) {
      sleepQualityCount++;
      sleepQualitySum += sleepQuality;
    }

    days.push({
      dateStr,
      label,
      shortDay,
      consumedCalories,
      burnedCalories,
      netCalories: consumedCalories - burnedCalories,
      protein: Math.round(dayTotals.protein),
      carbs: Math.round(dayTotals.carbs),
      fat: Math.round(dayTotals.fat),
      hasMeals,
      workoutTypes,
      workoutMinutes,
      sleepHours,
      sleepQuality,
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  const totalSessions = lift + cardio + stretch + sport;
  const splitParts: string[] = [];
  if (lift > 0) splitParts.push(`${lift} Lift`);
  if (cardio > 0) splitParts.push(`${cardio} Cardio`);
  if (stretch > 0) splitParts.push(`${stretch} Stretch`);
  if (sport > 0) splitParts.push(`${sport} Sport`);

  return {
    days,
    calorieTarget,
    proteinTarget,
    avgCalories: mealLoggedDays > 0 ? Math.round(calSum / mealLoggedDays) : 0,
    avgProtein: mealLoggedDays > 0 ? Math.round(proSum / mealLoggedDays) : 0,
    avgCarbs: mealLoggedDays > 0 ? Math.round(carbSum / mealLoggedDays) : 0,
    avgFat: mealLoggedDays > 0 ? Math.round(fatSum / mealLoggedDays) : 0,
    totalBurnedCalories,
    proteinHitDays,
    mealLoggedDays,
    workoutSplit: {
      lift,
      cardio,
      stretch,
      sport,
      totalSessions,
      totalMinutes,
      totalCaloriesBurned: totalBurnedCalories,
      label: splitParts.length > 0 ? splitParts.join(" · ") : "No sessions logged",
    },
    sleepTargetHours,
    avgSleepHours: sleepLoggedDays > 0 ? Number((sleepHoursSum / sleepLoggedDays).toFixed(1)) : null,
    avgSleepQuality: sleepQualityCount > 0 ? Number((sleepQualitySum / sleepQualityCount).toFixed(1)) : null,
    sleepLoggedDays,
  };
}

export function computePeriodReviewHighlights(
  _dataset: InsightsDataset,
  health: PeriodHealthTrends,
  opts: {
    periodLabel: string;
    isMonthly?: boolean;
    habitCompletionPct?: number;
    monthlyOverview?: MonthlyOverviewResult;
  }
): PeriodReviewHighlights {
  const wentWell: ReviewHighlightItem[] = [];
  const needsImprovement: ReviewHighlightItem[] = [];

  // Nutrition
  if (health.mealLoggedDays > 0) {
    const proRatio = health.proteinTarget > 0 ? health.avgProtein / health.proteinTarget : 0;
    if (proRatio >= 0.9) {
      wentWell.push({
        id: "pro-hit",
        domain: "Nutrition",
        text: `Hit protein goal ${health.proteinHitDays}/${health.mealLoggedDays} logged days (avg ${health.avgProtein}g / ${health.proteinTarget}g).`,
      });
    } else {
      const gap = Math.max(1, health.proteinTarget - health.avgProtein);
      needsImprovement.push({
        id: "pro-low",
        domain: "Nutrition",
        text: `Protein averaged ${health.avgProtein}g vs. ${health.proteinTarget}g target (${gap}g short/day).`,
      });
    }

    if (health.calorieTarget > 0) {
      const calDiff = health.avgCalories - health.calorieTarget;
      if (Math.abs(calDiff) <= health.calorieTarget * 0.1) {
        wentWell.push({
          id: "cal-on-target",
          domain: "Nutrition",
          text: `Calories stayed close to target (avg ${health.avgCalories.toLocaleString()} / ${health.calorieTarget.toLocaleString()} kcal).`,
        });
      } else if (calDiff > health.calorieTarget * 0.12) {
        needsImprovement.push({
          id: "cal-high",
          domain: "Nutrition",
          text: `Calories averaged ${Math.round(calDiff).toLocaleString()} kcal above daily target.`,
        });
      }
    }
  } else {
    needsImprovement.push({
      id: "no-meals",
      domain: "Nutrition",
      text: `No meals logged in ${opts.periodLabel} yet — log a few days to unlock nutrition trends.`,
    });
  }

  // Workouts
  const ws = health.workoutSplit;
  const targetSessions = opts.isMonthly ? 12 : 3;
  if (ws.totalSessions >= targetSessions) {
    wentWell.push({
      id: "wo-hit",
      domain: "Workouts",
      text: `Completed ${ws.totalSessions} sessions (${ws.label}) · ${ws.totalMinutes} active min.`,
    });
  } else if (ws.totalSessions > 0) {
    needsImprovement.push({
      id: "wo-short",
      domain: "Workouts",
      text: `${ws.totalSessions} workout${ws.totalSessions === 1 ? "" : "s"} logged (${ws.label}) — below your ${targetSessions}-session pace.`,
    });
  } else {
    needsImprovement.push({
      id: "wo-none",
      domain: "Workouts",
      text: `No workouts logged in ${opts.periodLabel}.`,
    });
  }
  if (ws.totalSessions >= 3 && ws.stretch === 0) {
    needsImprovement.push({
      id: "wo-no-stretch",
      domain: "Workouts",
      text: `0 Stretch/mobility sessions logged — consider adding 1 short recovery session.`,
    });
  }

  // Sleep
  if (health.avgSleepHours !== null) {
    if (health.avgSleepHours >= health.sleepTargetHours - 0.25) {
      wentWell.push({
        id: "sleep-hit",
        domain: "Sleep",
        text: `Averaged ${health.avgSleepHours}h sleep across ${health.sleepLoggedDays} logged night${health.sleepLoggedDays === 1 ? "" : "s"} (target ${health.sleepTargetHours}h).`,
      });
    } else {
      needsImprovement.push({
        id: "sleep-low",
        domain: "Sleep",
        text: `Sleep averaged ${health.avgSleepHours}h vs. ${health.sleepTargetHours}h target.`,
      });
    }
  }

  // Habits (weekly)
  if (typeof opts.habitCompletionPct === "number" && !opts.isMonthly) {
    if (opts.habitCompletionPct >= 75) {
      wentWell.push({
        id: "habit-hit",
        domain: "Habits",
        text: `Strong habit consistency at ${opts.habitCompletionPct}% completion.`,
      });
    } else if (opts.habitCompletionPct > 0) {
      needsImprovement.push({
        id: "habit-low",
        domain: "Habits",
        text: `Habit completion was ${opts.habitCompletionPct}% — pick 1–2 habits to protect on busy days.`,
      });
    }
  }

  // Budget (monthly)
  if (opts.monthlyOverview) {
    const mo = opts.monthlyOverview;
    if (mo.pillars.saving > 0) {
      wentWell.push({
        id: "budget-pos",
        domain: "Budget",
        text: `Positive monthly net of +$${Math.round(mo.pillars.saving).toLocaleString()}.`,
      });
    } else if (mo.pillars.saving < 0) {
      needsImprovement.push({
        id: "budget-neg",
        domain: "Budget",
        text: `Monthly net is -$${Math.abs(Math.round(mo.pillars.saving)).toLocaleString()} (spending exceeded income).`,
      });
    }
    const overCat = mo.topCategories.find(c => c.allocated > 0 && c.pct > 100);
    if (overCat) {
      needsImprovement.push({
        id: `cat-over-${overCat.id}`,
        domain: "Budget",
        text: `${overCat.name} exceeded budget by $${Math.round(overCat.spent - overCat.allocated).toLocaleString()} (${overCat.pct}%).`,
      });
    }
  }

  return { wentWell, needsImprovement };
}

// ─── F. Goals & Habits Analytics ──────────────────────────────────────────────

export interface GoalDailyTrendPoint {
  dateStr: string;
  label: string;
  scheduled: number;
  completed: number;
  rate: number | null; // null when 0 habits scheduled on that day
}

export interface GoalWeekdayRate {
  dayIndex: number;
  label: string;
  scheduled: number;
  completed: number;
  rate: number | null;
}

export interface GoalGroupRate {
  groupId: string;
  label: string;
  color: string;
  habitCount: number;
  scheduled30d: number;
  completed30d: number;
  rate: number | null;
}

export interface GoalWorkloadCorrelation {
  lightDays: number;
  lightRate: number | null;
  moderateDays: number;
  moderateRate: number | null;
  busyDays: number;
  busyRate: number | null;
  hasEnoughData: boolean;
}

export interface GoalsAnalyticsResult {
  dailyTrend30d: GoalDailyTrendPoint[];
  avg30dRate: number | null;
  totalCheckins30d: number;
  weekdayRates: GoalWeekdayRate[];
  bestDay: GoalWeekdayRate | null;
  weakestDay: GoalWeekdayRate | null;
  groupBreakdown: GoalGroupRate[];
  workloadCorrelation: GoalWorkloadCorrelation;
}

export function getGoalHabitStreak(goal: CalGoal, goalLogs: GoalLog[], anchorDate = new Date()): number {
  if (!isHabitGoal(goal)) return 0;

  // Flexible weekly goal: consecutive Sun–Sat weeks meeting weeklyTargetDays
  if (isFlexibleWeeklyGoal(goal)) {
    const target = Math.max(1, Math.min(7, goal.weeklyTargetDays ?? 1));
    const logDates = new Set(goalLogs.filter(l => l.goalId === goal.id).map(l => l.date));
    const anchor = new Date(anchorDate);
    anchor.setHours(0, 0, 0, 0);
    let weekStart = shiftDate(anchor, -anchor.getDay());

    const countWeek = (ws: Date): number => {
      let cnt = 0;
      for (let d = 0; d < 7; d++) {
        if (logDates.has(toDateKey(shiftDate(ws, d)))) cnt++;
      }
      return cnt;
    };

    // If current week isn't yet met, start checking from previous week so active streak stays intact
    if (countWeek(weekStart) < target) {
      weekStart = shiftDate(weekStart, -7);
    }

    let streakWeeks = 0;
    for (let w = 0; w < 104; w++) {
      if (countWeek(weekStart) >= target) {
        streakWeeks++;
        weekStart = shiftDate(weekStart, -7);
      } else {
        break;
      }
    }
    return streakWeeks;
  }

  if (!goal.days?.length) return 0;
  const logDates = new Set(goalLogs.filter(l => l.goalId === goal.id).map(l => l.date));
  const cursor = new Date(anchorDate);
  cursor.setHours(0, 0, 0, 0);

  // If today is scheduled and not yet logged, start streak check from yesterday
  if (goal.days.includes(cursor.getDay()) && !logDates.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  let streak = 0;
  for (let i = 0; i < 365; i++) {
    if (goal.days.includes(cursor.getDay())) {
      if (logDates.has(toDateKey(cursor))) {
        streak++;
      } else {
        break;
      }
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function getGoalWindowStats(
  goal: CalGoal,
  goalLogs: GoalLog[],
  daysBack: number,
  anchorDate = new Date()
): { scheduled: number; completed: number; rate: number | null } {
  if (!isHabitGoal(goal)) return { scheduled: 0, completed: 0, rate: null };

  if (isFlexibleWeeklyGoal(goal)) {
    const target = Math.max(1, Math.min(7, goal.weeklyTargetDays ?? 1));
    if (daysBack === 7) {
      const fp = getFlexibleWeeklyProgress(goal, goalLogs, anchorDate);
      return {
        scheduled: fp.target,
        completed: fp.completed,
        rate: Math.min(100, Math.round((fp.completed / fp.target) * 100)),
      };
    }
    const logDates = new Set(goalLogs.filter(l => l.goalId === goal.id).map(l => l.date));
    let completed = 0;
    for (let i = daysBack - 1; i >= 0; i--) {
      const d = shiftDate(anchorDate, -i);
      if (logDates.has(toDateKey(d))) completed++;
    }
    const scheduled = Math.max(target, Math.round((daysBack / 7) * target));
    return {
      scheduled,
      completed,
      rate: Math.min(100, Math.round((completed / scheduled) * 100)),
    };
  }

  const logDates = new Set(goalLogs.filter(l => l.goalId === goal.id).map(l => l.date));
  let scheduled = 0;
  let completed = 0;
  for (let i = daysBack - 1; i >= 0; i--) {
    const d = shiftDate(anchorDate, -i);
    if (!goalAppliesOnDate(goal, d.getDay())) continue;
    scheduled++;
    if (logDates.has(toDateKey(d))) completed++;
  }
  return {
    scheduled,
    completed,
    rate: scheduled > 0 ? Math.round((completed / scheduled) * 100) : null,
  };
}

export function computeGoalsAnalytics(
  calGoals: CalGoal[],
  goalLogs: GoalLog[],
  groups: Group[],
  calEvents: CalEvent[],
  anchorDate = new Date()
): GoalsAnalyticsResult {
  const habits = calGoals.filter(isHabitGoal);
  const logByKey = new Set(goalLogs.map(l => `${l.goalId}:${l.date}`));

  // 1. 30-day daily consistency trend + weekday accumulators
  const dailyTrend30d: GoalDailyTrendPoint[] = [];
  const weekdayAcc = DAY_NAMES_SHORT.map((label, dayIndex) => ({
    dayIndex,
    label,
    scheduled: 0,
    completed: 0,
  }));

  let totalScheduled30d = 0;
  let totalCompleted30d = 0;

  for (let i = 29; i >= 0; i--) {
    const d = shiftDate(anchorDate, -i);
    const dateStr = toDateKey(d);
    const dow = d.getDay();
    let scheduled = 0;
    let completed = 0;

    for (const g of habits) {
      if (!goalAppliesOnDate(g, dow)) continue;
      scheduled++;
      if (logByKey.has(`${g.id}:${dateStr}`)) completed++;
    }

    totalScheduled30d += scheduled;
    totalCompleted30d += completed;
    weekdayAcc[dow].scheduled += scheduled;
    weekdayAcc[dow].completed += completed;

    dailyTrend30d.push({
      dateStr,
      label: `${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getDate()}`,
      scheduled,
      completed,
      rate: scheduled > 0 ? Math.round((completed / scheduled) * 100) : null,
    });
  }

  const weekdayRates: GoalWeekdayRate[] = weekdayAcc.map(w => ({
    ...w,
    rate: w.scheduled > 0 ? Math.round((w.completed / w.scheduled) * 100) : null,
  }));

  const activeWeekdays = weekdayRates.filter(w => w.rate !== null);
  const bestDay =
    activeWeekdays.length > 0
      ? [...activeWeekdays].sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0))[0]
      : null;
  const weakestDay =
    activeWeekdays.length > 1
      ? [...activeWeekdays].sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0))[0]
      : null;

  // 2. Group breakdown over last 30 days
  const groupIds = Array.from(new Set(habits.map(g => g.groupId || "")));
  const groupBreakdown: GoalGroupRate[] = groupIds
    .map(groupId => {
      const grp = groups.find(g => g.id === groupId);
      const grpHabits = habits.filter(g => (g.groupId || "") === groupId);
      let scheduled30d = 0;
      let completed30d = 0;
      for (const g of grpHabits) {
        const st = getGoalWindowStats(g, goalLogs, 30, anchorDate);
        scheduled30d += st.scheduled;
        completed30d += st.completed;
      }
      return {
        groupId,
        label: grp?.name ?? "General",
        color: grp?.color ?? "#76ABAE",
        habitCount: grpHabits.length,
        scheduled30d,
        completed30d,
        rate: scheduled30d > 0 ? Math.round((completed30d / scheduled30d) * 100) : null,
      };
    })
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1));

  // 3. Busy vs Light Calendar Workload correlation (last 45 days)
  let lightDays = 0;
  let lightSch = 0;
  let lightDone = 0;
  let moderateDays = 0;
  let modSch = 0;
  let modDone = 0;
  let busyDays = 0;
  let busySch = 0;
  let busyDone = 0;

  for (let i = 44; i >= 0; i--) {
    const d = shiftDate(anchorDate, -i);
    const dateStr = toDateKey(d);
    const dow = d.getDay();
    let dayScheduled = 0;
    let dayDone = 0;
    for (const g of habits) {
      if (!goalAppliesOnDate(g, dow)) continue;
      dayScheduled++;
      if (logByKey.has(`${g.id}:${dateStr}`)) dayDone++;
    }
    if (dayScheduled === 0) continue;

    // Require at least one habit or calendar activity on past days so empty baseline doesn't skew
    const win = findDailyWindows(calEvents, dateStr);
    if (win.loadRating === "Light") {
      lightDays++;
      lightSch += dayScheduled;
      lightDone += dayDone;
    } else if (win.loadRating === "Moderate") {
      moderateDays++;
      modSch += dayScheduled;
      modDone += dayDone;
    } else {
      busyDays++;
      busySch += dayScheduled;
      busyDone += dayDone;
    }
  }

  return {
    dailyTrend30d,
    avg30dRate: totalScheduled30d > 0 ? Math.round((totalCompleted30d / totalScheduled30d) * 100) : null,
    totalCheckins30d: totalCompleted30d,
    weekdayRates,
    bestDay,
    weakestDay,
    groupBreakdown,
    workloadCorrelation: {
      lightDays,
      lightRate: lightSch > 0 ? Math.round((lightDone / lightSch) * 100) : null,
      moderateDays,
      moderateRate: modSch > 0 ? Math.round((modDone / modSch) * 100) : null,
      busyDays,
      busyRate: busySch > 0 ? Math.round((busyDone / busySch) * 100) : null,
      hasEnoughData: lightDays >= 5 && busyDays >= 5,
    },
  };
}
