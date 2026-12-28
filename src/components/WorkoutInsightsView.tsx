import { useState, useMemo } from "react";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Activity,
  Dumbbell,
  Flame,
  Calendar,
  Sparkles,
} from "lucide-react";
import type { CalEvent, CalTask, CalWorkout } from "../app/App";
import {
  getTrackedLiftOptions,
  getLiftProgression,
  getCardioActivitiesInHistory,
  getCardioTrends,
  getModalityBreakdown,
  getWorkoutConsistency,
  getStretchProgress,
} from "../lib/workoutInsights";

// ─── Minimal Responsive SVG Line Chart ────────────────────────────────────────

function MiniLineChart({
  points,
  color,
  unit,
  invertY = false,
}: {
  points: { label: string; value: number }[];
  color: string;
  unit?: string;
  invertY?: boolean;
}) {
  if (points.length === 0) return null;

  const width = 460;
  const height = 140;
  const padX = 20;
  const padY = 18;

  const vals = points.map(p => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = rawMax - rawMin || 1;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const norm = (p.value - rawMin) / span;
    const yRatio = invertY ? norm : 1 - norm;
    const y = padY + yRatio * (height - padY * 2);
    return { x, y, ...p };
  });

  const polylinePts = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="space-y-1.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--divider)"
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="var(--divider)"
          strokeDasharray="3 3"
        />
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePts}
          />
        )}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r={4.2} fill={color} />
            <text
              x={c.x}
              y={c.y - 9}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill={color}
            >
              {c.value}
              {unit ? ` ${unit}` : ""}
            </text>
          </g>
        ))}
      </svg>
      <div className="flex items-center justify-between text-[10px] font-medium text-[#5B6570] dark:text-[#9AA5B1] tabular-nums px-1">
        <span>{points[0].label}</span>
        {points.length > 2 && <span>{points[Math.floor(points.length / 2)].label}</span>}
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}

// ─── Workout Insights View ────────────────────────────────────────────────────

