import type { CalEvent, CalTask, CalWorkout } from "../app/App";
import {
  type WorkoutType,
  type LiftEquipment,
  type LiftLaterality,
  getLiftVariationKey,
  formatLateralityLabel,
} from "./exerciseLibrary";
import { resolveWorkoutCalories } from "./calorieEstimator";
import { eventOccursOnDate } from "./recurrence";

// ─── Types ────────────────────────────────────────────────────────────────────

export type LiftTrendStatus = "Increasing" | "Stagnant" | "Decreasing" | "Building Baseline";

export interface TrackedLiftOption {
  key: string;
  name: string;
  equipment: LiftEquipment;
  laterality: LiftLaterality;
  label: string;
  sessionCount: number;
}

export interface LiftSessionPoint {
  dateStr: string;
  dateLabel: string;
  maxWeight: number;
  estimated1RM: number;
  totalVolume: number;
  bestReps: number;
}

export interface LiftProgressionResult {
  option: TrackedLiftOption;
  points: LiftSessionPoint[];
  trend: LiftTrendStatus;
  latestMaxWeight: number;
  latest1RM: number;
  latestVolume: number;
}

export interface CardioTrendPoint {
  dateStr: string;
  dateLabel: string;
  activity: string;
  durationMin: number;
  distanceMiles: number;
  floors: number;
  avgPaceMinPerMile: number | null;
  floorsPerMin: number | null;
}

export interface ModalitySlice {
  type: WorkoutType;
  label: string;
  color: string;
  count: number;
  pct: number;
}

export interface ConsistencyMetrics {
  workoutsLast7Days: number;
  activeMinutesLast7Days: number;
  activeMinutesLast30Days: number;
  caloriesLast7Days: number;
  caloriesLast30Days: number;
  avgCaloriesPerSession: number;
  weeklyStreak: number;
  topDaysOfWeek: { day: string; count: number }[];
  busyDaysCount: number;
  busyDaysCompleted: number;
  busyCompletionRate: number;
  lightModDaysCount: number;
  lightModDaysCompleted: number;
  lightModCompletionRate: number;
}

export interface StretchProgressSummary {
  key: string;
  name: string;
  targetArea?: string;
  sessions: number;
  avgFeel: number;
  latestFeel: number;
  delta: number;
  status: "Improving" | "Steady" | "Tight";
  points: { dateLabel: string; feelScore: number }[];
}

// ─── Internal Helpers ─────────────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

function shiftDays(d: Date, delta: number): Date {
  const r = new Date(d);
  r.setDate(d.getDate() + delta);
  r.setHours(0, 0, 0, 0);
  return r;
}

