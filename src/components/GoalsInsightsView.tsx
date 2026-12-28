import { useMemo } from "react";
import { Award, Calendar, Flame, Layers, TrendingUp } from "lucide-react";
import type { CalEvent, CalGoal, GoalLog, Group } from "../app/App";
import { computeGoalsAnalytics } from "../lib/insightsEngine";
import { CompassStarLogo } from "./CompassStarLogo";

export interface GoalsInsightsViewProps {
  calGoals: CalGoal[];
  goalLogs: GoalLog[];
  groups: Group[];
  calEvents: CalEvent[];
}

export function GoalsInsightsView({
  calGoals,
  goalLogs,
  groups,
  calEvents,
}: GoalsInsightsViewProps) {
  const analytics = useMemo(
    () => computeGoalsAnalytics(calGoals, goalLogs, groups, calEvents),
    [calGoals, goalLogs, groups, calEvents]
  );

  const habitCount = calGoals.filter(g => (g.goalType ?? "habit") === "habit").length;

  // Build SVG polyline points for 30-day trend
  const chartW = 560;
  const chartH = 140;
  const padX = 12;
  const padY = 14;
  const validPts = analytics.dailyTrend30d
    .map((pt, idx) => {
      if (pt.rate === null) return null;
      const x =
        padX + (idx / Math.max(1, analytics.dailyTrend30d.length - 1)) * (chartW - padX * 2);
      const y = padY + (1 - pt.rate / 100) * (chartH - padY * 2);
      return { x, y, pt };
    })
    .filter((v): v is { x: number; y: number; pt: (typeof analytics.dailyTrend30d)[number] } => v !== null);

  const polylinePoints = validPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPoints =
    validPts.length >= 2
      ? `${validPts[0].x.toFixed(1)},${chartH - padY} ${polylinePoints} ${validPts[
          validPts.length - 1
        ].x.toFixed(1)},${chartH - padY}`
      : "";

  return (
    <div
      className="flex-1 overflow-y-auto px-4 md:px-2 py-5 space-y-7"
      style={{ scrollbarWidth: "none" }}
    >
      {habitCount === 0 ? (
        <div className="py-12 text-center space-y-2">
          <CompassStarLogo variant="outline" size={28} className="mx-auto text-[#76ABAE]" />
          <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
            No repeating habits tracked yet
          </p>
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
            Create a repeating habit goal to unlock 30-day consistency trends, weekday patterns, and workload correlations.
          </p>
        </div>
      ) : (
        <>
          {/* ── 1. 30-Day Consistency Trend ── */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  30-Day Consistency Trend
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs tabular-nums">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                  Avg:{" "}
                  <strong className="text-[#76ABAE]">
                    {analytics.avg30dRate !== null ? `${analytics.avg30dRate}%` : "—"}
                  </strong>
                </span>
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                  Check-ins:{" "}
                  <strong className="text-[#303841] dark:text-[#EFE8DD]">
                    {analytics.totalCheckins30d}
                  </strong>
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/60 dark:bg-[#151B23]/60 p-4">
              {validPts.length < 2 ? (
                <p className="py-8 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  Log habits across at least 2 scheduled days to plot your 30-day trend.
                </p>
              ) : (
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-36 overflow-visible">
                  {/* Horizontal guides */}
                  {[0, 50, 100].map(pct => {
                    const y = padY + (1 - pct / 100) * (chartH - padY * 2);
                    return (
                      <g key={pct}>
                        <line
                          x1={padX}
                          y1={y}
                          x2={chartW - padX}
                          y2={y}
                          stroke="var(--divider)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={padX}
                          y={y - 3}
                          fontSize="9"
                          fill="#9AA5B1"
                        >
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  {areaPoints && (
                    <polygon points={areaPoints} fill="rgba(118, 171, 174, 0.16)" />
                  )}
                  <polyline
                    fill="none"
                    stroke="#76ABAE"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={polylinePoints}
                  />
                  {validPts.map(({ x, y, pt }) => (
                    <circle key={pt.dateStr} cx={x} cy={y} r="3" fill="#76ABAE">
                      <title>{`${pt.label}: ${pt.completed}/${pt.scheduled} (${pt.rate}%)`}</title>
                    </circle>
                  ))}
                </svg>
              )}
              <div className="flex items-center justify-between text-[10px] text-[#5B6570] dark:text-[#9AA5B1] mt-1 tabular-nums">
                <span>{analytics.dailyTrend30d[0]?.label}</span>
                <span>{analytics.dailyTrend30d[14]?.label}</span>
                <span>Today</span>
              </div>
            </div>
          </section>

          {/* ── 2. Best & Weakest Days of the Week ── */}
          <section className="pt-5 border-t border-[var(--divider)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar size={15} className="text-[#4D6D82]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Best & Weakest Days of the Week
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                {analytics.bestDay && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[#76ABAE]">
                    <Award size={12} /> Best: {analytics.bestDay.label} ({analytics.bestDay.rate}%)
                  </span>
                )}
                {analytics.weakestDay && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-tint-fg)]">
                    <Flame size={12} /> Focus: {analytics.weakestDay.label} ({analytics.weakestDay.rate}%)
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 items-end pt-2">
              {analytics.weekdayRates.map(day => {
                const isBest = analytics.bestDay?.dayIndex === day.dayIndex;
                const isWeak = analytics.weakestDay?.dayIndex === day.dayIndex;
                const barColor = isBest ? "#76ABAE" : isWeak ? "#3B6FD8" : "#4D6D82";
                const heightPct = day.rate !== null ? Math.max(8, day.rate) : 6;
                return (
                  <div key={day.dayIndex} className="flex flex-col items-center gap-1.5">
                    <span className="text-[11px] font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                      {day.rate !== null ? `${day.rate}%` : "—"}
                    </span>
                    <div className="w-full max-w-[38px] h-24 rounded-xl bg-[#E5DDD0]/60 dark:bg-[#151B23] border border-[var(--divider)] flex items-end p-1 overflow-hidden">
                      <div
                        className="w-full rounded-lg transition-all duration-500"
                        style={{
                          height: `${heightPct}%`,
                          backgroundColor: day.rate !== null ? barColor : "var(--divider)",
                          opacity: day.rate !== null ? 1 : 0.4,
                        }}
                        title={`${day.label}: ${day.completed}/${day.scheduled}`}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── 3. Group Breakdown ── */}
          <section className="pt-5 border-t border-[var(--divider)] space-y-4">
            <div className="flex items-center gap-2">
              <Layers size={15} className="text-[#7B6D8D]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Group Breakdown (30 Days)
              </p>
            </div>

            {analytics.groupBreakdown.length === 0 ? (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No habit data in the last 30 days.</p>
            ) : (
              <div className="space-y-3">
                {analytics.groupBreakdown.map(grp => (
                  <div key={grp.groupId || "none"} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: grp.color }}
                        />
                        <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                          {grp.label}
                        </span>
                        <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                          ({grp.habitCount} habit{grp.habitCount !== 1 ? "s" : ""})
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                        {grp.rate !== null ? `${grp.rate}%` : "—"}{" "}
                        <span className="font-normal text-[#5B6570] dark:text-[#9AA5B1]">
                          ({grp.completed30d}/{grp.scheduled30d})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#E5DDD0] dark:bg-[#151B23] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${grp.rate ?? 0}%`,
                          backgroundColor: grp.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ── 4. Busy vs. Light Day Correlation ── */}
          <section className="pt-5 border-t border-[var(--divider)] space-y-4 pb-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CompassStarLogo variant="outline" size={16} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Schedule Workload vs. Habit Consistency
                </p>
              </div>
            </div>

            {!analytics.workloadCorrelation.hasEnoughData ? (
              <div className="rounded-2xl border border-dashed border-[var(--divider)] p-4 text-xs text-[#5B6570] dark:text-[#9AA5B1] space-y-1.5">
                <p className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                  Building Busy vs. Light Day baseline
                </p>
                <p className="tabular-nums">
                  Requires at least 5 Light days and 5 Busy days with scheduled habits over the past 45 days (currently{" "}
                  <strong className="text-[#76ABAE]">{analytics.workloadCorrelation.lightDays}/5 Light</strong> and{" "}
                  <strong className="text-[var(--accent-tint-fg)]">{analytics.workloadCorrelation.busyDays}/5 Busy</strong>).
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    label: "Light Days",
                    days: analytics.workloadCorrelation.lightDays,
                    rate: analytics.workloadCorrelation.lightRate,
                    color: "#76ABAE",
                  },
                  {
                    label: "Moderate Days",
                    days: analytics.workloadCorrelation.moderateDays,
                    rate: analytics.workloadCorrelation.moderateRate,
                    color: "#D99B43",
                  },
                  {
                    label: "Busy Days",
                    days: analytics.workloadCorrelation.busyDays,
                    rate: analytics.workloadCorrelation.busyRate,
                    color: "#3B6FD8",
                  },
                ].map(bucket => (
                  <div
                    key={bucket.label}
                    className="rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/70 dark:bg-[#26303D]/65 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold" style={{ color: bucket.color }}>
                        {bucket.label}
                      </span>
                      <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {bucket.days}d
                      </span>
                    </div>
                    <p className="text-2xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                      {bucket.rate !== null ? `${bucket.rate}%` : "—"}
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-[#E5DDD0] dark:bg-[#151B23] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${bucket.rate ?? 0}%`, backgroundColor: bucket.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
