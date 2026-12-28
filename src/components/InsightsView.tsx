import { useState, useMemo, useRef, useEffect } from "react";
import { formatCurrency } from "../lib/formatters";
import {
  TrendingUp,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Wallet,
  Dumbbell,
  Flame,
  Award,
  Check,
  X,
  Sparkles,
  Send,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";
import { buildCoachSnapshot } from "../lib/coachSnapshot";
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

type InsightsSubTab = "trends" | "weekly" | "monthly" | "coach";

interface CoachMessage {
  role: "user" | "assistant";
  content: string;
}

const COACH_MESSAGES_KEY = "osp_ai_coach_messages";

const QUICK_PROMPTS = [
  "Build a budget-friendly high-protein grocery list for this week",
  "How is my alcohol intake affecting my deficit & sleep?",
  "Plan my workouts around my busy days this week",
  "Review my weight trend and calorie target",
];

function loadCoachMessages(): CoachMessage[] {
  try {
    const raw = localStorage.getItem(COACH_MESSAGES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as CoachMessage[];
    }
  } catch {
    /* ignore */
  }
  return [];
}

function renderCoachMarkdown(text: string) {
  const lines = text.split("\n");
  const formatInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={`${keyPrefix}-t-${i}`}>{part}</span>;
    });
  };

  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[#76ABAE] flex-shrink-0" />
              <p className="flex-1">{formatInline(line.slice(2), `l-${idx}`)}</p>
            </div>
          );
        }
        return <p key={idx}>{formatInline(line, `p-${idx}`)}</p>;
      })}
    </div>
  );
}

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

const LOAD_STYLE: Record<LoadRating, { dot: string; bg: string; text: string }> = {
  Light:    { dot: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)", text: "#76ABAE" },
  Moderate: { dot: "#D99B43", bg: "rgba(217, 155, 67, 0.16)",  text: "#D99B43" },
  Busy:     { dot: "#3B6FD8", bg: "rgba(59, 111, 216, 0.15)",   text: "#3B6FD8" },
};

export interface InsightsViewProps {
  dataset: InsightsDataset;
  dismissedIds: string[];
  onDismissTrend: (id: string) => void;
  onWeeklyReviewDayChange?: (day: number) => void;
  initialTab?: InsightsSubTab;
}

