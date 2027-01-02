import { useState, useMemo } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  Minus,
  Plus,
  Settings2,
  Target,
  Trophy,
  Timer,
  Link2,
} from "lucide-react";
import type { CalEvent, CalGoal, GoalLog, Group, ModalKind, DetailKind } from "../app/App";
import type { Account, BudgetTransaction } from "./BudgetView";
import type { FocusSessionTarget } from "./FocusTimerBar";
import {
  addDays,
  dKey,
  DS,
  gColor,
  gName,
  goalApplies,
  isFlexibleWeeklyGoal,
  isHabitGoal,
  MF,
  todayDate,
} from "../app/App";
import {
  getFlexibleWeeklyProgress,
  getGoalHabitStreak,
  getGoalWindowStats,
} from "../lib/insightsEngine";
import { GoalsInsightsView } from "./GoalsInsightsView";
import { evaluateHabitAutoRule, formatHabitAutoRuleBadge, type HabitAutoEvalContext } from "../lib/habitAutoRules";
import { computeMonthlyNetHistory, getFinancialGoalETA } from "../lib/goalProjections";

type GoalsSubTab = "goals" | "insights";

export interface GoalsViewProps {
  calGoals: CalGoal[];
  groups: Group[];
  goalLogs: GoalLog[];
  calEvents: CalEvent[];
  onModal: (m: ModalKind) => void;
  toggleGoalLog: (goalId: string, date: Date) => void;
  onUpdateGoal: (g: CalGoal) => void;
  onDetail: (kind: DetailKind, id: string) => void;
  accounts?: Account[];
  budgetTransactions?: BudgetTransaction[];
  onStartFocus?: (target: FocusSessionTarget) => void;
  embedded?: boolean;
  habitAutoCtx?: HabitAutoEvalContext;
}

function getGoalAccent(groups: Group[], groupId: string): string {
  if (!groupId) return "#76ABAE";
  return gColor(groups, groupId);
}

function formatScheduleLabel(goal: CalGoal): string {
  if (isFlexibleWeeklyGoal(goal)) {
    const n = goal.weeklyTargetDays ?? 1;
    return `${n} day${n === 1 ? "" : "s"} / week`;
  }
  const days = [...goal.days].sort((a, b) => a - b);
  if (days.length === 7) return "Everyday";
  if (days.length === 5 && days.join(",") === "1,2,3,4,5") return "Mon–Fri";
  if (days.length === 2 && days.join(",") === "0,6") return "Weekends";
  return days.map(d => DS[d]).join(", ");
}

function getTargetProgress(
  goal: CalGoal,
  overrideCurrentValue?: number
): {
  pct: number;
  summary: string;
  isComplete: boolean;
} {
  if ((goal.targetMode ?? "numeric") === "milestones") {
    const list = goal.milestones ?? [];
    const done = list.filter(m => m.done).length;
    const total = list.length;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    return {
      pct,
      summary: `${done} / ${total} milestones`,
      isComplete: total > 0 && done >= total,
    };
  }
  const cur = overrideCurrentValue ?? goal.currentValue ?? 0;
  const tgt = Math.max(1, goal.targetValue ?? 100);
  const unit = goal.targetUnit ? ` ${goal.targetUnit}` : "";
  const pct = Math.min(100, Math.max(0, Math.round((cur / tgt) * 100)));
  return {
    pct,
    summary: `${cur.toLocaleString()} / ${tgt.toLocaleString()}${unit}`,
    isComplete: cur >= tgt,
  };
}

function formatDueCountdown(targetDate?: string): { text: string; overdue: boolean } | null {
  if (!targetDate) return null;
  const due = new Date(targetDate + "T00:00:00");
  const today = todayDate();
  const diffDays = Math.round((due.getTime() - today.getTime()) / 86400000);
  const dateLabel = `${MF[due.getMonth()].slice(0, 3)} ${due.getDate()}`;
  if (diffDays < 0) return { text: `Due ${dateLabel} · ${Math.abs(diffDays)}d overdue`, overdue: true };
  if (diffDays === 0) return { text: `Due today`, overdue: false };
  return { text: `Due ${dateLabel} · ${diffDays}d left`, overdue: false };
}

