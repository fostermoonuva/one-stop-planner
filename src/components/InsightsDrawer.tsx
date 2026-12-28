import { useState } from "react";
import {
  X,
  TrendingUp,
  Calendar,
  Wallet,
  Dumbbell,
  Flame,
  Award,
  Check,
} from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";
import type {
  InsightsDataset,
  CrossDomainTrend,
  TrendCategory,
  LoadRating,
} from "../lib/insightsEngine";
import {
  detectCrossDomainTrends,
  getTrendReadiness,
  getWeeklyOverview,
  getMonthlyOverview,
  getPreferredWeeklyReviewDay,
  setPreferredWeeklyReviewDay,
} from "../lib/insightsEngine";

type DrawerTab = "trends" | "weekly" | "monthly";

const WEEKDAY_OPTIONS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const TREND_ACCENT: Record<TrendCategory, { color: string; bg: string; label: string }> = {
  fitness:  { color: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)", label: "Fitness" },
  budget:   { color: "#3B6FD8", bg: "rgba(59, 111, 216, 0.14)",  label: "Budget" },
  schedule: { color: "#4D6D82", bg: "rgba(77, 109, 130, 0.16)", label: "Schedule" },
  cross:    { color: "#7B6D8D", bg: "rgba(123, 109, 141, 0.18)", label: "Cross-Domain" },
};

const LOAD_COLOR: Record<LoadRating, { dot: string; bg: string; text: string }> = {
  Light:    { dot: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)", text: "#76ABAE" },
  Moderate: { dot: "#D99B43", bg: "rgba(217, 155, 67, 0.16)",  text: "#D99B43" },
  Busy:     { dot: "#3B6FD8", bg: "rgba(59, 111, 216, 0.15)",   text: "#3B6FD8" },
};

export interface InsightsDrawerProps {
  open: boolean;
  onClose: () => void;
  dataset: InsightsDataset;
  dismissedIds: string[];
  onDismissTrend: (id: string) => void;
  onWeeklyReviewDayChange?: (day: number) => void;
  initialTab?: DrawerTab;
}