function formatShortDate(dateStr: string): string {
  const d = parseDate(dateStr);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function timeMin(t: string): number {
  if (!t || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function workoutDurationMin(w: CalWorkout): number {
  const diff = timeMin(w.endTime) - timeMin(w.startTime);
  return diff > 0 ? diff : 30;
}

function eventApplies(e: CalEvent, dateStr: string, _dow: number): boolean {
  return eventOccursOnDate(e, dateStr);
}

function taskApplies(t: CalTask, dateStr: string, dow: number): boolean {
  if (t.repeatDays && t.repeatDays.length > 0) {
    return dateStr >= t.dueDate && t.repeatDays.includes(dow);
  }
  return t.dueDate === dateStr;
}

function calendarWorkloadForDay(calEvents: CalEvent[], calTasks: CalTask[], dateStr: string): "Light" | "Moderate" | "Busy" {
  const d = parseDate(dateStr);
  const dow = d.getDay();
  const events = calEvents.filter(e => eventApplies(e, dateStr, dow));
  const tasks = calTasks.filter(t => taskApplies(t, dateStr, dow));

  let totalMinutes = 0;
  for (const e of events) {
    if (e.allDay || !e.startTime) continue;
    const s = timeMin(e.startTime);
    const end = timeMin(e.endTime);
    if (end > s) totalMinutes += end - s;
    else if (end === s && e.startTime) totalMinutes += 60;
  }
  for (const t of tasks) {
    if (t.dueTime) totalMinutes += 30;
  }
  const totalHours = totalMinutes / 60;
  if (totalHours <= 2) return "Light";
  if (totalHours <= 6) return "Moderate";
  return "Busy";
}

function startOfWeekKey(dateStr: string): string {
  const d = parseDate(dateStr);
  const sunday = shiftDays(d, -d.getDay());
  return toDateKey(sunday);
}

// ─── 1. Lift Progression & Stagnation Detector ───────────────────────────────

export function getTrackedLiftOptions(calWorkouts: CalWorkout[]): TrackedLiftOption[] {
  const map = new Map<string, TrackedLiftOption>();
  for (const w of calWorkouts) {
    if ((w.workoutType ?? "lift") !== "lift") continue;
    for (const ex of w.exercises) {
      const equipment = ex.equipment ?? "Barbell";
      const laterality = ex.laterality ?? "both";
      const key = getLiftVariationKey({ ...ex, equipment, laterality });
      const existing = map.get(key);
      if (existing) {
        existing.sessionCount += 1;
      } else {
        map.set(key, {
          key,
          name: ex.name,
          equipment,
          laterality,
          label: `${ex.name} (${equipment}, ${formatLateralityLabel(laterality)})`,
          sessionCount: 1,
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.sessionCount - a.sessionCount || a.name.localeCompare(b.name));
}

export function getLiftProgression(
  calWorkouts: CalWorkout[],
  variationKey: string
): LiftProgressionResult | null {
  const options = getTrackedLiftOptions(calWorkouts);
  const option = options.find(o => o.key === variationKey);
  if (!option) return null;

  const sorted = [...calWorkouts]
    .filter(w => (w.workoutType ?? "lift") === "lift")
    .sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)));

  const points: LiftSessionPoint[] = [];
  for (const w of sorted) {
    const matches = w.exercises.filter(ex => getLiftVariationKey(ex) === variationKey);
    if (matches.length === 0) continue;

    let maxWeight = 0;
    let bestReps = 0;
    let estimated1RM = 0;
    let totalVolume = 0;

    for (const ex of matches) {
      for (const s of ex.sets) {
        if (!s.done && s.wt === 0 && s.reps === 0) continue;
        const wt = s.wt || 0;
        const reps = s.reps || 0;
        totalVolume += wt * reps;
        const e1rm = reps > 0 ? Math.round(wt * (1 + reps / 30)) : wt;
        if (e1rm > estimated1RM) estimated1RM = e1rm;
        if (wt > maxWeight || (wt === maxWeight && reps > bestReps)) {
          maxWeight = wt;
          bestReps = reps;
        }
      }
    }

    if (maxWeight > 0 || totalVolume > 0) {
      points.push({
        dateStr: w.date,
        dateLabel: formatShortDate(w.date),
        maxWeight,
        estimated1RM,
        totalVolume,
        bestReps,
      });
    }
  }

  if (points.length === 0) return null;

  let trend: LiftTrendStatus = "Building Baseline";
  if (points.length >= 3) {
    const last3 = points.slice(-3);
    const sameWeight = last3.every(p => p.maxWeight === last3[0].maxWeight);
    const sameOrLowerReps =
      last3[1].bestReps <= last3[0].bestReps && last3[2].bestReps <= last3[1].bestReps;
    if (sameWeight && sameOrLowerReps) {
      trend = "Stagnant";
    } else {
      const prev = last3[1].estimated1RM;
      const latest = last3[2].estimated1RM;
      const first = last3[0].estimated1RM;
      if (latest > first || latest > prev) trend = "Increasing";
      else if (latest < first && latest < prev) trend = "Decreasing";
      else trend = "Stagnant";
    }
  } else if (points.length === 2) {
    const [a, b] = points;
    if (b.estimated1RM > a.estimated1RM || b.maxWeight > a.maxWeight) trend = "Increasing";
    else if (b.estimated1RM < a.estimated1RM && b.maxWeight <= a.maxWeight) trend = "Decreasing";
    else trend = "Stagnant";
  }

  const latest = points[points.length - 1];
  return {
    option,
    points,
    trend,
    latestMaxWeight: latest.maxWeight,
    latest1RM: latest.estimated1RM,
    latestVolume: latest.totalVolume,
  };
}

// ─── 2. Cardio Performance Trends ─────────────────────────────────────────────

export function getCardioActivitiesInHistory(calWorkouts: CalWorkout[]): string[] {
  const set = new Set<string>();
  for (const w of calWorkouts) {
    if (w.workoutType === "cardio" && w.cardio?.activity) {
      set.add(w.cardio.activity);
    }
  }
  return Array.from(set).sort();
}

export function getCardioTrends(
  calWorkouts: CalWorkout[],
  activityFilter: string,
  range: "30d" | "90d" | "all",
  refDate = new Date()
): CardioTrendPoint[] {
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  const cutoffStr =
    range === "30d"
      ? toDateKey(shiftDays(today, -29))
      : range === "90d"
      ? toDateKey(shiftDays(today, -89))
      : "0000-00-00";

  return [...calWorkouts]
    .filter(w => w.workoutType === "cardio" && w.cardio)
    .filter(w => w.date >= cutoffStr)
    .filter(w => activityFilter === "All" || w.cardio?.activity === activityFilter)
    .sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)))
    .map(w => {
      const c = w.cardio!;
      const dur = workoutDurationMin(w);
      const dist = c.distanceMiles ?? 0;
      const floors = c.floors ?? 0;
      const pace =
        c.avgPaceMinPerMile ?? (dist > 0 && dur > 0 ? Number((dur / dist).toFixed(2)) : null);
      const flPerMin =
        c.floorsPerMin ?? (floors > 0 && dur > 0 ? Number((floors / dur).toFixed(1)) : null);
      return {
        dateStr: w.date,
        dateLabel: formatShortDate(w.date),
        activity: c.activity,
        durationMin: dur,
        distanceMiles: dist,
        floors,
        avgPaceMinPerMile: pace,
        floorsPerMin: flPerMin,
      };
    });
}

// ─── 3. Modality Breakdown ────────────────────────────────────────────────────

export function getModalityBreakdown(
  calWorkouts: CalWorkout[],
  days: 7 | 30,
  refDate = new Date()
): { slices: ModalitySlice[]; total: number } {
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  const cutoff = toDateKey(shiftDays(today, -(days - 1)));
  const todayStr = toDateKey(today);

  const counts: Record<WorkoutType, number> = { lift: 0, cardio: 0, stretch: 0, sport: 0 };
  for (const w of calWorkouts) {
    if (w.date >= cutoff && w.date <= todayStr) {
      const t: WorkoutType = w.workoutType ?? "lift";
      counts[t] = (counts[t] || 0) + 1;
    }
  }

  const total = counts.lift + counts.cardio + counts.stretch + counts.sport;
  const meta: { type: WorkoutType; label: string; color: string }[] = [
    { type: "lift",    label: "Lift",    color: "#FF5722" },
    { type: "cardio",  label: "Cardio",  color: "#76ABAE" },
    { type: "stretch", label: "Stretch", color: "#7B6D8D" },
    { type: "sport",   label: "Sport",   color: "#D99B43" },
  ];

  const slices: ModalitySlice[] = meta.map(m => ({
    type: m.type,
    label: m.label,
    color: m.color,
    count: counts[m.type],
    pct: total > 0 ? Math.round((counts[m.type] / total) * 100) : 0,
  }));

  return { slices, total };
}

// ─── 4. Routine & Busy-Day Consistency ────────────────────────────────────────

export function getWorkoutConsistency(
  calWorkouts: CalWorkout[],
  calEvents: CalEvent[],
  calTasks: CalTask[],
  refDate = new Date(),
  bodyWeightLbs?: number
): ConsistencyMetrics {
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  const todayStr = toDateKey(today);
  const start7 = toDateKey(shiftDays(today, -6));
  const start30 = toDateKey(shiftDays(today, -29));
  const lookback60 = toDateKey(shiftDays(today, -59));

  const last7 = calWorkouts.filter(w => w.date >= start7 && w.date <= todayStr);
  const last30 = calWorkouts.filter(w => w.date >= start30 && w.date <= todayStr);

  const activeMinutesLast7Days = last7.reduce((sum, w) => sum + workoutDurationMin(w), 0);
  const activeMinutesLast30Days = last30.reduce((sum, w) => sum + workoutDurationMin(w), 0);

  const caloriesLast7Days = last7.reduce(
    (sum, w) => sum + resolveWorkoutCalories(w, bodyWeightLbs).calories,
    0
  );
  const caloriesLast30Days = last30.reduce(
    (sum, w) => sum + resolveWorkoutCalories(w, bodyWeightLbs).calories,
    0
  );
  const avgCaloriesPerSession =
    last30.length > 0 ? Math.round(caloriesLast30Days / last30.length) : 0;

  // Weekly streak (consecutive weeks up to current/last week with >= 1 workout)
  const weekSet = new Set(calWorkouts.map(w => startOfWeekKey(w.date)));
  const currentWeek = startOfWeekKey(todayStr);
  const lastWeek = startOfWeekKey(toDateKey(shiftDays(today, -7)));
  let weeklyStreak = 0;
  let cursorWeekDate = weekSet.has(currentWeek)
    ? parseDate(currentWeek)
    : weekSet.has(lastWeek)
    ? parseDate(lastWeek)
    : null;
  if (cursorWeekDate) {
    for (let i = 0; i < 104; i++) {
      const k = toDateKey(cursorWeekDate);
      if (weekSet.has(k)) {
        weeklyStreak += 1;
        cursorWeekDate = shiftDays(cursorWeekDate, -7);
      } else {
        break;
      }
    }
  }

  // Most consistent days of week
  const dowCounts = Array(7).fill(0);
  for (const w of calWorkouts) {
    const d = parseDate(w.date);
    dowCounts[d.getDay()] += 1;
  }
  const topDaysOfWeek = dowCounts
    .map((count, idx) => ({ day: WEEKDAYS[idx], count }))
    .filter(x => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  // Busy-day vs Light/Moderate workout completion rate across active dates
  const workoutDates = new Set(calWorkouts.map(w => w.date));
  const trackedStartCandidates = [
    ...calWorkouts.map(w => w.date),
    ...calEvents.map(e => e.startDate),
    ...calTasks.map(t => t.dueDate),
  ].filter(d => d && d >= lookback60 && d <= todayStr);

  let busyDaysCount = 0;
  let busyDaysCompleted = 0;
  let lightModDaysCount = 0;
  let lightModDaysCompleted = 0;

  if (trackedStartCandidates.length > 0) {
    const earliest = trackedStartCandidates.sort()[0];
    let cur = parseDate(earliest);
    while (toDateKey(cur) <= todayStr) {
      const k = toDateKey(cur);
      const load = calendarWorkloadForDay(calEvents, calTasks, k);
      const didWorkout = workoutDates.has(k);
      if (load === "Busy") {
        busyDaysCount += 1;
        if (didWorkout) busyDaysCompleted += 1;
      } else {
        lightModDaysCount += 1;
        if (didWorkout) lightModDaysCompleted += 1;
      }
      cur = shiftDays(cur, 1);
    }
  }

  return {
    workoutsLast7Days: last7.length,
    activeMinutesLast7Days,
    activeMinutesLast30Days,
    caloriesLast7Days,
    caloriesLast30Days,
    avgCaloriesPerSession,
    weeklyStreak,
    topDaysOfWeek,
    busyDaysCount,
    busyDaysCompleted,
    busyCompletionRate: busyDaysCount > 0 ? Math.round((busyDaysCompleted / busyDaysCount) * 100) : 0,
    lightModDaysCount,
    lightModDaysCompleted,
    lightModCompletionRate:
      lightModDaysCount > 0 ? Math.round((lightModDaysCompleted / lightModDaysCount) * 100) : 0,
  };
}

// ─── 5. Mobility / Stretch Progress ───────────────────────────────────────────

export function getStretchProgress(calWorkouts: CalWorkout[]): StretchProgressSummary[] {
  const sorted = [...calWorkouts]
    .filter(w => w.workoutType === "stretch" && w.stretches && w.stretches.length > 0)
    .sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.startTime.localeCompare(b.startTime)));

  const grouped = new Map<
    string,
    {
      name: string;
      targetArea?: string;
      scores: number[];
      points: { dateLabel: string; feelScore: number }[];
    }
  >();

  for (const w of sorted) {
    for (const st of w.stretches ?? []) {
      const key = st.stretchId || st.name.trim().toLowerCase();
      const entry = grouped.get(key) ?? {
        name: st.name,
        targetArea: st.targetArea,
        scores: [],
        points: [],
      };
      entry.scores.push(st.feelScore);
      entry.points.push({ dateLabel: formatShortDate(w.date), feelScore: st.feelScore });
      grouped.set(key, entry);
    }
  }

  return Array.from(grouped.entries())
    .map(([key, g]) => {
      const avgFeel = Number((g.scores.reduce((a, b) => a + b, 0) / g.scores.length).toFixed(1));
      const firstFeel = g.scores[0];
      const latestFeel = g.scores[g.scores.length - 1];
      const delta = Number((latestFeel - firstFeel).toFixed(1));
      let status: "Improving" | "Steady" | "Tight" = "Steady";
      if (delta >= 0.5 || (g.scores.length >= 2 && latestFeel > firstFeel)) {
        status = "Improving";
      } else if (latestFeel <= 2 || avgFeel <= 2.4) {
        status = "Tight";
      }
      return {
        key,
        name: g.name,
        targetArea: g.targetArea,
        sessions: g.scores.length,
        avgFeel,
        latestFeel,
        delta,
        status,
        points: g.points,
      };
    })
    .sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}
