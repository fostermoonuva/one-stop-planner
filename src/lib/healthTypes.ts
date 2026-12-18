// ─── Phase 1: Health & Energy Loop Types ──────────────────────────────────────

export interface SleepLog {
  id: string;
  date: string; // YYYY-MM-DD (date woken up / morning of)
  hours: number;
  quality: 1 | 2 | 3 | 4 | 5;
  bedtime?: string;
  wakeTime?: string;
  notes?: string;
}

export interface WeightLog {
  id: string;
  date: string; // YYYY-MM-DD
  weight: number;
  unit: "lbs" | "kg";
  notes?: string;
}

export interface HydrationLog {
  date: string; // YYYY-MM-DD
  cups: number;
  goalCups: number;
}

export const DEFAULT_HYDRATION_GOAL_CUPS = 8;

export const SLEEP_QUALITY_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Poor",
  2: "Fair",
  3: "Okay",
  4: "Good",
  5: "Great",
};

/** Computes a 7-day rolling moving average for sorted daily weigh-ins. */
export function computeWeightMovingAverage(
  logs: WeightLog[],
  unit: "lbs" | "kg" = "lbs"
): {
  points: { date: string; weight: number; ma7: number }[];
  weeklyRate: number | null;
} {
  if (logs.length === 0) return { points: [], weeklyRate: null };

  // Convert to unified unit & keep latest entry per date
  const byDate = new Map<string, number>();
  for (const l of logs) {
    const converted =
      l.unit === unit
        ? l.weight
        : unit === "lbs"
        ? l.weight * 2.20462
        : l.weight / 2.20462;
    if (Number.isFinite(converted) && converted > 0) {
      byDate.set(l.date, Number(converted.toFixed(1)));
    }
  }

  const sorted = Array.from(byDate.entries()).sort(([a], [b]) => a.localeCompare(b));
  const points = sorted.map(([date, weight], idx) => {
    const dMs = new Date(date + "T00:00:00").getTime();
    let sum = 0;
    let count = 0;
    for (let j = idx; j >= 0; j--) {
      const prevMs = new Date(sorted[j][0] + "T00:00:00").getTime();
      if ((dMs - prevMs) / 86400000 <= 6) {
        sum += sorted[j][1];
        count++;
      } else {
        break;
      }
    }
    return {
      date,
      weight,
      ma7: Number((sum / Math.max(1, count)).toFixed(1)),
    };
  });

  let weeklyRate: number | null = null;
  if (points.length >= 2) {
    const first = points[0];
    const last = points[points.length - 1];
    const spanDays =
      (new Date(last.date + "T00:00:00").getTime() -
        new Date(first.date + "T00:00:00").getTime()) /
      86400000;
    if (spanDays >= 2) {
      weeklyRate = Number((((last.ma7 - first.ma7) / spanDays) * 7).toFixed(1));
    }
  }

  return { points, weeklyRate };
}