export function InsightsDrawer({
  open,
  onClose,
  dataset,
  dismissedIds,
  onDismissTrend,
  onWeeklyReviewDayChange,
  initialTab = "trends",
}: InsightsDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [monthOffset, setMonthOffset] = useState<0 | -1>(0);
  const [reviewDay, setReviewDay] = useState<number>(() => getPreferredWeeklyReviewDay());

  if (!open) return null;

  const allTrends = detectCrossDomainTrends(dataset);
  const activeTrends = allTrends.filter(t => !dismissedIds.includes(t.id));
  const readiness = getTrendReadiness(dataset);
  const weekly = getWeeklyOverview(dataset);
  const monthly = getMonthlyOverview(dataset, { monthOffset });

  const handleReviewDayChange = (nextDay: number) => {
    setReviewDay(nextDay);
    setPreferredWeeklyReviewDay(nextDay);
    onWeeklyReviewDayChange?.(nextDay);
  };

  const baselineFilled = Math.max(0, readiness.minBucketTarget - readiness.daysNeededForBaseline);
  const baselinePct = Math.round((baselineFilled / readiness.minBucketTarget) * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-label="Insights & Reviews"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full max-w-lg h-full bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] border-l border-[var(--divider)] flex flex-col animate-view-fade"
        style={{ fontFamily: "'Inter', sans-serif" }}
      >
        {/* ── Header ── */}
        <div className="px-6 pt-6 pb-4 border-b border-[var(--divider)] flex-shrink-0">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                <CompassStarLogo variant="outline" size={16} strokeWidth={1.8} className="text-[#76ABAE]" />
              </span>
              <div>
                <h2 className="text-lg font-bold tracking-tight">Insights & Reviews</h2>
                <p className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                  Patterns across your schedule, fitness &amp; budget
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close insights drawer"
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
            >
              <X size={15} />
            </button>
          </div>

          {/* Segmented Tabs */}
          <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)] w-full">
            {(
              [
                { id: "trends",  label: "Trends" },
                { id: "weekly",  label: "Weekly" },
                { id: "monthly", label: "Monthly" },
              ] as { id: DrawerTab; label: string }[]
            ).map(tab => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={[
                    "flex-1 py-1.5 px-3 rounded-full text-xs font-semibold transition-all duration-150 active:scale-[0.97]",
                    isActive
                      ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                      : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                  ].join(" ")}
                >
                  {tab.label}
                  {tab.id === "trends" && activeTrends.length > 0 && (
                    <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)] align-middle" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── Scrollable Body ── */}
        <div key={activeTab} className="flex-1 overflow-y-auto px-6 py-5 space-y-6 animate-view-fade" style={{ scrollbarWidth: "none" }}>

          {/* ═══ TRENDS TAB ═══ */}
          {activeTab === "trends" && (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Active Cross-Domain Signals
                </p>
                <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  {activeTrends.length} detected
                </span>
              </div>

              {activeTrends.length > 0 ? (
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {activeTrends.map((trend: CrossDomainTrend) => {
                    const accent = TREND_ACCENT[trend.category];
                    return (
                      <div key={trend.id} className="py-4 flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full"
                              style={{ backgroundColor: accent.bg, color: accent.color }}
                            >
                              {accent.label}
                            </span>
                            <span className="text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]">
                              {trend.metricBadge}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                            {trend.title}
                          </p>
                          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                            {trend.detail}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDismissTrend(trend.id)}
                          title="Snooze insight for 14 days"
                          aria-label={`Dismiss ${trend.title}`}
                          className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:bg-[#F7F3EC] dark:hover:bg-[#26303D] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all flex-shrink-0"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-5 border-y border-[var(--divider)] space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#76ABAE]/18 flex-shrink-0">
                      <TrendingUp size={15} className="text-[#76ABAE]" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                        {readiness.daysNeededForBaseline > 0
                          ? `Building your pattern baseline (${baselineFilled}/${readiness.minBucketTarget} days)`
                          : "No strong correlations flagged right now"}
                      </p>
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-1 leading-relaxed">
                        {readiness.daysNeededForBaseline > 0
                          ? `Trends unlock automatically once at least 5 days exist in both comparison buckets (e.g., ${readiness.daysNeededForBaseline} more day${readiness.daysNeededForBaseline === 1 ? "" : "s"} of workout/rest or busy/light logs) with a >= 15% difference.`
                          : "Your recent habits, workouts, and spending are steady within normal variance (under the 15% significance threshold)."}
                      </p>
                    </div>
                  </div>

                  {/* Progress Indicator */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                      <span>Baseline readiness</span>
                      <span>{baselinePct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#76ABAE]"
                        style={{
                          width: `${baselinePct}%`,
                          transition: "width 650ms cubic-bezier(0.22, 1, 0.36, 1)",
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                        Workout days: {readiness.workoutDays}/5
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                        Meal-logged days: {readiness.mealLoggedDays}/5
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                        Busy/Light: {readiness.busyDays}/{readiness.lightDays}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {allTrends.length > activeTrends.length && (
                <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                  {allTrends.length - activeTrends.length} snoozed insight{allTrends.length - activeTrends.length === 1 ? "" : "s"} hidden for 14 days.
                </p>
              )}
            </>
          )}

          {/* ═══ WEEKLY TAB ═══ */}
          {activeTab === "weekly" && (
            <>
              {/* Week-in-Review Metrics Strip */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Last 7 Days Review
                  </p>
                  <span className="text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                    {weekly.rangeLabel}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 py-4 border-y border-[var(--divider)]">
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Workouts</p>
                    <p className="text-lg font-bold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">{weekly.totalWorkouts}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Protein</p>
                    <p className="text-lg font-bold tabular-nums text-[#5B8DEF] mt-0.5">
                      {weekly.avgDailyProtein}g
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Calories</p>
                    <p className="text-lg font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD] mt-0.5">
                      {weekly.avgDailyCalories}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Habit Rate</p>
                    <p className="text-lg font-bold tabular-nums text-[#76ABAE] mt-0.5">
                      {weekly.habitCompletionPct}%
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">7d Spending</p>
                    <p className="text-lg font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD] mt-0.5">
                      ${weekly.totalSpent.toFixed(0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Best Day</p>
                    <p className="text-sm font-bold text-[#7B6D8D] mt-1 truncate">
                      {weekly.highestScoringDay
                        ? `${weekly.highestScoringDay.label} (${weekly.highestScoringDay.score}%)`
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Next 7 Days Load Map */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <Calendar size={14} className="text-[#4D6D82]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Next 7 Days Load Map
                  </p>
                </div>

                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {weekly.next7DaysLoad.map(day => {
                    const style = LOAD_COLOR[day.loadRating];
                    return (
                      <div key={day.dateStr} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-11 text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                            {day.dayName}
                          </span>
                          <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            {day.dateLabel}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            {day.eventCount} event{day.eventCount === 1 ? "" : "s"}
                          </span>
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                            style={{ backgroundColor: style.bg, color: style.text }}
                          >
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: style.dot }} />
                            {day.loadRating}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Preferred Weekly Review Day Selector */}
              <div className="pt-2 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Preferred Weekly Review Day
                  </p>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                    Highlights your Insights pill on this day each week
                  </p>
                </div>
                <select
                  aria-label="Preferred Weekly Review Day"
                  value={reviewDay}
                  onChange={e => handleReviewDayChange(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE] cursor-pointer"
                >
                  {WEEKDAY_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {/* ═══ MONTHLY TAB ═══ */}
          {activeTab === "monthly" && (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Wallet size={15} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    {monthly.monthLabel} Closeout
                  </p>
                </div>
                <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                  <button
                    type="button"
                    onClick={() => setMonthOffset(0)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all duration-150 ${
                      monthOffset === 0
                        ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        : "text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthOffset(-1)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-all duration-150 ${
                      monthOffset === -1
                        ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        : "text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    Last Month
                  </button>
                </div>
              </div>

              {/* 4 Financial Pillars */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-4 border-y border-[var(--divider)]">
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Income</p>
                  <p className="text-base font-bold tabular-nums text-[#76ABAE] mt-0.5">
                    ${monthly.pillars.income.toFixed(0)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Spending</p>
                  <p className="text-base font-bold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">
                    ${monthly.pillars.spending.toFixed(0)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Invest</p>
                  <p className="text-base font-bold tabular-nums text-[#7B6D8D] mt-0.5">
                    ${monthly.pillars.invest.toFixed(0)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Saving</p>
                  <p className="text-base font-bold tabular-nums text-[#4D6D82] mt-0.5">
                    ${monthly.pillars.saving.toFixed(0)}
                  </p>
                </div>
              </div>

              {/* Top 3 Spending Categories */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-3">
                  Top Spending Categories
                </p>
                {monthly.topCategories.length === 0 ? (
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] py-3 border-y border-[var(--divider)]">
                    No expenses logged for {monthly.monthLabel}.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                    {monthly.topCategories.map(cat => (
                      <div key={cat.id} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                            <span className="font-semibold truncate">{cat.name}</span>
                          </div>
                          <span className="font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                            ${cat.spent.toFixed(0)}
                            {cat.allocated > 0 ? ` / $${cat.allocated.toFixed(0)}` : ""}
                          </span>
                        </div>
                        {cat.allocated > 0 && (
                          <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, cat.pct)}%`,
                                backgroundColor: cat.pct > 100 ? "#3B6FD8" : cat.color,
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Fitness & Habit Trajectory */}
              <div className="grid grid-cols-2 gap-4 py-4 border-y border-[var(--divider)]">
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-tint)]">
                    <Dumbbell size={15} className="text-[var(--accent-tint-fg)]" />
                  </span>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Total Workouts</p>
                    <p className="text-base font-bold tabular-nums">{monthly.totalWorkouts}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#5B8DEF]/16">
                    <Flame size={15} className="text-[#5B8DEF]" />
                  </span>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Longest Streak</p>
                    <p className="text-base font-bold tabular-nums">{monthly.longestHabitStreak}d</p>
                  </div>
                </div>
              </div>

              {/* Top Monthly Takeaway */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Award size={14} className="text-[#7B6D8D]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Top Monthly Takeaway
                  </p>
                </div>
                {monthly.topTrend ? (
                  <div className="py-3 border-y border-[var(--divider)] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">{monthly.topTrend.title}</p>
                      <span className="text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                        {monthly.topTrend.metricBadge}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                      {monthly.topTrend.detail}
                    </p>
                  </div>
                ) : (
                  <div className="py-3 border-y border-[var(--divider)] flex items-center gap-2 text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    <Check size={13} className="text-[#76ABAE]" />
                    Keep logging workouts, meals, and spending to surface your #1 monthly correlation.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