export function WorkoutInsightsView({
  calWorkouts,
  calEvents,
  calTasks,
  bodyWeightLbs,
}: {
  calWorkouts: CalWorkout[];
  calEvents: CalEvent[];
  calTasks: CalTask[];
  bodyWeightLbs?: number;
}) {
  // 1. Lift Progression state
  const liftOptions = useMemo(() => getTrackedLiftOptions(calWorkouts), [calWorkouts]);
  const [selectedLiftKey, setSelectedLiftKey] = useState<string>("");
  const [liftMetric, setLiftMetric] = useState<"maxWeight" | "estimated1RM" | "totalVolume">("maxWeight");

  const activeLiftKey =
    liftOptions.some(o => o.key === selectedLiftKey)
      ? selectedLiftKey
      : liftOptions[0]?.key ?? "";
  const liftProgression = useMemo(
    () => (activeLiftKey ? getLiftProgression(calWorkouts, activeLiftKey) : null),
    [calWorkouts, activeLiftKey]
  );

  // 2. Cardio Trends state
  const cardioActivities = useMemo(() => getCardioActivitiesInHistory(calWorkouts), [calWorkouts]);
  const [cardioActivity, setCardioActivity] = useState<string>("All");
  const [cardioRange, setCardioRange] = useState<"30d" | "90d" | "all">("30d");
  const [cardioMetric, setCardioMetric] = useState<"pace" | "distance" | "duration">("distance");
  const cardioPoints = useMemo(
    () => getCardioTrends(calWorkouts, cardioActivity, cardioRange),
    [calWorkouts, cardioActivity, cardioRange]
  );

  // 3. Modality Breakdown state
  const [modalityWindow, setModalityWindow] = useState<7 | 30>(30);
  const modalityData = useMemo(
    () => getModalityBreakdown(calWorkouts, modalityWindow),
    [calWorkouts, modalityWindow]
  );

  // 4. Consistency & Busy-Day Comparison
  const consistency = useMemo(
    () => getWorkoutConsistency(calWorkouts, calEvents, calTasks, new Date(), bodyWeightLbs),
    [calWorkouts, calEvents, calTasks, bodyWeightLbs]
  );

  // 5. Stretch / Mobility Progress
  const stretchProgress = useMemo(() => getStretchProgress(calWorkouts), [calWorkouts]);

  if (calWorkouts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-3">
        <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
          <TrendingUp size={24} className="text-[#76ABAE]" />
        </div>
        <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
          No workout insights yet
        </p>
        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] max-w-sm">
          Log lifts, cardio runs, mobility sessions, or sports to unlock progression charts, stagnation alerts, and busy-day consistency analytics.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-10 space-y-8" style={{ scrollbarWidth: "none" }}>
      {/* ── 1. Routine & Busy-Day Consistency Strip ── */}
      <section className="pt-4 space-y-4">
        <div className="flex items-center gap-2">
          <Flame size={15} className="text-[var(--accent-tint-fg)]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Routine & Busy-Day Consistency
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-y border-[var(--divider)]">
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">7d Workouts</p>
            <p className="text-xl font-bold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">
              {consistency.workoutsLast7Days}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">7d Active Time</p>
            <p className="text-xl font-bold tabular-nums text-[#76ABAE] mt-0.5">
              {consistency.activeMinutesLast7Days}m
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Est. Calories Burned</p>
            <p className="text-xl font-bold tabular-nums text-[#5B8DEF] mt-0.5">
              ~{consistency.caloriesLast7Days.toLocaleString()}
            </p>
            <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
              30d: ~{consistency.caloriesLast30Days.toLocaleString()} kcal · {consistency.avgCaloriesPerSession}/session
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Weekly Streak</p>
            <p className="text-xl font-bold tabular-nums text-[#7B6D8D] mt-0.5">
              {consistency.weeklyStreak}w
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Top Days</p>
            <p className="text-xs font-bold text-[#303841] dark:text-[#EFE8DD] mt-1.5">
              {consistency.topDaysOfWeek.length > 0
                ? consistency.topDaysOfWeek.map(d => `${d.day} (${d.count})`).join(" · ")
                : "—"}
            </p>
          </div>
        </div>

        {/* Busy vs Light/Moderate Completion Rate */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] flex items-center gap-1.5">
                <Calendar size={13} className="text-[var(--accent-tint-fg)]" /> Busy Calendar Days ({consistency.busyDaysCompleted}/{consistency.busyDaysCount})
              </span>
              <span className="font-bold tabular-nums text-[var(--accent-tint-fg)]">
                {consistency.busyCompletionRate}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)]"
                style={{ width: `${consistency.busyCompletionRate}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] flex items-center gap-1.5">
                <Calendar size={13} className="text-[#76ABAE]" /> Light / Moderate Days ({consistency.lightModDaysCompleted}/{consistency.lightModDaysCount})
              </span>
              <span className="font-bold tabular-nums text-[#76ABAE]">
                {consistency.lightModCompletionRate}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#76ABAE]"
                style={{ width: `${consistency.lightModCompletionRate}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. Modality Breakdown ── */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity size={15} className="text-[#76ABAE]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Workout Types
            </p>
          </div>
          <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            {([7, 30] as const).map(d => (
              <button
                key={d}
                type="button"
                onClick={() => setModalityWindow(d)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  modalityWindow === d
                    ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                    : "text-[#5B6570] dark:text-[#9AA5B1]"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        {/* Stacked Distribution Bar */}
        <div className="h-3 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
          {modalityData.slices
            .filter(s => s.count > 0)
            .map(s => (
              <div
                key={s.type}
                style={{ width: `${s.pct}%`, backgroundColor: s.color }}
                title={`${s.label}: ${s.count} (${s.pct}%)`}
              />
            ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {modalityData.slices.map(s => (
            <div key={s.type} className="flex items-center justify-between py-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                <span className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">{s.label}</span>
              </div>
              <span className="text-xs font-bold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                {s.count} ({s.pct}%)
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* ── 3. Lift Exercise Progression & Stagnation Detector ── */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Dumbbell size={15} className="text-[var(--accent-tint-fg)]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Lift Progression & Stagnation
            </p>
          </div>

          {liftProgression && (
            <span
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold"
              style={{
                backgroundColor:
                  liftProgression.trend === "Increasing"
                    ? "rgba(118, 171, 174, 0.18)"
                    : liftProgression.trend === "Stagnant"
                    ? "rgba(217, 155, 67, 0.2)"
                    : liftProgression.trend === "Decreasing"
                    ? "rgba(59, 111, 216, 0.16)"
                    : "rgba(91, 101, 112, 0.16)",
                color:
                  liftProgression.trend === "Increasing"
                    ? "#76ABAE"
                    : liftProgression.trend === "Stagnant"
                    ? "#D99B43"
                    : liftProgression.trend === "Decreasing"
                    ? "#3B6FD8"
                    : "#9AA5B1",
              }}
            >
              {liftProgression.trend === "Increasing" ? (
                <TrendingUp size={12} />
              ) : liftProgression.trend === "Decreasing" ? (
                <TrendingDown size={12} />
              ) : (
                <Minus size={12} />
              )}
              {liftProgression.trend}
            </span>
          )}
        </div>

        {liftOptions.length === 0 ? (
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
            Log Lift sessions to track Max Weight, Estimated 1RM, and Session Volume progression.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                aria-label="Select tracked lift"
                value={activeLiftKey}
                onChange={e => setSelectedLiftKey(e.target.value)}
                className="flex-1 min-w-[220px] px-3.5 py-2 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none"
              >
                {liftOptions.map(opt => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label} ({opt.sessionCount})
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                {(
                  [
                    { id: "maxWeight", label: "Max Wt" },
                    { id: "estimated1RM", label: "Est. 1RM" },
                    { id: "totalVolume", label: "Volume" },
                  ] as const
                ).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLiftMetric(m.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                      liftMetric === m.id
                        ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        : "text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {liftProgression && (
              <MiniLineChart
                points={liftProgression.points.map(p => ({
                  label: p.dateLabel,
                  value: p[liftMetric],
                }))}
                color="#3B6FD8"
                unit="lb"
              />
            )}
          </div>
        )}
      </section>

      {/* ── 4. Cardio Performance Trends ── */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity size={15} className="text-[#76ABAE]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Cardio Performance Trends
            </p>
          </div>
          <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            {(["30d", "90d", "all"] as const).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setCardioRange(r)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors ${
                  cardioRange === r
                    ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                    : "text-[#5B6570] dark:text-[#9AA5B1]"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        {cardioActivities.length === 0 ? (
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
            Log Cardio sessions (Run, Treadmill, Stairmaster, Bike, etc.) to visualize pace, distance/floors, and duration.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                aria-label="Filter cardio activity"
                value={cardioActivity}
                onChange={e => setCardioActivity(e.target.value)}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none"
              >
                <option value="All">All Cardio</option>
                {cardioActivities.map(act => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>

              <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                {(
                  [
                    { id: "distance", label: cardioActivity === "Stairmaster" ? "Floors" : "Distance" },
                    { id: "pace", label: cardioActivity === "Stairmaster" ? "Fl/min" : "Avg Pace" },
                    { id: "duration", label: "Duration" },
                  ] as const
                ).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCardioMetric(m.id)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                      cardioMetric === m.id
                        ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        : "text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {cardioPoints.length > 0 ? (
              <MiniLineChart
                points={cardioPoints.map(pt => ({
                  label: pt.dateLabel,
                  value:
                    cardioMetric === "duration"
                      ? pt.durationMin
                      : cardioMetric === "pace"
                      ? cardioActivity === "Stairmaster"
                        ? pt.floorsPerMin ?? 0
                        : pt.avgPaceMinPerMile ?? 0
                      : cardioActivity === "Stairmaster" || (pt.floors > 0 && pt.distanceMiles === 0)
                      ? pt.floors
                      : pt.distanceMiles,
                }))}
                color="#76ABAE"
                unit={
                  cardioMetric === "duration"
                    ? "m"
                    : cardioMetric === "pace"
                    ? cardioActivity === "Stairmaster"
                      ? "fl/m"
                      : "min/mi"
                    : cardioActivity === "Stairmaster"
                    ? "fl"
                    : "mi"
                }
                invertY={cardioMetric === "pace" && cardioActivity !== "Stairmaster"}
              />
            ) : (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                No cardio entries in this window.
              </p>
            )}
          </div>
        )}
      </section>

      {/* ── 5. Mobility / Stretch Progress ── */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-[#7B6D8D]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Mobility & Stretch Progress
          </p>
        </div>

        {stretchProgress.length === 0 ? (
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
            Log Stretch sessions with Feel Scores (1–5) to monitor tightness and flexibility gains over time.
          </p>
        ) : (
          <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
            {stretchProgress.map(st => {
              const badgeColor =
                st.status === "Improving"
                  ? "#76ABAE"
                  : st.status === "Tight"
                  ? "#3B6FD8"
                  : "#D99B43";
              return (
                <div key={st.key} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                        {st.name}
                      </p>
                      {st.targetArea && (
                        <span className="text-[10px] font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                          · {st.targetArea}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                      Avg Feel {st.avgFeel}/5 · Latest {st.latestFeel}/5 · {st.sessions} session{st.sessions === 1 ? "" : "s"}
                    </p>
                  </div>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex-shrink-0"
                    style={{ backgroundColor: `${badgeColor}20`, color: badgeColor }}
                  >
                    {st.status}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