export function GoalsView({
  calGoals,
  groups,
  goalLogs,
  calEvents,
  onModal,
  toggleGoalLog,
  onUpdateGoal,
  onDetail,
  accounts = [],
  budgetTransactions = [],
  onStartFocus,
  embedded = false,
  habitAutoCtx,
}: GoalsViewProps) {
  const computeSyncedValue = (goal: CalGoal): { synced: boolean; label: string; value?: number } => {
    const link = goal.budgetLink;
    if (!link || link.mode === "none") return { synced: false, label: "" };
    if (link.mode === "account" && link.accountId) {
      const acc = accounts.find(a => a.id === link.accountId);
      if (acc) {
        return {
          synced: true,
          label: `Synced with ${acc.name}`,
          value: Math.max(0, Number(acc.currentBalance.toFixed(2))),
        };
      }
    }
    if (link.mode === "surplus") {
      const startMonth = (link.startDate || "").slice(0, 7) || "0000-00";
      const byMonth = new Map<string, { inc: number; exp: number }>();
      for (const tx of budgetTransactions) {
        const mk = tx.date.slice(0, 7);
        if (mk < startMonth) continue;
        const cur = byMonth.get(mk) ?? { inc: 0, exp: 0 };
        if (tx.type === "income") cur.inc += tx.amount;
        else if (tx.type === "expense") cur.exp += tx.amount;
        byMonth.set(mk, cur);
      }
      let totalPos = 0;
      for (const v of byMonth.values()) {
        if (v.inc - v.exp > 0) totalPos += v.inc - v.exp;
      }
      return {
        synced: true,
        label: "Synced with Monthly Surplus",
        value: Number(totalPos.toFixed(2)),
      };
    }
    return { synced: false, label: "" };
  };
  const [subTab] = useState<GoalsSubTab>("goals");
  const [selectedGroupId, setSelectedGroupId] = useState<string>("all");
  const [onlyScheduledToday, setOnlyScheduledToday] = useState(false);
  const [expandedHeatmaps, setExpandedHeatmaps] = useState<Record<string, boolean>>({});
  const [editingValueGoalId, setEditingValueGoalId] = useState<string | null>(null);
  const [valueDraft, setValueDraft] = useState("");

  const today = todayDate();
  const todayKey = dKey(today);
  const weekSunday = useMemo(() => {
    const s = addDays(today, -today.getDay());
    s.setHours(0, 0, 0, 0);
    return s;
  }, [todayKey]);
  const currentWeekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekSunday, i)),
    [weekSunday]
  );
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)), [todayKey]);
  const last30 = useMemo(() => Array.from({ length: 30 }, (_, i) => addDays(today, i - 29)), [todayKey]);

  const habitGoals = useMemo(() => calGoals.filter(isHabitGoal), [calGoals]);
  const targetGoals = useMemo(() => calGoals.filter(g => !isHabitGoal(g)), [calGoals]);

  // ── Hero Metrics ──
  const todaysHabits = habitGoals.filter(g => goalApplies(g, today));
  const todaysCompleted = todaysHabits.filter(g =>
    goalLogs.some(l => l.goalId === g.id && l.date === todayKey)
  ).length;
  const todayPct =
    todaysHabits.length > 0 ? Math.round((todaysCompleted / todaysHabits.length) * 100) : 0;

  let weekScheduled = 0;
  let weekDone = 0;
  let longestActiveStreak = 0;
  habitGoals.forEach(g => {
    const st = getGoalWindowStats(g, goalLogs, 7, today);
    weekScheduled += st.scheduled;
    weekDone += st.completed;
    const streak = getGoalHabitStreak(g, goalLogs, today);
    if (streak > longestActiveStreak) longestActiveStreak = streak;
  });
  const weekConsistencyPct =
    weekScheduled > 0 ? Math.round((weekDone / weekScheduled) * 100) : 0;

  const targetAvgPct = useMemo(() => {
    if (targetGoals.length === 0) return 0;
    const sum = targetGoals.reduce((acc, g) => acc + getTargetProgress(g).pct, 0);
    return Math.round(sum / targetGoals.length);
  }, [targetGoals]);

  // ── Filtering ──
  const filteredGoals = useMemo(() => {
    return calGoals.filter(g => {
      if (selectedGroupId !== "all" && g.groupId !== selectedGroupId) return false;
      if (onlyScheduledToday) {
        if (isHabitGoal(g)) return goalApplies(g, today);
        return !getTargetProgress(g).isComplete;
      }
      return true;
    });
  }, [calGoals, selectedGroupId, onlyScheduledToday, todayKey]);

  const toggleHeatmap = (goalId: string) => {
    setExpandedHeatmaps(prev => ({ ...prev, [goalId]: !prev[goalId] }));
  };

  // Ring geometry for Today's Progress
  const r = 16;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (todayPct / 100) * circ;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Header Row ── */}
      <div className={`px-4 md:px-2 ${embedded ? "pt-2 pb-3" : "pt-6 md:pt-2 pb-4"} flex-shrink-0 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--divider)]`}>
        {!embedded && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Goals & Habits
            </p>
            <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
              Your Goals
            </h1>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Direct Goals view (Insights lives solely in the Insights tab) */}
          <button
            type="button"
            onClick={() => onModal("goal")}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-bold transition-all duration-150 active:scale-[0.97]"
          >
            <Plus size={14} /> New Goal
          </button>
        </div>
      </div>

      {/* ── Momentum Hero Strip (bounded by hairline dividers) ── */}
      <div className="px-4 md:px-2 flex-shrink-0 border-b border-[var(--divider)]">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)]">
          {/* 1. Today's Progress */}
          <div className="py-3.5 pr-3 flex items-center gap-3">
            <svg width="40" height="40" className="-rotate-90 flex-shrink-0">
              <circle
                cx="20"
                cy="20"
                r={r}
                fill="none"
                stroke="var(--divider)"
                strokeWidth="3.5"
              />
              <circle
                cx="20"
                cy="20"
                r={r}
                fill="none"
                stroke="#76ABAE"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                style={{ transition: "stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)" }}
              />
            </svg>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Today&apos;s Progress
              </p>
              <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] tabular-nums truncate">
                {todaysHabits.length > 0
                  ? `${todaysCompleted} of ${todaysHabits.length} scheduled`
                  : "No habits today"}
              </p>
            </div>
          </div>

          {/* 2. 7-Day Consistency */}
          <div className="py-3.5 pl-3 lg:px-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              7-Day Consistency
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <p className="text-lg font-bold tabular-nums text-[#76ABAE]">
                {weekScheduled > 0 ? `${weekConsistencyPct}%` : "—"}
              </p>
              {weekScheduled > 0 && (
                <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  {weekDone}/{weekScheduled} check-ins
                </span>
              )}
            </div>
          </div>

          {/* 3. Longest Active Streak */}
          <div className="py-3.5 pr-3 lg:px-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Longest Active Streak
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <Flame size={15} className="text-[var(--accent-tint-fg)]" />
              <p className="text-lg font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                {longestActiveStreak} {longestActiveStreak === 1 ? "day" : "days"}
              </p>
            </div>
          </div>

          {/* 4. Milestones Progress */}
          <div className="py-3.5 pl-3 lg:pl-4">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Target & Milestones
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <p className="text-lg font-bold tabular-nums text-[#D99B43]">
                {targetGoals.length > 0 ? `${targetAvgPct}%` : "0 active"}
              </p>
              {targetGoals.length > 0 && (
                <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  across {targetGoals.length} target{targetGoals.length !== 1 ? "s" : ""}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ═══ TAB CONTENT ═══ */}
      {subTab === "insights" ? (
        <GoalsInsightsView
          calGoals={calGoals}
          goalLogs={goalLogs}
          groups={groups}
          calEvents={calEvents}
        />
      ) : (
        <div
          className="flex-1 overflow-y-auto px-4 md:px-2 pb-8 space-y-5"
          style={{ scrollbarWidth: "none" }}
        >
          {/* ── Top Interactive Group Filter Bar ── */}
          <div className="pt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full"
              style={{ scrollbarWidth: "none" }}
            >
              <button
                type="button"
                onClick={() => setSelectedGroupId("all")}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all ${
                  selectedGroupId === "all"
                    ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                    : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                }`}
              >
                All ({calGoals.length})
              </button>

              {groups.map(grp => {
                const active = selectedGroupId === grp.id;
                const count = calGoals.filter(g => g.groupId === grp.id).length;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setSelectedGroupId(active ? "all" : grp.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border whitespace-nowrap transition-all"
                    style={{
                      backgroundColor: active ? `${grp.color}20` : undefined,
                      borderColor: active ? grp.color : "var(--divider)",
                      color: active ? grp.color : undefined,
                    }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: grp.color }} />
                    <span className={active ? "" : "text-[#303841] dark:text-[#EFE8DD]"}>
                      {grp.name}
                    </span>
                    {count > 0 && (
                      <span className="text-[10px] opacity-70 tabular-nums">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setOnlyScheduledToday(v => !v)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  onlyScheduledToday
                    ? "bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-tint-fg)]"
                    : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                }`}
              >
                {onlyScheduledToday ? "Scheduled Today" : "All Dates"}
              </button>
              <button
                type="button"
                onClick={() => onModal("groups")}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] transition-colors"
              >
                <Settings2 size={12} /> Manage
              </button>
            </div>
          </div>

          {/* ── 2-Column Goal Grid ── */}
          {filteredGoals.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
              <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                <Target size={24} className="text-[#7B6D8D]" />
              </div>
              <p className="text-[#5B6570] dark:text-[#9AA5B1] text-sm">
                {calGoals.length === 0
                  ? "No goals yet — add a repeating habit or milestone target"
                  : "No goals match this filter"}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (calGoals.length === 0) onModal("goal");
                  else {
                    setSelectedGroupId("all");
                    setOnlyScheduledToday(false);
                  }
                }}
                className="px-5 py-2.5 rounded-full font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white transition-all active:scale-[0.98]"
              >
                {calGoals.length === 0 ? "+ Add Goal" : "Reset Filters"}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredGoals.map(goal => {
                const accent = getGoalAccent(groups, goal.groupId);
                const groupLabel = goal.groupId ? gName(groups, goal.groupId) : "";

                // ══ TARGET / MILESTONE GOAL CARD ══
                if (!isHabitGoal(goal)) {
                  const syncInfo = computeSyncedValue(goal);
                  const prog = getTargetProgress(goal, syncInfo.value);
                  const due = formatDueCountdown(goal.targetDate);
                  const isMilestoneMode = (goal.targetMode ?? "numeric") === "milestones";
                  const curVal = syncInfo.value ?? goal.currentValue ?? 0;
                  const tgtVal = Math.max(1, goal.targetValue ?? 100);
                  const step = tgtVal >= 1000 ? 50 : tgtVal >= 100 ? 10 : 1;

                  return (
                    <div
                      key={goal.id}
                      onClick={() => onDetail("goal", goal.id)}
                      className="rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/75 dark:bg-[#26303D]/65 p-4 flex flex-col justify-between gap-3.5 cursor-pointer hover:border-[#76ABAE]/60 transition-colors"
                    >
                      {/* Top header */}
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                                {goal.title}
                              </h3>
                              {prog.isComplete && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#76ABAE]/20 text-[#76ABAE]">
                                  <Trophy size={10} /> Completed
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                              {prog.summary}
                              {due && (
                                <span className={due.overdue ? " text-[var(--accent-tint-fg)] font-semibold" : ""}>
                                  {" "}
                                  · {due.text}
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {groupLabel && groupLabel !== "None" && (
                              <span
                                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
                                style={{ color: accent }}
                              >
                                {groupLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Horizontal Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                              {isMilestoneMode ? "Milestones" : "Target Progress"}
                            </span>
                            <span className="font-bold" style={{ color: prog.isComplete ? "#76ABAE" : accent }}>
                              {prog.pct}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-[#E5DDD0] dark:bg-[#151B23] overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${prog.pct}%`,
                                backgroundColor: prog.isComplete ? "#76ABAE" : accent,
                              }}
                            />
                          </div>
                          {!isMilestoneMode && !prog.isComplete && (Boolean(goal.budgetLink) || (goal.targetUnit ?? "").includes("$")) && (() => {
                            const netHistory = computeMonthlyNetHistory(budgetTransactions ?? []);
                            const eta = getFinancialGoalETA(curVal, tgtVal, netHistory, goal.targetDate);
                            if (!eta) return null;
                            return (
                              <p className={`text-[11px] tabular-nums pt-0.5 ${eta.status === "paused" || eta.status === "off_pace" ? "text-[#D99B43]" : "text-[var(--text-secondary)]"}`}>
                                {eta.label}
                              </p>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Interactive Controls */}
                      {isMilestoneMode ? (
                        <div
                          className="space-y-1.5 pt-2 border-t border-[var(--divider)]"
                          onClick={e => e.stopPropagation()}
                        >
                          {(goal.milestones ?? []).length === 0 ? (
                            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                              Tap card to add milestones.
                            </p>
                          ) : (
                            (goal.milestones ?? []).map(ms => (
                              <button
                                key={ms.id}
                                type="button"
                                onClick={() => {
                                  const nextMilestones = (goal.milestones ?? []).map(item =>
                                    item.id === ms.id ? { ...item, done: !item.done } : item
                                  );
                                  onUpdateGoal({ ...goal, milestones: nextMilestones });
                                }}
                                className="w-full flex items-center gap-2 py-1 text-left group"
                              >
                                <span
                                  className="w-4 h-4 rounded-full border flex-shrink-0 flex items-center justify-center transition-colors"
                                  style={{
                                    borderColor: ms.done ? "#76ABAE" : accent,
                                    backgroundColor: ms.done ? "#76ABAE" : "transparent",
                                  }}
                                >
                                  {ms.done && <Check size={9} className="text-white" />}
                                </span>
                                <span
                                  className={`text-xs truncate ${
                                    ms.done
                                      ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                                      : "text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE]"
                                  }`}
                                >
                                  {ms.title}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      ) : (
                        <div
                          className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--divider)]"
                          onClick={e => e.stopPropagation()}
                        >
                          {editingValueGoalId === goal.id ? (
                            <div className="flex items-center gap-1.5 flex-1">
                              <input
                                type="number"
                                value={valueDraft}
                                onChange={e => setValueDraft(e.target.value)}
                                className="w-28 rounded-xl px-2.5 py-1 text-xs bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = Math.max(0, Number(valueDraft) || 0);
                                  onUpdateGoal({ ...goal, currentValue: next });
                                  setEditingValueGoalId(null);
                                }}
                                className="px-3 py-1 rounded-full text-xs font-bold bg-[#76ABAE] text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingValueGoalId(null)}
                                className="px-2.5 py-1 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : syncInfo.synced ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#76ABAE]/15 border border-[#76ABAE]/35 text-[#76ABAE]">
                              <Link2 size={11} /> {syncInfo.label}
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingValueGoalId(goal.id);
                                  setValueDraft(String(curVal));
                                }}
                                className="text-xs font-semibold text-[#76ABAE] hover:underline"
                              >
                                Update value
                              </button>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateGoal({
                                      ...goal,
                                      currentValue: Math.max(0, curVal - step),
                                    })
                                  }
                                  className="w-7 h-7 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.94]"
                                  aria-label={`Decrease ${goal.title}`}
                                >
                                  <Minus size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateGoal({
                                      ...goal,
                                      currentValue: curVal + step,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full text-xs font-bold text-white active:scale-[0.94] transition-transform"
                                  style={{ backgroundColor: accent }}
                                >
                                  <Plus size={12} /> {step}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }

                // ══ REPEATING HABIT GOAL CARD ══
                const isFlex = isFlexibleWeeklyGoal(goal);
                const scheduledToday = goalApplies(goal, today);
                const autoEval = evaluateHabitAutoRule(goal.autoRule, todayKey, habitAutoCtx);
                const autoBadge = formatHabitAutoRuleBadge(goal.autoRule);
                const todayLogged =
                  goalLogs.some(l => l.goalId === goal.id && l.date === todayKey) ||
                  Boolean(autoEval?.met);
                const streak = getGoalHabitStreak(goal, goalLogs, today);
                const weekStats = getGoalWindowStats(goal, goalLogs, 7, today);
                const flexProg = isFlex ? getFlexibleWeeklyProgress(goal, goalLogs, today) : null;
                const monthStats = getGoalWindowStats(goal, goalLogs, 30, today);
                const heatmapOpen = !!expandedHeatmaps[goal.id];
                const stripDays = isFlex ? currentWeekDays : last7;

                return (
                  <div
                    key={goal.id}
                    onClick={() => onDetail("goal", goal.id)}
                    className="rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/75 dark:bg-[#26303D]/65 p-4 flex flex-col justify-between gap-3.5 cursor-pointer hover:border-[#76ABAE]/60 transition-colors"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                          {goal.title}
                        </h3>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                          {goal.amount} {goal.unit} · {formatScheduleLabel(goal)}
                          {isFlex ? " (flexible)" : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {autoBadge && (
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                                autoEval?.met
                                  ? "bg-[#76ABAE]/18 border-[#76ABAE]/40 text-[#76ABAE]"
                                  : "bg-[var(--surface)] border-[var(--divider)] text-[var(--text-secondary)]"
                              }`}
                              title={autoEval?.detail}
                            >
                              {autoBadge}{autoEval?.detail ? ` · ${autoEval.detail}` : ""}
                            </span>
                          )}
                          {groupLabel && groupLabel !== "None" && (
                            <span
                              className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
                              style={{ color: accent }}
                            >
                              {groupLabel}
                            </span>
                          )}
                          {isFlex && flexProg ? (
                            <>
                              <span
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums"
                                style={{
                                  backgroundColor: flexProg.isMet ? "rgba(118,171,174,0.2)" : "var(--pill-bg)",
                                  borderColor: flexProg.isMet ? "#76ABAE" : "var(--divider)",
                                  color: flexProg.isMet ? "#76ABAE" : "#303841",
                                }}
                              >
                                {flexProg.isMet ? <Check size={10} /> : null}
                                {flexProg.isMet
                                  ? `${flexProg.completed}/${flexProg.target} Goal Met`
                                  : `${flexProg.completed}/${flexProg.target} this week`}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                                <Flame size={10} className="text-[var(--accent-tint-fg)]" /> {streak} wk streak
                              </span>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                              <Flame size={10} className="text-[var(--accent-tint-fg)]" /> {streak}d · {weekStats.completed}/
                              {weekStats.scheduled} wk
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Prominent Today Check-Off Button */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {isFlex && onStartFocus && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onStartFocus({ kind: "goal", id: goal.id, title: goal.title });
                            }}
                            title={`Focus on ${goal.title}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)]"
                          >
                            <Timer size={13} />
                          </button>
                        )}
                        <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          toggleGoalLog(goal.id, today);
                        }}
                        title={
                          todayLogged
                            ? "Completed today — tap to undo"
                            : scheduledToday
                            ? "Mark done for today"
                            : "Off-day today — tap to log anyway"
                        }
                        className="w-9 h-9 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all duration-150 active:scale-[0.94]"
                        style={{
                          borderColor: todayLogged || scheduledToday ? accent : "var(--divider)",
                          backgroundColor: todayLogged ? accent : "transparent",
                          opacity: scheduledToday || todayLogged ? 1 : 0.45,
                        }}
                      >
                        {todayLogged ? (
                          <Check size={16} className="text-white animate-check-pop" />
                        ) : scheduledToday ? (
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: `${accent}55` }}
                          />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#5B6570]/40 dark:bg-[#9AA5B1]/40" />
                        )}
                      </button>
                      </div>
                    </div>

                    {/* Weekly Quota Segmented Progress Bar (Flexible Goals) */}
                    {isFlex && flexProg && (
                      <div className="flex gap-1.5">
                        {Array.from({ length: flexProg.target }, (_, idx) => {
                          const filled = idx < flexProg.completed;
                          return (
                            <div
                              key={idx}
                              className="h-1.5 flex-1 rounded-full transition-colors duration-300"
                              style={{
                                backgroundColor: filled
                                  ? flexProg.isMet
                                    ? "#76ABAE"
                                    : accent
                                  : "rgba(91,101,112,0.18)",
                              }}
                            />
                          );
                        })}
                      </div>
                    )}

                    {/* Interactive 7-Day Tracker Pills */}
                    <div className="grid grid-cols-7 gap-1.5 pt-1">
                      {stripDays.map(day => {
                        const dateStr = dKey(day);
                        const applies = isFlex ? true : goalApplies(goal, day);
                        const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dateStr);
                        const isT = dateStr === todayKey;

                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              toggleGoalLog(goal.id, day);
                            }}
                            title={`${MF[day.getMonth()].slice(0, 3)} ${day.getDate()} · ${
                              logged
                                ? "Completed"
                                : isFlex
                                ? "Flexible — tap to log"
                                : applies
                                ? "Scheduled"
                                : "Off-day"
                            }`}
                            className="flex flex-col items-center gap-1 py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors active:scale-[0.95]"
                          >
                            {logged ? (
                              <span
                                className="w-6 h-6 rounded-full flex items-center justify-center text-white"
                                style={{ backgroundColor: accent }}
                              >
                                <Check size={11} strokeWidth={2.5} />
                              </span>
                            ) : applies ? (
                              <span
                                className="w-6 h-6 rounded-full border-2"
                                style={{
                                  borderColor: accent,
                                  backgroundColor: isT ? `${accent}18` : "transparent",
                                }}
                              />
                            ) : (
                              <span className="w-6 h-6 rounded-full flex items-center justify-center">
                                <span className="w-2 h-2 rounded-full bg-[#5B6570]/25 dark:bg-[#9AA5B1]/25" />
                              </span>
                            )}
                            <span
                              className={`text-[10px] leading-none ${
                                isT
                                  ? "font-bold text-[#76ABAE] underline underline-offset-2"
                                  : "font-medium text-[#5B6570] dark:text-[#9AA5B1]"
                              }`}
                            >
                              {DS[day.getDay()].slice(0, 2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Expandable 30-Day Mini Heatmap */}
                    <div
                      className="pt-2 border-t border-[var(--divider)]"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleHeatmap(goal.id)}
                        className="w-full flex items-center justify-between text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                      >
                        <span>30-Day History</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          {monthStats.rate !== null ? `${monthStats.rate}%` : "—"}
                          {heatmapOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </span>
                      </button>

                      {heatmapOpen && (
                        <div className="mt-2.5 space-y-2">
                          <div className="grid grid-cols-10 gap-1.5">
                            {last30.map(day => {
                              const dateStr = dKey(day);
                              const applies = goalApplies(goal, day);
                              const logged = goalLogs.some(
                                l => l.goalId === goal.id && l.date === dateStr
                              );
                              const label = `${MF[day.getMonth()].slice(0, 3)} ${day.getDate()}`;
                              const status = logged
                                ? "Completed"
                                : applies
                                ? "Missed"
                                : "Off-day";
                              return (
                                <button
                                  key={dateStr}
                                  type="button"
                                  onClick={() => toggleGoalLog(goal.id, day)}
                                  title={`${label} · ${status}`}
                                  className="h-4 rounded-sm transition-transform hover:scale-110"
                                  style={{
                                    backgroundColor: logged
                                      ? accent
                                      : applies
                                      ? `${accent}26`
                                      : "var(--divider)",
                                    opacity: logged ? 1 : applies ? 0.85 : 0.45,
                                    border:
                                      dateStr === todayKey ? `1.5px solid ${accent}` : "none",
                                  }}
                                />
                              );
                            })}
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            <span>
                              {monthStats.completed}/{monthStats.scheduled} scheduled days completed
                            </span>
                            <span>Tap any tile to toggle</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