export default function InsightsView({
  dataset,
  dismissedIds,
  onDismissTrend,
  onWeeklyReviewDayChange,
  initialTab = "trends",
}: InsightsViewProps) {
  const [activeTab, setActiveTab] = useState<InsightsSubTab>(initialTab);
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [monthOffset, setMonthOffset] = useState<0 | -1>(0);
  const [reviewDay, setReviewDay] = useState<number>(() => getPreferredWeeklyReviewDay());
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>(() => loadCoachMessages());
  const [coachInput, setCoachInput] = useState("");
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const coachEndRef = useRef<HTMLDivElement>(null);

  const snapshot = useMemo(() => buildCoachSnapshot(dataset), [dataset]);

  useEffect(() => {
    try {
      localStorage.setItem(COACH_MESSAGES_KEY, JSON.stringify(coachMessages.slice(-30)));
    } catch {
      /* ignore */
    }
    if (activeTab === "coach") {
      coachEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [coachMessages, activeTab]);

  const sendCoachPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || coachLoading) return;
    setCoachError(null);
    const nextMessages: CoachMessage[] = [...coachMessages, { role: "user", content: trimmed }];
    setCoachMessages(nextMessages);
    setCoachInput("");
    setCoachLoading(true);

    try {
      const resp = await fetch("/api/ai-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages,
          snapshot,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!resp.ok) {
        setCoachError(
          data.error ||
            (resp.status === 429
              ? "Free-tier daily/minute limit reached — try again in a minute."
              : `Coach request failed (${resp.status}).`)
        );
        return;
      }
      setCoachMessages(prev => [
        ...prev,
        { role: "assistant", content: data.reply || "No response received." },
      ]);
    } catch (err: unknown) {
      setCoachError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/ai-coach. Run on Vercel or check your connection."
      );
    } finally {
      setCoachLoading(false);
    }
  };

  const handleClearCoachChat = () => {
    setCoachMessages([]);
    setCoachError(null);
    try {
      localStorage.removeItem(COACH_MESSAGES_KEY);
    } catch {
      /* ignore */
    }
  };

  const weeklyRefDate = new Date();
  weeklyRefDate.setDate(weeklyRefDate.getDate() + weekOffset * 7);

  const allTrends = detectCrossDomainTrends(dataset);
  const activeTrends = allTrends.filter(t => !dismissedIds.includes(t.id));
  const readiness = getTrendReadiness(dataset);
  const weekly = getWeeklyOverview(dataset, weeklyRefDate);
  const monthly = getMonthlyOverview(dataset, { monthOffset });

  const handleReviewDayChange = (nextDay: number) => {
    setReviewDay(nextDay);
    setPreferredWeeklyReviewDay(nextDay);
    onWeeklyReviewDayChange?.(nextDay);
  };

  const baselineFilled = Math.max(0, readiness.minBucketTarget - readiness.daysNeededForBaseline);
  const baselinePct = Math.round((baselineFilled / readiness.minBucketTarget) * 100);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Editorial Page Header ── */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Analytics
          </p>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
            Insights & Reviews
          </h1>
        </div>

        {/* Segmented Pill Control */}
        <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
          {(
            [
              { id: "trends",  label: "Actionable Now" },
              { id: "weekly",  label: "Weekly" },
              { id: "monthly", label: "Monthly" },
            ] as { id: InsightsSubTab; label: string }[]
          ).map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  "flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 active:scale-[0.97]",
                  active
                    ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                    : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                ].join(" ")}
              >
                <span>{tab.label}</span>
                {tab.id === "trends" && activeTrends.length > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Main Content ── */}
      <div
        key={activeTab}
        className="flex-1 overflow-y-auto px-4 md:px-2 py-6 space-y-6 animate-view-fade"
        style={{ scrollbarWidth: "none" }}
      >
        {/* ═══ TRENDS TAB ═══ */}
        {activeTab === "trends" && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CompassStarLogo variant="outline" size={16} strokeWidth={1.8} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Cross-Domain Correlations
                </p>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                {activeTrends.length} active
              </span>
            </div>

            {activeTrends.length > 0 ? (
              <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                {activeTrends.map((trend: CrossDomainTrend) => {
                  const accent = TREND_ACCENT[trend.category];
                  return (
                    <div key={trend.id} className="py-4 flex items-start justify-between gap-4">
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
                        title="Dismiss for 14 days"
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
              <div className="py-6 border-y border-[var(--divider)] space-y-4">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-full flex items-center justify-center bg-[#76ABAE]/18 flex-shrink-0">
                    <TrendingUp size={16} className="text-[#76ABAE]" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {readiness.daysNeededForBaseline > 0
                        ? `Collecting pattern baseline (${baselineFilled} of ${readiness.minBucketTarget} days)`
                        : "All signals steady right now"}
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed max-w-2xl">
                      {readiness.daysNeededForBaseline > 0
                        ? `Log ${readiness.daysNeededForBaseline} more day${readiness.daysNeededForBaseline === 1 ? "" : "s"} across workouts, meals, schedule, and spending to reach 5 days in each group (at least 15% difference).`
                        : "None of your recent metrics deviate by >= 15% across comparison buckets, or active alerts have been snoozed."}
                    </p>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="max-w-xl space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                    <span>Data readiness</span>
                    <span>{baselinePct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#76ABAE]"
                      style={{
                        width: `${baselinePct}%`,
                        transition: "width 700ms cubic-bezier(0.22, 1, 0.36, 1)",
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
                      Busy / Light days: {readiness.busyDays} / {readiness.lightDays}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {allTrends.length > activeTrends.length && (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                {allTrends.length - activeTrends.length} dismissed insight{allTrends.length - activeTrends.length === 1 ? "" : "s"} snoozed for 14 days.
              </p>
            )}
          </div>
        )}

        {/* ═══ WEEKLY TAB ═══ */}
        {activeTab === "weekly" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)]">
            {/* Left: Last 7 Days Review + Review Day Preference */}
            <div className="lg:col-span-7 pb-6 lg:pb-0 lg:pr-8 space-y-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Week in Review
                  </p>
                  <div className="flex items-center gap-1.5">
                    {weekOffset < 0 && (
                      <button
                        type="button"
                        onClick={() => setWeekOffset(0)}
                        className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#76ABAE]/15 text-[#76ABAE] hover:bg-[#76ABAE]/25 transition-colors"
                      >
                        This Week
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setWeekOffset(w => w - 1)}
                      aria-label="Previous week"
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                    >
                      <ChevronLeft size={13} />
                    </button>
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] tabular-nums">
                      {weekly.rangeLabel}
                    </span>
                    <button
                      type="button"
                      disabled={weekOffset >= 0}
                      onClick={() => setWeekOffset(w => Math.min(0, w + 1))}
                      aria-label="Next week"
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] disabled:opacity-35"
                    >
                      <ChevronRight size={13} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-5 py-5 border-y border-[var(--divider)]">
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Workouts</p>
                    <p className="text-xl font-bold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">{weekly.totalWorkouts}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Daily Protein</p>
                    <p className="text-xl font-bold tabular-nums text-[#5B8DEF] mt-0.5">{weekly.avgDailyProtein}g</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Daily Calories</p>
                    <p className="text-xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD] mt-0.5">{weekly.avgDailyCalories}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Habit Completion</p>
                    <p className="text-xl font-bold tabular-nums text-[#76ABAE] mt-0.5">{weekly.habitCompletionPct}%</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Total Spent</p>
                    <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{formatCurrency(weekly.totalSpent)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Highest Score Day</p>
                    <p className="text-sm font-bold text-[#7B6D8D] mt-1">
                      {weekly.highestScoringDay
                        ? `${weekly.highestScoringDay.label} (${weekly.highestScoringDay.score}%)`
                        : "—"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <div>
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Preferred Weekly Review Day
                  </p>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                    Saved locally under your weekly planning cadence
                  </p>
                </div>
                <select
                  aria-label="Preferred Weekly Review Day"
                  value={reviewDay}
                  onChange={e => handleReviewDayChange(Number(e.target.value))}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE] cursor-pointer"
                >
                  {WEEKDAY_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Right: Next 7 Days Load Map */}
            <div className="lg:col-span-5 pt-6 lg:pt-0 lg:pl-8">
              <div className="flex items-center gap-2 mb-3">
                <Calendar size={14} className="text-[#4D6D82]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Next 7 Days Load Map
                </p>
              </div>

              <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                {weekly.next7DaysLoad.map(day => {
                  const style = LOAD_STYLE[day.loadRating];
                  return (
                    <div key={day.dateStr} className="py-3 flex items-center justify-between gap-3">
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

            {/* Recent Night Reflections */}
            {(dataset.dailyReflections?.length ?? 0) > 0 && (
              <div className="pt-6 border-t border-[var(--divider)] space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Recent Reflections
                </p>
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {[...(dataset.dailyReflections ?? [])]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .slice(0, 7)
                    .map(r => (
                      <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-[#303841] dark:text-[#EFE8DD] truncate">
                            {r.highlight || "No highlight noted"}
                          </p>
                          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            {r.date}
                          </p>
                        </div>
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold flex-shrink-0 tabular-nums"
                          style={{
                            backgroundColor: r.mood >= 4 ? "rgba(118,171,174,0.18)" : r.mood === 3 ? "rgba(217,155,67,0.18)" : "rgba(59, 111, 216,0.15)",
                            color: r.mood >= 4 ? "#76ABAE" : r.mood === 3 ? "#D99B43" : "#3B6FD8",
                          }}
                        >
                          Mood {r.mood}/5
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ═══ MONTHLY TAB ═══ */}
        {activeTab === "monthly" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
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
                  className={`px-3.5 py-1 rounded-full text-[11px] font-semibold transition-all duration-150 ${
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
                  className={`px-3.5 py-1 rounded-full text-[11px] font-semibold transition-all duration-150 ${
                    monthOffset === -1
                      ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                      : "text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  Last Month
                </button>
              </div>
            </div>

            {/* 5 Financial Summary Figures (Taxes & Invest separated) */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-5 border-y border-[var(--divider)]">
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Income</p>
                <p className="text-xl font-semibold tabular-nums text-[#76ABAE] mt-0.5">
                  {formatCurrency(monthly.pillars.income)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Spending</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">
                  {formatCurrency(monthly.pillars.spending)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Taxes</p>
                <p className="text-xl font-semibold tabular-nums text-[#D99B43] mt-0.5">
                  {formatCurrency(monthly.pillars.taxes)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--text-secondary)]">Invest</p>
                <p className="text-xl font-semibold tabular-nums text-[#7B6D8D] mt-0.5">
                  {formatCurrency(monthly.pillars.invest)}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-xs text-[var(--text-secondary)]">Monthly Net</p>
                <p className="text-xl font-semibold tabular-nums text-[#4D6D82] dark:text-[#76ABAE] mt-0.5">
                  {formatCurrency(monthly.pillars.saving)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)]">
              {/* Top 3 Spending Categories */}
              <div className="lg:col-span-7 pb-6 lg:pb-0 lg:pr-8">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-3">
                  Top 3 Spending Categories
                </p>
                {monthly.topCategories.length === 0 ? (
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] py-4 border-y border-[var(--divider)]">
                    No expenses logged for {monthly.monthLabel}.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                    {monthly.topCategories.map(cat => (
                      <div key={cat.id} className="py-3.5 space-y-1.5">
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

              {/* Fitness, Habit Trajectory & Top Takeaway */}
              <div className="lg:col-span-5 pt-6 lg:pt-0 lg:pl-8 space-y-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-3">
                    Fitness & Habit Trajectory
                  </p>
                  <div className="grid grid-cols-2 gap-4 py-4 border-y border-[var(--divider)]">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-tint)]">
                        <Dumbbell size={15} className="text-[var(--accent-tint-fg)]" />
                      </span>
                      <div>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Workouts</p>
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
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <Award size={14} className="text-[#7B6D8D]" />
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      Top Monthly Takeaway
                    </p>
                  </div>
                  {monthly.topTrend ? (
                    <div className="py-3.5 border-y border-[var(--divider)] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{monthly.topTrend.title}</p>
                        <span className="text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex-shrink-0">
                          {monthly.topTrend.metricBadge}
                        </span>
                      </div>
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                        {monthly.topTrend.detail}
                      </p>
                    </div>
                  ) : (
                    <div className="py-3.5 border-y border-[var(--divider)] flex items-center gap-2 text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      <Check size={13} className="text-[#76ABAE] flex-shrink-0" />
                      Keep logging workouts, meals, and spending to surface your #1 monthly takeaway.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ═══ AI COACH TAB ═══ */}
        {activeTab === "coach" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Main Pane: Chat Thread */}
            <div className="lg:col-span-8 flex flex-col min-h-[520px] max-h-[72vh] rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/50 dark:bg-[#26303D]/35 overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--divider)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Personal Coach
                  </p>
                </div>
                {coachMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCoachChat}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)] transition-colors"
                  >
                    <Trash2 size={12} /> Clear Chat
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4" style={{ scrollbarWidth: "none" }}>
                {coachMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-3">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center bg-[#76ABAE]/16 text-[#76ABAE]">
                      <Sparkles size={22} />
                    </div>
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD]">
                        Ask your 30-day data anything
                      </p>
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                        Powered by an anonymized numeric snapshot of your weight trend, calories, protein, alcohol, sleep, workouts, schedule load, and food budget.
                      </p>
                    </div>
                  </div>
                ) : (
                  coachMessages.map((msg, i) => (
                    <div
                      key={i}
                      className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                          msg.role === "user"
                            ? "bg-[var(--accent-primary)] text-white text-sm"
                            : "bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                        }`}
                      >
                        {msg.role === "assistant" ? renderCoachMarkdown(msg.content) : msg.content}
                      </div>
                    </div>
                  ))
                )}

                {coachLoading && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl px-4 py-3 bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-xs text-[#5B6570] dark:text-[#9AA5B1] flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#76ABAE] animate-pulse" />
                      Analyzing your 30-day snapshot…
                    </div>
                  </div>
                )}

                {coachError && (
                  <div className="rounded-xl p-3 bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30 text-xs text-[var(--accent-tint-fg)]">
                    {coachError}
                  </div>
                )}
                <div ref={coachEndRef} />
              </div>

              <form
                onSubmit={e => {
                  e.preventDefault();
                  void sendCoachPrompt(coachInput);
                }}
                className="p-3 border-t border-[var(--divider)] flex items-center gap-2 bg-[#EFE8DD]/60 dark:bg-[#1B222C]/60"
              >
                <input
                  type="text"
                  value={coachInput}
                  onChange={e => setCoachInput(e.target.value)}
                  placeholder="Ask about your deficit, groceries, sleep, or workout week…"
                  disabled={coachLoading}
                  className="flex-1 rounded-full px-4 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60"
                />
                <button
                  type="submit"
                  disabled={coachLoading || !coachInput.trim()}
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white disabled:opacity-40 transition-all active:scale-[0.95] flex-shrink-0"
                  aria-label="Send message"
                >
                  <Send size={15} />
                </button>
              </form>
            </div>

            {/* Right Sticky Context Rail */}
            <aside className="lg:col-span-4 lg:sticky lg:top-6 self-start space-y-5 lg:border-l lg:border-[var(--divider)] lg:pl-7">
              {/* Live Snapshot Card */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={14} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Live Snapshot Sent to Coach
                  </p>
                </div>
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)] text-xs tabular-nums">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">Weight trend</span>
                    <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {snapshot.bodyAndNutrition.avg7dWeightLbs !== null
                        ? `${snapshot.bodyAndNutrition.avg7dWeightLbs} lbs`
                        : "Not logged"}
                      {snapshot.bodyAndNutrition.delta14dWeightLbs !== null
                        ? ` (${snapshot.bodyAndNutrition.delta14dWeightLbs > 0 ? "+" : ""}${snapshot.bodyAndNutrition.delta14dWeightLbs})`
                        : ""}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">Target kcal / protein</span>
                    <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {snapshot.bodyAndNutrition.targetCalories} kcal · {snapshot.bodyAndNutrition.targetProteinG}g
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">Weekly drinks</span>
                    <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {snapshot.alcoholAndRecovery.drinksThisWeek} ({snapshot.alcoholAndRecovery.weeklyAlcoholKcal} kcal)
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">Sleep avg (7d)</span>
                    <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {snapshot.alcoholAndRecovery.avg7dSleepHours !== null
                        ? `${snapshot.alcoholAndRecovery.avg7dSleepHours}h`
                        : "Not logged"}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">Food budget left</span>
                    <span
                      className="font-semibold"
                      style={{ color: snapshot.foodBudget.isOverPace ? "#5B8DEF" : "#76ABAE" }}
                    >
                      {snapshot.foodBudget.hasBudget
                        ? `$${snapshot.foodBudget.remaining.toFixed(0)} ($${snapshot.foodBudget.safeDailySpend.toFixed(0)}/day)`
                        : "No food budget"}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                  Anonymized metrics only — no names, emails, or account details are sent.
                </p>
              </div>

              {/* 4 One-Tap Quick Prompts */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Quick Prompts
                </p>
                <div className="flex flex-col gap-2">
                  {QUICK_PROMPTS.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={coachLoading}
                      onClick={() => void sendCoachPrompt(prompt)}
                      className="text-left px-3.5 py-2.5 rounded-xl text-xs font-medium bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] transition-colors disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
