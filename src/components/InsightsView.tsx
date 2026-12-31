import { useState, useMemo, useRef, useEffect } from "react";
import { formatCurrency, formatDisplayDate } from "../lib/formatters";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Wallet,
  Dumbbell,
  Flame,
  Award,
  Check,
  Sparkles,
  Send,
  Trash2,
  ShieldCheck,
  Moon,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { buildCoachSnapshot } from "../lib/coachSnapshot";
import { CustomTimePicker } from "./ui/CustomTimePicker";
import type {
  InsightsDataset,
  LoadRating,
  PeriodHealthTrends,
  PeriodReviewHighlights,
} from "../lib/insightsEngine";
import {
  getWeeklyOverview,
  getMonthlyOverview,
  getPreferredWeeklyReviewDay,
  setPreferredWeeklyReviewDay,
  isWeeklyReviewDue,
  isMonthlyReviewDue,
  isReviewCompleted,
  markReviewCompleted,
  computePeriodHealthTrends,
  computePeriodReviewHighlights,
} from "../lib/insightsEngine";

export type InsightsSubTab = "weekly" | "monthly" | "coach";

interface CoachMessage {
  role: "user" | "assistant";
  content: string;
}

const COACH_MESSAGES_KEY = "osp_ai_coach_messages";

const QUICK_PROMPTS = [
  "Review my week & what to improve",
  "Build a high-protein grocery list within my food budget",
  "Analyze my workout split & recovery",
  "How is my alcohol intake affecting my deficit & sleep?",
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
          <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-[var(--text-primary)]">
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

const LOAD_STYLE: Record<LoadRating, { dot: string; bg: string; text: string }> = {
  Light:    { dot: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)", text: "#76ABAE" },
  Moderate: { dot: "#D99B43", bg: "rgba(217, 155, 67, 0.16)",  text: "#D99B43" },
  Busy:     { dot: "var(--warning)", bg: "var(--warning-tint)", text: "var(--warning)" },
};

const WORKOUT_CAT_META = [
  { key: "lift" as const, label: "Lift", color: "#3B6FD8" },
  { key: "cardio" as const, label: "Cardio", color: "#76ABAE" },
  { key: "stretch" as const, label: "Stretch", color: "#7B6D8D" },
  { key: "sport" as const, label: "Sport", color: "#D99B43" },
];

function CaloriesBurnChart({ health }: { health: PeriodHealthTrends }) {
  const maxVal = Math.max(
    health.calorieTarget * 1.15,
    ...health.days.map(d => Math.max(d.consumedCalories, d.burnedCalories)),
    1000
  );
  const targetBottomPct = Math.min(96, Math.max(4, (health.calorieTarget / maxVal) * 100));

  return (
    <div className="space-y-3 py-4 border-y border-[var(--divider)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Calories Consumed vs. Burned
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
            Avg {health.avgCalories.toLocaleString()} / {health.calorieTarget.toLocaleString()} kcal · {health.totalBurnedCalories.toLocaleString()} kcal burned
          </p>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-[var(--accent-primary)]" /> Consumed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-sm bg-[#76ABAE]" /> Burned
          </span>
        </div>
      </div>

      <div className="relative h-36 pt-2">
        <div
          className="absolute left-0 right-0 border-t border-dashed border-[var(--text-secondary)]/45 pointer-events-none z-10"
          style={{ bottom: `${targetBottomPct}%` }}
        >
          <span className="absolute right-0 -top-4 text-[10px] font-medium text-[var(--text-secondary)] tabular-nums">
            Target {health.calorieTarget.toLocaleString()}
          </span>
        </div>
        <div className="h-full flex items-end gap-1 sm:gap-2">
          {health.days.map(d => {
            const cPct = d.consumedCalories > 0 ? Math.max(3, (d.consumedCalories / maxVal) * 100) : 0;
            const bPct = d.burnedCalories > 0 ? Math.max(3, (d.burnedCalories / maxVal) * 100) : 0;
            return (
              <div
                key={d.dateStr}
                className="flex-1 h-full flex items-end justify-center gap-0.5 min-w-0"
                title={`${d.label}: ${d.consumedCalories.toLocaleString()} consumed · ${d.burnedCalories.toLocaleString()} burned`}
              >
                <div
                  className="w-1/2 max-w-[14px] rounded-t-sm bg-[var(--accent-primary)]/85 transition-all"
                  style={{ height: `${cPct}%` }}
                />
                {bPct > 0 && (
                  <div
                    className="w-1/2 max-w-[10px] rounded-t-sm bg-[#76ABAE]/85 transition-all"
                    style={{ height: `${bPct}%` }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
      {health.days.length <= 10 && (
        <div className="flex items-center gap-1 sm:gap-2 text-[10px] text-[var(--text-secondary)] tabular-nums">
          {health.days.map(d => (
            <span key={d.dateStr} className="flex-1 text-center truncate">
              {d.shortDay}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function ProteinChart({ health }: { health: PeriodHealthTrends }) {
  const maxVal = Math.max(
    health.proteinTarget * 1.2,
    ...health.days.map(d => d.protein),
    80
  );
  const targetBottomPct = Math.min(95, Math.max(5, (health.proteinTarget / maxVal) * 100));

  return (
    <div className="space-y-3 py-4 border-y border-[var(--divider)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Protein Consistency
          </p>
          <p className="text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
            {health.mealLoggedDays > 0
              ? `${health.proteinHitDays} / ${health.mealLoggedDays} days hit ≥90% · Avg ${health.avgProtein}g / ${health.proteinTarget}g`
              : "Log meals to track protein goal hit rate"}
          </p>
        </div>
        <span className="text-[11px] font-semibold text-[#76ABAE] tabular-nums">
          {health.mealLoggedDays > 0 ? `${Math.round((health.proteinHitDays / health.mealLoggedDays) * 100)}% hit` : "—"}
        </span>
      </div>

      <div className="relative h-32 pt-2">
        <div
          className="absolute left-0 right-0 border-t border-dashed border-[#76ABAE]/60 pointer-events-none z-10"
          style={{ bottom: `${targetBottomPct}%` }}
        >
          <span className="absolute right-0 -top-4 text-[10px] font-medium text-[#76ABAE] tabular-nums">
            {health.proteinTarget}g
          </span>
        </div>
        <div className="h-full flex items-end gap-1 sm:gap-2">
          {health.days.map(d => {
            const hit = health.proteinTarget > 0 && d.protein >= health.proteinTarget * 0.9;
            const hPct = d.protein > 0 ? Math.max(3, (d.protein / maxVal) * 100) : 0;
            return (
              <div
                key={d.dateStr}
                className="flex-1 h-full flex items-end justify-center min-w-0"
                title={`${d.label}: ${d.protein}g protein`}
              >
                <div
                  className={`w-full max-w-[18px] rounded-t-sm transition-all ${
                    hit ? "bg-[#76ABAE]" : "bg-[#5B8DEF]/65"
                  }`}
                  style={{ height: `${hPct}%` }}
                />
              </div>
            );
          })}
        </div>
      </div>
      {health.days.length <= 10 && (
        <div className="flex items-center gap-1 sm:gap-2 text-[10px] text-[var(--text-secondary)] tabular-nums">
          {health.days.map(d => (
            <span key={d.dateStr} className="flex-1 text-center truncate">
              {d.shortDay}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkoutSplitCard({ health, showDayStrip }: { health: PeriodHealthTrends; showDayStrip: boolean }) {
  const ws = health.workoutSplit;
  const total = Math.max(1, ws.totalSessions);

  return (
    <div className="space-y-3 py-4 border-y border-[var(--divider)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Dumbbell size={14} className="text-[var(--accent-tint-fg)]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Workout Split &amp; Activity
          </p>
        </div>
        <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)]">
          {ws.label}
        </span>
      </div>

      {/* Horizontal Split Bar */}
      {ws.totalSessions > 0 ? (
        <div className="h-3 rounded-full overflow-hidden flex bg-[var(--border)]/40">
          {WORKOUT_CAT_META.map(cat => {
            const count = ws[cat.key];
            if (count <= 0) return null;
            return (
              <div
                key={cat.key}
                style={{ width: `${(count / total) * 100}%`, backgroundColor: cat.color }}
                title={`${cat.label}: ${count}`}
              />
            );
          })}
        </div>
      ) : (
        <div className="h-3 rounded-full bg-[var(--divider)]" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)] tabular-nums">
        <div className="flex flex-wrap items-center gap-3">
          {WORKOUT_CAT_META.map(cat => (
            <span key={cat.key} className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: cat.color }} />
              {cat.label}: <strong className="text-[var(--text-primary)]">{ws[cat.key]}</strong>
            </span>
          ))}
        </div>
        <span>
          {ws.totalMinutes} min · {ws.totalCaloriesBurned.toLocaleString()} kcal burned
        </span>
      </div>

      {showDayStrip && (
        <div className="grid grid-cols-7 gap-1.5 pt-2">
          {health.days.map(d => {
            const active = d.workoutTypes.length > 0;
            return (
              <div
                key={d.dateStr}
                className={`py-2 px-1 rounded-lg border text-center ${
                  active
                    ? "border-[var(--accent-primary)]/40 bg-[var(--accent-tint)]"
                    : "border-[var(--divider)] bg-transparent"
                }`}
              >
                <p className="text-[10px] font-semibold text-[var(--text-secondary)]">{d.shortDay}</p>
                <p className={`text-xs font-semibold tabular-nums mt-0.5 ${active ? "text-[var(--accent-tint-fg)]" : "text-[var(--text-secondary)]/60"}`}>
                  {active ? d.workoutTypes.length : "—"}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ReviewHighlightsSection({ highlights }: { highlights: PeriodReviewHighlights }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 py-4 border-y border-[var(--divider)]">
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <CheckCircle2 size={14} className="text-[#76ABAE]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#76ABAE]">
            What Went Well · Keep Doing
          </p>
        </div>
        {highlights.wentWell.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Keep logging workouts, meals, and sleep to highlight wins here.
          </p>
        ) : (
          <ul className="space-y-2">
            {highlights.wentWell.map(item => (
              <li key={item.id} className="flex items-start gap-2 text-xs text-[var(--text-primary)] leading-relaxed">
                <Check size={13} className="text-[#76ABAE] mt-0.5 flex-shrink-0" />
                <span>
                  <span className="font-semibold text-[#76ABAE]">{item.domain}: </span>
                  {item.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <AlertCircle size={14} className="text-[#D99B43]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D99B43]">
            Needs Improvement · Focus Next
          </p>
        </div>
        {highlights.needsImprovement.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            No major gaps flagged for this period.
          </p>
        ) : (
          <ul className="space-y-2">
            {highlights.needsImprovement.map(item => (
              <li key={item.id} className="flex items-start gap-2 text-xs text-[var(--text-primary)] leading-relaxed">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D99B43] mt-1.5 flex-shrink-0" />
                <span>
                  <span className="font-semibold text-[#D99B43]">{item.domain}: </span>
                  {item.text}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export interface InsightsViewProps {
  dataset: InsightsDataset;
  dismissedIds: string[];
  onDismissTrend: (id: string) => void;
  onWeeklyReviewDayChange?: (day: number) => void;
  initialTab?: InsightsSubTab;
  targetDate?: string;
  showReviewEvents?: boolean;
  reviewEventTime?: string;
  onUpdateReviewCalendarPrefs?: (next: { showReviewEvents?: boolean; reviewEventTime?: string }) => void;
  onReviewCompletionChange?: () => void;
}

export default function InsightsView({
  dataset,
  onWeeklyReviewDayChange,
  initialTab = "weekly",
  targetDate,
  showReviewEvents = true,
  reviewEventTime = "",
  onUpdateReviewCalendarPrefs,
  onReviewCompletionChange,
}: InsightsViewProps) {
  const [activeTab, setActiveTab] = useState<InsightsSubTab>(initialTab);
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [monthOffset, setMonthOffset] = useState<0 | -1>(0);
  const [reviewDay, setReviewDay] = useState<number>(() => getPreferredWeeklyReviewDay());
  const [, setCompletionTick] = useState(0);

  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>(() => loadCoachMessages());
  const [coachInput, setCoachInput] = useState("");
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const coachEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return;
    const [ty, tm, td] = targetDate.split("-").map(Number);
    const target = new Date(ty, tm - 1, td, 0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (initialTab === "weekly") {
      const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
      setWeekOffset(Math.min(0, Math.round(diffDays / 7)));
    } else if (initialTab === "monthly") {
      const monthsDiff = (target.getFullYear() - today.getFullYear()) * 12 + (target.getMonth() - today.getMonth());
      setMonthOffset(monthsDiff < 0 ? -1 : 0);
    }
  }, [targetDate, initialTab]);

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

  const now = new Date();
  const weeklyRefDate = new Date(now);
  weeklyRefDate.setDate(weeklyRefDate.getDate() + weekOffset * 7);

  const weekly = getWeeklyOverview(dataset, weeklyRefDate);
  const monthly = getMonthlyOverview(dataset, { monthOffset });

  const weeklyHealth = useMemo(
    () => computePeriodHealthTrends(dataset, weekly.startDateStr, weekly.endDateStr),
    [dataset, weekly.startDateStr, weekly.endDateStr]
  );

  const monthlyBounds = useMemo(() => {
    const [y, m] = monthly.monthKey.split("-").map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    return {
      start: `${y}-${String(m).padStart(2, "0")}-01`,
      end: `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
      lastDayLabel: new Date(y, m - 1, lastDay).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    };
  }, [monthly.monthKey]);

  const monthlyHealth = useMemo(
    () => computePeriodHealthTrends(dataset, monthlyBounds.start, monthlyBounds.end),
    [dataset, monthlyBounds.start, monthlyBounds.end]
  );

  const weeklyHighlights = useMemo(
    () =>
      computePeriodReviewHighlights(dataset, weeklyHealth, {
        periodLabel: weekly.rangeLabel,
        habitCompletionPct: weekly.habitCompletionPct,
      }),
    [dataset, weeklyHealth, weekly.rangeLabel, weekly.habitCompletionPct]
  );

  const monthlyHighlights = useMemo(
    () =>
      computePeriodReviewHighlights(dataset, monthlyHealth, {
        periodLabel: monthly.monthLabel,
        isMonthly: true,
        monthlyOverview: monthly,
      }),
    [dataset, monthlyHealth, monthly]
  );

  const weekReflections = useMemo(() => {
    return [...(dataset.dailyReflections ?? [])]
      .filter(r => r.date >= weekly.startDateStr && r.date <= weekly.endDateStr)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7);
  }, [dataset.dailyReflections, weekly.startDateStr, weekly.endDateStr]);

  const weeklyIsDue = weekOffset < 0 || isWeeklyReviewDue(now);
  const monthlyIsDue = monthOffset < 0 || isMonthlyReviewDue(now);
  const weeklyDone = isReviewCompleted("weekly", weekly.startDateStr);
  const monthlyDone = isReviewCompleted("monthly", monthly.monthKey);
  const reviewDayLabel = WEEKDAY_OPTIONS.find(o => o.value === reviewDay)?.label ?? "Sunday";

  const toggleReviewComplete = (kind: "weekly" | "monthly", key: string, current: boolean) => {
    markReviewCompleted(kind, key, !current);
    setCompletionTick(t => t + 1);
    onReviewCompletionChange?.();
  };

  const renderCalendarEventControl = () => {
    if (!onUpdateReviewCalendarPrefs) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 py-2.5 border-b border-[var(--divider)] text-xs">
        <button
          type="button"
          onClick={() => onUpdateReviewCalendarPrefs({ showReviewEvents: !showReviewEvents })}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
            showReviewEvents
              ? "border-[var(--accent-primary)]/40 bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
              : "border-[var(--divider)] text-[var(--text-secondary)]"
          }`}
        >
          <Calendar size={12} />
          Calendar Event: {showReviewEvents ? "ON" : "OFF"}
        </button>
        {showReviewEvents && (
          <div className="w-36">
            <CustomTimePicker
              value={reviewEventTime}
              onChange={val => onUpdateReviewCalendarPrefs({ reviewEventTime: val })}
              clearable
              placeholder="All Day"
            />
          </div>
        )}
      </div>
    );
  };

  const handleReviewDayChange = (nextDay: number) => {
    setReviewDay(nextDay);
    setPreferredWeeklyReviewDay(nextDay);
    onWeeklyReviewDayChange?.(nextDay);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Editorial Page Header ── */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)]">
        <div>
          <h1 className="text-[var(--text-primary)] font-semibold tracking-tight text-2xl md:text-3xl">
            Insights &amp; Reviews
          </h1>
        </div>

        {/* Segmented Control */}
        <div className="inline-flex rounded-lg p-1 bg-[var(--surface)] border border-[var(--divider)]">
          {(
            [
              { id: "weekly",  label: "Weekly Review" },
              { id: "monthly", label: "Monthly Review" },
              { id: "coach",   label: "AI Coach" },
            ] as { id: InsightsSubTab; label: string }[]
          ).map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={[
                  "flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all duration-150",
                  active
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                ].join(" ")}
              >
                {tab.id === "coach" && <Sparkles size={12} />}
                <span>{tab.label}</span>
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
        {/* ═══ WEEKLY REVIEW TAB ═══ */}
        {activeTab === "weekly" && (
          <div className="space-y-6">
            {/* Review Status Header & Period Switcher */}
            {renderCalendarEventControl()}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)]">
                  Weekly Review · {weekly.rangeLabel}
                </h2>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                    weeklyDone
                      ? "bg-[#76ABAE]/18 text-[#76ABAE]"
                      : weeklyIsDue
                      ? "bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                      : "bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-secondary)]"
                  }`}
                >
                  {weeklyDone
                    ? "Completed"
                    : weeklyIsDue
                    ? "Review Ready"
                    : `In Progress · Full review ready ${reviewDayLabel}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {weekOffset < 0 && (
                  <button
                    type="button"
                    onClick={() => setWeekOffset(0)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                  >
                    This Week
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWeekOffset(w => w - 1)}
                  aria-label="Previous week"
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={weekOffset >= 0}
                  onClick={() => setWeekOffset(w => Math.min(0, w + 1))}
                  aria-label="Next week"
                  className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
                >
                  <ChevronRight size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => toggleReviewComplete("weekly", weekly.startDateStr, weeklyDone)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    weeklyDone
                      ? "border border-[#76ABAE]/50 text-[#76ABAE]"
                      : "bg-[var(--accent-primary)] text-white"
                  }`}
                >
                  <Check size={13} />
                  {weeklyDone ? "Review Complete" : "Mark Review Complete"}
                </button>
              </div>
            </div>

            {/* Key Weekly Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 py-4 border-y border-[var(--divider)]">
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Workouts</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">{weeklyHealth.workoutSplit.totalSessions}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Avg Protein</p>
                <p className="text-xl font-semibold tabular-nums text-[#76ABAE] mt-0.5">{weeklyHealth.avgProtein}g</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Avg Calories</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{weeklyHealth.avgCalories.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Sleep Avg</p>
                <p className="text-xl font-semibold tabular-nums text-[#7B6D8D] mt-0.5 flex items-center gap-1">
                  {weeklyHealth.avgSleepHours !== null ? `${weeklyHealth.avgSleepHours}h` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Habit Rate</p>
                <p className="text-xl font-semibold tabular-nums text-[#76ABAE] mt-0.5">{weekly.habitCompletionPct}%</p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-secondary)]">Total Spent</p>
                <p className="text-xl font-semibold tabular-nums text-[var(--text-primary)] mt-0.5">{formatCurrency(weekly.totalSpent)}</p>
              </div>
            </div>

            {/* Health & Fitness Trend Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <CaloriesBurnChart health={weeklyHealth} />
              <ProteinChart health={weeklyHealth} />
            </div>

            <WorkoutSplitCard health={weeklyHealth} showDayStrip={true} />

            {/* Automated What Went Well vs Needs Improvement */}
            <ReviewHighlightsSection highlights={weeklyHighlights} />

            {/* Next 7 Days Load Map + Preferred Review Day */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar size={14} className="text-[#4D6D82]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Next 7 Days Load Map
                  </p>
                </div>
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {weekly.next7DaysLoad.map(day => {
                    const style = LOAD_STYLE[day.loadRating];
                    return (
                      <div key={day.dateStr} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-11 text-xs font-semibold text-[var(--text-primary)]">{day.dayName}</span>
                          <span className="text-xs text-[var(--text-secondary)] tabular-nums">{day.dateLabel}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {day.eventCount} event{day.eventCount === 1 ? "" : "s"}
                          </span>
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold"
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

              <div className="lg:col-span-5 space-y-4">
                <div className="flex items-center justify-between gap-3 py-3 border-y border-[var(--divider)]">
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Preferred Weekly Review Day
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Home banner prompts on this day
                    </p>
                  </div>
                  <select
                    aria-label="Preferred Weekly Review Day"
                    value={reviewDay}
                    onChange={e => handleReviewDayChange(Number(e.target.value))}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    {WEEKDAY_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {weeklyHealth.avgSleepHours !== null && (
                  <div className="py-3 border-b border-[var(--divider)] flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
                      <Moon size={13} className="text-[#7B6D8D]" /> Sleep &amp; Recovery
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {weeklyHealth.avgSleepHours}h avg
                      {weeklyHealth.avgSleepQuality !== null ? ` · Quality ${weeklyHealth.avgSleepQuality}/5` : ""}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Reflections (Fixed: full-width, filtered to selected week, empty state) */}
            <div className="pt-4 border-t border-[var(--divider)] space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Recent Reflections ({weekReflections.length})
                </p>
                <span className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                  {weekly.rangeLabel}
                </span>
              </div>
              {weekReflections.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)] py-4 border-y border-[var(--divider)]">
                  No evening reflections logged for this week yet. Use the Evening Check-In on Home to add one.
                </p>
              ) : (
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {weekReflections.map(r => (
                    <div key={r.id} className="py-3 flex items-start justify-between gap-4 text-xs">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="font-medium text-[var(--text-primary)] whitespace-normal break-words">
                          {r.highlight || "No highlight noted"}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {formatDisplayDate(r.date)}
                        </p>
                      </div>
                      <span
                        className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold flex-shrink-0 tabular-nums"
                        style={{
                          backgroundColor:
                            r.mood >= 4
                              ? "rgba(118,171,174,0.18)"
                              : r.mood === 3
                              ? "rgba(217,155,67,0.18)"
                              : "var(--warning-tint)",
                          color:
                            r.mood >= 4
                              ? "#76ABAE"
                              : r.mood === 3
                              ? "#D99B43"
                              : "var(--warning)",
                        }}
                      >
                        Mood {r.mood}/5
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ MONTHLY REVIEW TAB ═══ */}
        {activeTab === "monthly" && (
          <div className="space-y-6">
            {renderCalendarEventControl()}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-2">
                  <Wallet size={15} className="text-[#76ABAE]" />
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    {monthly.monthLabel} Closeout
                  </h2>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                    monthlyDone
                      ? "bg-[#76ABAE]/18 text-[#76ABAE]"
                      : monthlyIsDue
                      ? "bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                      : "bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-secondary)]"
                  }`}
                >
                  {monthlyDone
                    ? "Completed"
                    : monthlyIsDue
                    ? "Review Ready"
                    : `In Progress · Full review ready ${monthlyBounds.lastDayLabel}`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg p-0.5 bg-[var(--surface)] border border-[var(--divider)]">
                  <button
                    type="button"
                    onClick={() => setMonthOffset(0)}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                      monthOffset === 0 ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    This Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonthOffset(-1)}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                      monthOffset === -1 ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Last Month
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => toggleReviewComplete("monthly", monthly.monthKey, monthlyDone)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    monthlyDone
                      ? "border border-[#76ABAE]/50 text-[#76ABAE]"
                      : "bg-[var(--accent-primary)] text-white"
                  }`}
                >
                  <Check size={13} />
                  {monthlyDone ? "Review Complete" : "Mark Review Complete"}
                </button>
              </div>
            </div>

            {/* 5 Financial Summary Figures */}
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
                <p
                  className={`text-xl font-semibold tabular-nums mt-0.5 ${
                    monthly.pillars.saving < 0 ? "text-[var(--warning)]" : "text-[#76ABAE]"
                  }`}
                >
                  {formatCurrency(monthly.pillars.saving)}
                </p>
              </div>
            </div>

            {/* Monthly Health & Fitness Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <CaloriesBurnChart health={monthlyHealth} />
              <ProteinChart health={monthlyHealth} />
            </div>

            <WorkoutSplitCard health={monthlyHealth} showDayStrip={false} />

            {/* Automated Monthly Highlights */}
            <ReviewHighlightsSection highlights={monthlyHighlights} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Top 3 Spending Categories */}
              <div className="lg:col-span-7">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-3">
                  Top 3 Spending Categories
                </p>
                {monthly.topCategories.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] py-4 border-y border-[var(--divider)]">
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
                          <span className="font-semibold tabular-nums text-[var(--text-secondary)]">
                            {formatCurrency(cat.spent)}
                            {cat.allocated > 0 ? ` / ${formatCurrency(cat.allocated)}` : ""}
                          </span>
                        </div>
                        {cat.allocated > 0 && (
                          <div className="h-1.5 rounded-full bg-[var(--divider)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, cat.pct)}%`,
                                backgroundColor: cat.pct > 100 ? "var(--warning)" : cat.color,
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
              <div className="lg:col-span-5 space-y-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)] mb-3">
                    Fitness &amp; Habit Trajectory
                  </p>
                  <div className="grid grid-cols-2 gap-4 py-4 border-y border-[var(--divider)]">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--accent-tint)]">
                        <Dumbbell size={15} className="text-[var(--accent-tint-fg)]" />
                      </span>
                      <div>
                        <p className="text-[11px] text-[var(--text-secondary)]">Workouts</p>
                        <p className="text-base font-semibold tabular-nums">{monthly.totalWorkouts}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[#5B8DEF]/16">
                        <Flame size={15} className="text-[#5B8DEF]" />
                      </span>
                      <div>
                        <p className="text-[11px] text-[var(--text-secondary)]">Longest Streak</p>
                        <p className="text-base font-semibold tabular-nums">{monthly.longestHabitStreak}d</p>
                      </div>
                    </div>
                  </div>
                </div>

                {monthly.topTrend && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Award size={14} className="text-[#7B6D8D]" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Top Monthly Takeaway
                      </p>
                    </div>
                    <div className="py-3.5 border-y border-[var(--divider)] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{monthly.topTrend.title}</p>
                        <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--divider)] flex-shrink-0">
                          {monthly.topTrend.metricBadge}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {monthly.topTrend.detail}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ═══ AI COACH TAB ═══ */}
        {activeTab === "coach" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Main Pane: Chat Thread */}
            <div className="lg:col-span-8 flex flex-col min-h-[520px] max-h-[72vh] rounded-2xl border border-[var(--divider)] bg-[var(--surface)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--divider)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Personal Coach
                  </p>
                </div>
                {coachMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearCoachChat}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--warning)] transition-colors"
                  >
                    <Trash2 size={12} /> Clear Chat
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-4" style={{ scrollbarWidth: "none" }}>
                {coachMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 space-y-3">
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]">
                      <Sparkles size={22} />
                    </div>
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Ask your 30-day data anything
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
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
                            : "bg-[var(--bg)] border border-[var(--divider)] text-[var(--text-primary)]"
                        }`}
                      >
                        {msg.role === "assistant" ? renderCoachMarkdown(msg.content) : msg.content}
                      </div>
                    </div>
                  ))
                )}

                {coachLoading && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl px-4 py-3 bg-[var(--bg)] border border-[var(--divider)] text-xs text-[var(--text-secondary)] flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent-primary)] animate-pulse" />
                      Analyzing your 30-day snapshot…
                    </div>
                  </div>
                )}

                {coachError && (
                  <div className="rounded-xl p-3 bg-[var(--warning-tint)] border border-[var(--warning)]/30 text-xs text-[var(--warning)]">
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
                className="p-3 border-t border-[var(--divider)] flex items-center gap-2 bg-[var(--bg)]"
              >
                <input
                  type="text"
                  value={coachInput}
                  onChange={e => setCoachInput(e.target.value)}
                  placeholder="Ask about your deficit, groceries, sleep, or workout week…"
                  disabled={coachLoading}
                  className="flex-1 rounded-lg px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[var(--surface)] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70"
                />
                <button
                  type="submit"
                  disabled={coachLoading || !coachInput.trim()}
                  className="w-10 h-10 rounded-lg flex items-center justify-center bg-[var(--accent-primary)] hover:opacity-90 text-white disabled:opacity-40 transition-all flex-shrink-0"
                  aria-label="Send message"
                >
                  <Send size={15} />
                </button>
              </form>
            </div>

            {/* Right Sticky Context Rail */}
            <aside className="lg:col-span-4 lg:sticky lg:top-6 self-start space-y-5 lg:border-l lg:border-[var(--divider)] lg:pl-7">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={14} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Live Snapshot Sent to Coach
                  </p>
                </div>
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)] text-xs tabular-nums">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Weight trend</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {snapshot.bodyAndNutrition.avg7dWeightLbs !== null
                        ? `${snapshot.bodyAndNutrition.avg7dWeightLbs} lbs`
                        : "Not logged"}
                      {snapshot.bodyAndNutrition.delta14dWeightLbs !== null
                        ? ` (${snapshot.bodyAndNutrition.delta14dWeightLbs > 0 ? "+" : ""}${snapshot.bodyAndNutrition.delta14dWeightLbs})`
                        : ""}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Target kcal / protein</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {snapshot.bodyAndNutrition.targetCalories} kcal · {snapshot.bodyAndNutrition.targetProteinG}g
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Workouts (7d)</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {snapshot.fitnessAndSchedule.workoutsLast7d} sessions
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Sleep avg (7d)</span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {snapshot.alcoholAndRecovery.avg7dSleepHours !== null
                        ? `${snapshot.alcoholAndRecovery.avg7dSleepHours}h`
                        : "Not logged"}
                    </span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Food budget left</span>
                    <span
                      className="font-semibold"
                      style={{ color: snapshot.foodBudget.isOverPace ? "var(--warning)" : "#76ABAE" }}
                    >
                      {snapshot.foodBudget.hasBudget
                        ? `${formatCurrency(snapshot.foodBudget.remaining)} (${formatCurrency(snapshot.foodBudget.safeDailySpend)}/day)`
                        : "No food budget"}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Anonymized metrics only — no names, emails, or account details are sent.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Quick Prompts
                </p>
                <div className="flex flex-col gap-2">
                  {QUICK_PROMPTS.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={coachLoading}
                      onClick={() => void sendCoachPrompt(prompt)}
                      className="text-left px-3.5 py-2.5 rounded-lg text-xs font-medium bg-[var(--surface)] border border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors disabled:opacity-50"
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
