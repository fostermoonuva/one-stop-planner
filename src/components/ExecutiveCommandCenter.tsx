import { useState, useEffect, useRef } from "react";
import {
  Dumbbell, Wallet,
  Check, Calendar, Target, Play,
  ChevronLeft, ChevronRight, ChevronDown,
  Flame, Plus, ArrowRight,
  Sun, Moon, Clock, X, MapPin, Droplets, Minus, Timer,
} from "lucide-react";
import { DEFAULT_HYDRATION_GOAL_CUPS, type HydrationLog, type SleepLog } from "../lib/healthTypes";
import { getDailyNutritionTotals, type AlcoholLog } from "../lib/nutritionEngine";
import { getSubtasksDueOnDate, isTaskCompletedOnDate } from "../lib/recurrence";
import { evaluateHabitAutoRule, type HabitAutoEvalContext } from "../lib/habitAutoRules";
import {
  getSlotSuggestions,
  getUsualMealSuggestion,
  getUsualWorkoutSuggestion,
} from "../lib/smartDefaults";
import type { WorkoutType } from "../lib/exerciseLibrary";
import { partitionPendingTasks, formatOverdueLabel } from "../lib/taskUtils";
import type { DailyReflection } from "../lib/insightsEngine";
import { TimeBlockPopover } from "./TimeBlockPopover";
import type { FocusSessionTarget } from "./FocusTimerBar";
import { CompassStarLogo } from "./CompassStarLogo";
import { getUSHolidaysForRange } from "../lib/usHolidays";
import type {
  CalEvent, CalTask, CalMeal, CalWorkout, CalGoal, GoalLog,
  Group, ActiveWO, Subtask, DetailKind, ModalKind, Screen, WorkoutTemplate,
} from "../app/App";
import type {
  BudgetCategory,
  BudgetTransaction,
  MonthlyBudgetCategory,
  Category,
  Account,
} from "./BudgetView";
import {
  DEFAULT_NUTRITION_GOALS,
  type NutritionGoals,
} from "../data/commonFoods";
import {
  getDailyBrief,
  detectCrossDomainTrends,
  getActiveDismissedIds,
  dismissInsight,
  getFlexibleWeeklyProgress,
  getWeeklyOverview,
  isWeeklyReviewDue,
  isMonthlyReviewDue,
  isReviewCompleted,
  type InsightsDataset,
  type LoadRating,
} from "../lib/insightsEngine";
import {
  dKey, isToday, t2m, m2d, addDays, todayDate,
  eventApplies, taskApplies, goalApplies, isFlexibleWeeklyGoal,
  gColor, gName, subtaskStats,
  DS, DF, MF,
} from "../app/App";

// ─── Props ─────────────────────────────────────────────────────────────────────

export interface ExecutiveCommandCenterProps {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calEvents: CalEvent[];
  calTasks: CalTask[];
  calWorkouts: CalWorkout[];
  calGoals: CalGoal[];
  calMeals: CalMeal[];
  groups: Group[];
  activeWorkout: ActiveWO | null;
  setCalTasks: React.Dispatch<React.SetStateAction<CalTask[]>>;
  goalLogs: GoalLog[];
  toggleGoalLog: (goalId: string, date: Date) => void;
  onDetail: (kind: DetailKind, id: string) => void;
  onModal?: (m: ModalKind) => void;
  onNavigate?: (s: Screen) => void;
  username: string;
  budgetCategories: BudgetCategory[];
  budgetTransactions: BudgetTransaction[];
  monthlyBudgetCategories?: MonthlyBudgetCategory[];
  categories?: Category[];
  accounts?: Account[];
  dismissedInsightIds?: string[];
  onDismissInsight?: (id: string) => void;
  onOpenInsights?: (tab?: "weekly" | "monthly" | "coach") => void;
  onOpenReview?: (type: "weekly" | "monthly", targetDate?: string) => void;
  onRolloverTasksToTomorrow?: (taskIds: string[]) => void;
  onMoveTasksToToday?: (taskIds: string[]) => void;
  onToggleTask?: (taskId: string, occurrenceDate?: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
  onAddEvent?: (e: CalEvent) => void;
  onDeleteEvent?: (id: string) => void;
  onAddMeals?: (entries: CalMeal[]) => void;
  onDeleteMeal?: (id: string) => void;
  workoutTemplates?: WorkoutTemplate[];
  onStartWorkoutFromTemplate?: (tpl: WorkoutTemplate | null, fallbackName: string, fallbackType?: WorkoutType) => void;
  nutritionGoals?: NutritionGoals;
  alcoholLogs?: AlcoholLog[];
  introComplete?: boolean;
  sleepLogs?: SleepLog[];
  onSaveSleepLog?: (log: SleepLog) => void;
  hydrationLogs?: HydrationLog[];
  onUpdateHydration?: (dateStr: string, cups: number, goalCups: number) => void;
  dailyReflections?: DailyReflection[];
  onSaveReflection?: (r: DailyReflection) => void;
  onTimeBlockTask?: (taskId: string, dueTime: string, durationMinutes: number) => void;
  onStartFocus?: (target: FocusSessionTarget) => void;
  showUSHolidays?: boolean;
  includeHolidayObservances?: boolean;
}

// ─── Progress Ring ─────────────────────────────────────────────────────────────

function ProgressRing({ pct, color, label, subtitle, icon: Icon, onClick, animateReady = true }: {
  pct: number; color: string; label: string; subtitle: string; icon: React.ElementType; onClick?: () => void; animateReady?: boolean;
}) {
  const clampedPct = Math.max(0, Math.min(100, pct));
  const dashOffset = animateReady ? 100 - clampedPct : 100;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex flex-col items-center py-2 px-2 rounded-2xl cursor-pointer hover:bg-[#F7F3EC]/70 dark:hover:bg-[#26303D]/60 active:scale-[0.97] transition-all duration-150"
    >
      <div className="relative flex items-center justify-center" style={{ width: 64, height: 64 }}>
        <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
          <path
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none" stroke="var(--divider)" strokeWidth="3"
          />
          <path
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none" stroke={color} strokeWidth="3"
            strokeDasharray="100"
            strokeDashoffset={dashOffset}
            strokeOpacity={clampedPct > 0 ? 1 : 0}
            strokeLinecap="round"
            style={{ transition: "stroke-dashoffset 850ms cubic-bezier(0.22, 1, 0.36, 1)" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <Icon size={16} style={{ color }} />
        </div>
      </div>
      <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-xs mt-2">{label}</p>
      <p className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums text-[11px] mt-0.5">{subtitle}</p>
    </button>
  );
}

// ─── Streak helper ─────────────────────────────────────────────────────────────

function calculateStreak(goal: CalGoal, goalLogs: GoalLog[], today: Date): number {
  let streak = 0;
  const current = new Date(today);
  current.setHours(0, 0, 0, 0);
  for (let i = 0; i < 365; i++) {
    if (goalApplies(goal, current)) {
      const dateStr = dKey(current);
      const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dateStr);
      if (logged) {
        streak++;
      } else {
        break;
      }
    }
    current.setDate(current.getDate() - 1);
  }
  return streak;
}

// ─── Macro Target Bar ──────────────────────────────────────────────────────────

function MacroBar({ label, value, target, color, animateReady = true }: {
  label: string; value: number; target: number; color: string; animateReady?: boolean;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 whitespace-nowrap">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] truncate">{label}</span>
        <div className="flex items-center gap-2 flex-shrink-0 tabular-nums">
          <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">{value}{target > 0 ? ` / ${target}` : ""}</span>
          <span className="text-xs font-bold text-[#303841] dark:text-[#EFE8DD] w-9 text-right">{pct}%</span>
        </div>
      </div>
      <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
        <div
          className="h-full rounded-full"
          style={{
            width: animateReady ? `${pct}%` : "0%",
            backgroundColor: color,
            minWidth: animateReady && pct > 0 ? 4 : 0,
            transition: "width 750ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />
      </div>
    </div>
  );
}

// ─── Subtask badge (inline, self-contained) ────────────────────────────────────

function SubtaskBadge({ subtasks, accentColor = "#76ABAE" }: {
  subtasks: Subtask[] | undefined; accentColor?: string;
}) {
  const stats = subtaskStats(subtasks);
  if (!stats) return null;

  return (
    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 tabular-nums"
      style={{ backgroundColor: `${accentColor}1F`, color: accentColor }}>
      {stats.done}/{stats.total}
    </span>
  );
}

// ─── Executive Command Center ──────────────────────────────────────────────────

export default function ExecutiveCommandCenter({
  selectedDate, setSelectedDate,
  calEvents, calTasks, calWorkouts, calGoals, calMeals,
  groups, activeWorkout,
  setCalTasks,
  goalLogs, toggleGoalLog,
  onDetail, onModal, onNavigate, username,
  budgetCategories, budgetTransactions,
  monthlyBudgetCategories = [],
  categories = [],
  accounts = [],
  dismissedInsightIds: externalDismissedIds,
  onDismissInsight,
  onOpenInsights,
  onOpenReview,
  onRolloverTasksToTomorrow,
  onMoveTasksToToday,
  onToggleTask,
  onToggleSubtask,
  onAddEvent,
  onDeleteEvent,
  onAddMeals,
  onDeleteMeal,
  workoutTemplates = [],
  onStartWorkoutFromTemplate,
  nutritionGoals = DEFAULT_NUTRITION_GOALS,
  alcoholLogs = [],
  introComplete = true,
  sleepLogs = [],
  onSaveSleepLog,
  hydrationLogs = [],
  onUpdateHydration,
  dailyReflections = [],
  onSaveReflection,
  onTimeBlockTask,
  onStartFocus,
  showUSHolidays = true,
  includeHolidayObservances = true,
}: ExecutiveCommandCenterProps) {
  const [timeBlockTaskTarget, setTimeBlockTaskTarget] = useState<CalTask | null>(null);
  const [quickSleepHours, setQuickSleepHours] = useState(7.5);
  const [quickSleepQuality, setQuickSleepQuality] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [quickMood, setQuickMood] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [quickHighlight, setQuickHighlight] = useState("");
  const [smartUndo, setSmartUndo] = useState<{ label: string; onUndo: () => void } | null>(null);
  const [dismissedSmartIds, setDismissedSmartIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("osp_smart_actions_dismissed");
      if (!raw) return [];
      const parsed = JSON.parse(raw) as { date?: string; ids?: string[] };
      const todayKeyLocal = dKey(new Date());
      return parsed.date === todayKeyLocal && Array.isArray(parsed.ids) ? parsed.ids : [];
    } catch {
      return [];
    }
  });
  const dismissSmartAction = (id: string) => {
    setDismissedSmartIds(prev => {
      const next = [...prev, id];
      try {
        localStorage.setItem(
          "osp_smart_actions_dismissed",
          JSON.stringify({ date: dKey(new Date()), ids: next })
        );
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const now = new Date();
  const NowMin = now.getHours() * 60 + now.getMinutes();

  // ── Today's items ────────────────────────────────────────────────────────────
  const selectedDateStr = dKey(selectedDate);
  const habitAutoCtx: HabitAutoEvalContext = {
    calWorkouts,
    calMeals,
    alcoholLogs,
    hydrationLogs,
    sleepLogs,
    budgetTransactions,
    categories,
    nutritionGoals,
  };
  const isGoalDoneOnDate = (g: CalGoal, dateStr: string) =>
    goalLogs.some(l => l.goalId === g.id && l.date === dateStr) ||
    Boolean(evaluateHabitAutoRule(g.autoRule, dateStr, habitAutoCtx)?.met);
  const eventsOnDay   = calEvents.filter(e => !e.isHoliday && eventApplies(e, selectedDate));
  const todaysHolidays = showUSHolidays
    ? getUSHolidaysForRange(selectedDateStr, selectedDateStr, includeHolidayObservances)
    : [];
  const workoutsOnDay = calWorkouts.filter(w => w.date === selectedDateStr);
  const timedTasks    = calTasks.filter(t => taskApplies(t, selectedDate) && t.dueTime);
  const untimedTasks  = calTasks.filter(t => taskApplies(t, selectedDate) && !t.dueTime);
  const standaloneDueSubtasks = getSubtasksDueOnDate(calTasks, selectedDateStr).filter(e => !e.parentOnSameDate);
  const todaysGoals   = calGoals.filter(g => {
    if (!goalApplies(g, selectedDate)) return false;
    if (isFlexibleWeeklyGoal(g)) {
      const loggedToday = goalLogs.some(l => l.goalId === g.id && l.date === selectedDateStr);
      const flex = getFlexibleWeeklyProgress(g, goalLogs, selectedDate);
      return loggedToday || !flex.isMet;
    }
    return true;
  });

  // ── Metric ring calculations ─────────────────────────────────────────────────
  const totalTasks = timedTasks.length + untimedTasks.length;
  const completedTasks = timedTasks.concat(untimedTasks).filter(t => isTaskCompletedOnDate(t, selectedDateStr)).length;
  const tasksPct = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  const activeGoals = todaysGoals.length;
  const completedGoals = todaysGoals.filter(g => isGoalDoneOnDate(g, selectedDateStr)).length;
  const goalsPct = activeGoals === 0 ? 0 : Math.round((completedGoals / activeGoals) * 100);

  const eventCount = eventsOnDay.length + workoutsOnDay.length;
  const passedEvents =
    eventsOnDay.filter(e => !e.allDay && t2m(e.endTime) && isToday(selectedDate) ? t2m(e.endTime) <= NowMin : false).length +
    workoutsOnDay.filter(w => t2m(w.endTime) && isToday(selectedDate) ? t2m(w.endTime) <= NowMin : false).length;
  const eventsPct = eventCount === 0 ? 0 : Math.round((passedEvents / eventCount) * 100);

  // ── Up Next: immediate next event or high-priority task ──────────────────────
  type UpcomingItem = {
    id: string; title: string; startMin: number; endMin: number;
    type: "event" | "task" | "workout"; color: string; done: boolean;
    allDay?: boolean; location?: string;
  };
  const upcoming: UpcomingItem[] = ([
    ...eventsOnDay.map(e => ({
      id: e.id, title: e.title,
      startMin: e.allDay || !e.startTime ? 0 : t2m(e.startTime),
      endMin: e.allDay || !e.startTime ? 0 : (t2m(e.endTime) || t2m(e.startTime) + 60),
      type: "event" as const, color: gColor(groups, e.groupId), done: false,
      allDay: Boolean(e.allDay || !e.startTime),
      location: e.location,
    })),
    ...workoutsOnDay.map(w => ({
      id: w.id, title: w.name,
      startMin: t2m(w.startTime), endMin: t2m(w.endTime) || t2m(w.startTime) + 60,
      type: "workout" as const, color: "#3B6FD8", done: false,
    })),
    ...timedTasks.filter(t => !isTaskCompletedOnDate(t, selectedDateStr)).map(t => ({
      id: t.id, title: t.title,
      startMin: t2m(t.dueTime), endMin: t2m(t.dueTime) + 30,
      type: "task" as const, color: gColor(groups, t.groupId), done: t.done,
    })),
  ] as UpcomingItem[]).sort((a, b) => Number(Boolean(b.allDay)) - Number(Boolean(a.allDay)) || a.startMin - b.startMin);

  const nextItem = upcoming.find(item => !item.allDay && item.startMin >= NowMin) ?? upcoming[0];

  const todayStrKey = dKey(todayDate());
  const { overdue: overdueTasks } = partitionPendingTasks(calTasks, todayStrKey);
  const currentHour = now.getHours() + now.getMinutes() / 60;
  const hasTodaySleep = sleepLogs.some(s => s.date === todayStrKey);
  const hasTodayReflection = dailyReflections.some(r => r.date === todayStrKey);
  const showMorningSleepCheckIn = Boolean(onSaveSleepLog) && !hasTodaySleep && currentHour >= 4 && currentHour <= 12.5;
  const showEveningCheckIn = Boolean(onSaveReflection) && !hasTodayReflection && currentHour >= 18;

  const renderTimeAwareCheckIn = () => {
    if (showMorningSleepCheckIn && onSaveSleepLog) {

  return (
        <div className="p-4 rounded-xl bg-[var(--card-bg)] border border-[var(--divider)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[var(--text-primary)]">Last night&apos;s sleep</p>
              <p className="text-xs text-[var(--text-secondary)]">Quick morning check-in</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQuickSleepHours(h => Math.max(1, Number((h - 0.5).toFixed(1))))}
                className="btn-secondary w-8 h-8 flex items-center justify-center"
                aria-label="Decrease sleep hours"
              >
                <Minus size={13} />
              </button>
              <span className="text-sm font-semibold tabular-nums w-12 text-center text-[var(--text-primary)]">
                {quickSleepHours.toFixed(1)}h
              </span>
              <button
                type="button"
                onClick={() => setQuickSleepHours(h => Math.min(14, Number((h + 0.5).toFixed(1))))}
                className="btn-secondary w-8 h-8 flex items-center justify-center"
                aria-label="Increase sleep hours"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 flex-1">
              {([1, 2, 3, 4, 5] as const).map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuickSleepQuality(q)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    quickSleepQuality === q
                      ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                      : "border-[var(--divider)] text-[var(--text-secondary)]"
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                onSaveSleepLog({
                  id: `sleep-${Date.now()}`,
                  date: todayStrKey,
                  hours: quickSleepHours,
                  quality: quickSleepQuality,
                })
              }
              className="btn-primary px-3.5 py-1.5 text-xs flex-shrink-0"
            >
              Log Sleep
            </button>
          </div>
        </div>
      );
    }

    if (showEveningCheckIn && onSaveReflection) {

  return (
        <div className="p-4 rounded-xl bg-[var(--card-bg)] border border-[var(--divider)] space-y-3">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">Evening Check-In</p>
            <p className="text-xs text-[var(--text-secondary)]">How did today feel? (1–5)</p>
          </div>
          <div className="flex items-center gap-1">
            {([1, 2, 3, 4, 5] as const).map(m => (
              <button
                key={m}
                type="button"
                onClick={() => setQuickMood(m)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  quickMood === m
                    ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                    : "border-[var(--divider)] text-[var(--text-secondary)]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={quickHighlight}
              onChange={e => setQuickHighlight(e.target.value)}
              placeholder="One-line highlight (optional)"
              className="flex-1 min-w-0 rounded-lg px-3 py-1.5 text-base md:text-sm border border-[var(--divider)] bg-[var(--bg-primary)] text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
            />
            <button
              type="button"
              onClick={() => {
                onSaveReflection({
                  id: `refl-${Date.now()}`,
                  date: todayStrKey,
                  mood: quickMood,
                  highlight: quickHighlight.trim(),
                });
                setQuickHighlight("");
              }}
              className="btn-primary px-3.5 py-1.5 text-xs flex-shrink-0"
            >
              Save
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  // ── Today's Highlights: remaining uncompleted items ────────────────────────────
  const remainingTasks = [
    ...timedTasks.filter(t => !isTaskCompletedOnDate(t, selectedDateStr)),
    ...untimedTasks.filter(t => !isTaskCompletedOnDate(t, selectedDateStr)),
  ];
  const remainingEvents = eventsOnDay.filter(e => {
    if (e.allDay || !e.startTime) return true;
    if (!isToday(selectedDate)) return true;
    const endM = t2m(e.endTime);
    return !endM || endM > NowMin;
  });
  const remainingWorkouts = workoutsOnDay.filter(w => {
    if (!isToday(selectedDate)) return true;
    const endM = t2m(w.endTime);
    return !endM || endM > NowMin;
  });
  const remainingGoals = todaysGoals.filter(g =>
    !goalLogs.some(l => l.goalId === g.id && l.date === dKey(selectedDate))
  );

  // ── Fitness & Nutrition ──────────────────────────────────────────────────────
  const todaysWorkout = activeWorkout ?? (workoutsOnDay.length > 0 ? workoutsOnDay[0] : null);
  const dayNutrition = getDailyNutritionTotals(dKey(selectedDate), calMeals, alcoholLogs);
  const totCal  = dayNutrition.totalConsumedCalories;
  const alcoholCalToday = dayNutrition.alcoholCalories;
  const totPro  = dayNutrition.protein;
  const totCarb = dayNutrition.carbs;
  const totFat  = dayNutrition.fat;

  const CAL_TARGET = nutritionGoals.calories || 2000;
  const PRO_TARGET = nutritionGoals.protein || 150;
  const CARB_TARGET = nutritionGoals.carbs || 250;
  const FAT_TARGET = nutritionGoals.fat || 70;

  // ── Budget Calculations (synced with BudgetView active month resolution) ────
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const offBudgetCatIds = new Set(
    (categories ?? []).filter(c => Boolean(c.excludeFromBudget)).map(c => c.id)
  );
  const isTxOffBudget = (t: BudgetTransaction) =>
    t.type === "expense" && (Boolean(t.excludeFromBudget) || Boolean(t.categoryId && offBudgetCatIds.has(t.categoryId)));
  const monthBudgetTransactions = budgetTransactions.filter(t => t.date.startsWith(currentMonth));

  const formatUsdWhole = (val: number) => {
    const safe = Number.isFinite(val) ? val : 0;
    const normalized = Object.is(safe, -0) ? 0 : safe;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(normalized);
  };

  const isTaxExpense = (t: BudgetTransaction): boolean => {
    if (t.transferSubtype === "tax_withholding") return true;
    const desc = (t.description || "").toLowerCase();
    const catName = t.categoryId
      ? (categories.find(c => c.id === t.categoryId)?.name || "").toLowerCase()
      : "";

  return (
      desc.includes("tax") ||
      desc.includes("withhold") ||
      desc.includes("irs") ||
      catName.includes("tax") ||
      catName.includes("withhold")
    );
  };

  const monthAllocatedCategories = monthlyBudgetCategories
    .filter(mc => mc.monthKey === currentMonth)
    .map(mc => {
      const cat = categories.find(c => c.id === mc.categoryId);
      if (!cat) return null;
      return {
        id: cat.id,
        name: cat.name,
        color: cat.color,
        type: cat.type,
        monthlyCap: mc.allocatedAmount,
      };
    })
    .filter((cat): cat is { id: string; name: string; color: string; type: "expense" | "income"; monthlyCap: number } => cat !== null);

  const activeBudgetCategories =
    monthAllocatedCategories.length > 0
      ? monthAllocatedCategories.filter(cat => cat.type === "expense")
      : budgetCategories;

  const categorySpending = activeBudgetCategories
    .map(cat => {
      const spent = monthBudgetTransactions
        .filter(t => t.categoryId === cat.id && t.type === "expense" && !isTxOffBudget(t) && !isTaxExpense(t))
        .reduce((sum, t) => sum + t.amount, 0);
      const remaining = Math.max(0, cat.monthlyCap - spent);
      const percent =
        cat.monthlyCap > 0
          ? Math.min((spent / cat.monthlyCap) * 100, 100)
          : spent > 0
          ? 100
          : 0;
      const isOver = spent > cat.monthlyCap;
      return { ...cat, spent, remaining, percent, isOver };
    })
    .sort((a, b) => {
      if (a.isOver !== b.isOver) return a.isOver ? -1 : 1;
      if (b.spent !== a.spent) return b.spent - a.spent;
      return b.monthlyCap - a.monthlyCap;
    });

  const topCategories = categorySpending.slice(0, 4);

  const totalBudget = activeBudgetCategories.reduce((sum, cat) => sum + cat.monthlyCap, 0);
  const totalSpent = monthBudgetTransactions
    .filter(t => t.type === "expense" && !isTxOffBudget(t) && !isTaxExpense(t))
    .reduce((sum, t) => sum + t.amount, 0);
  const totalRemaining = totalBudget - totalSpent;

  // ── Habit Streaks ────────────────────────────────────────────────────────────
  const todayGoalsWithStreak = todaysGoals.map(g => ({
    goal: g,
    streak: calculateStreak(g, goalLogs, selectedDate),
  }));
  const dailyScore = Math.round((tasksPct + goalsPct + eventsPct) / 3);
  const activeStreak = Math.max(0, ...calGoals.map(g => calculateStreak(g, goalLogs, selectedDate)));

  // ── Deterministic Insights & Daily Brief ─────────────────────────────────────
  const [localDismissedIds, setLocalDismissedIds] = useState<string[]>(() => getActiveDismissedIds());
  const dismissedIds = externalDismissedIds ?? localDismissedIds;

  const insightsDataset: InsightsDataset = {
    calEvents,
    calTasks,
    calGoals,
    goalLogs,
    calWorkouts,
    calMeals,
    alcoholLogs,
    budgetTransactions,
    monthlyBudgetCategories,
    categories,
    budgetCategories,
    accounts,
    nutritionGoals,
    sleepLogs,
    dailyReflections,
  };
  const dailyBrief = getDailyBrief(insightsDataset, { now, dismissedIds });
  const activeTrends = detectCrossDomainTrends(insightsDataset, now).filter(
    t => !dismissedIds.includes(t.id)
  );

  const handleDismissTrend = (id: string) => {
    if (onDismissInsight) {
      onDismissInsight(id);
    } else {
      dismissInsight(id);
      setLocalDismissedIds(getActiveDismissedIds());
    }
  };

  const loadBadgeColors: Record<LoadRating, { text: string; bg: string }> = {
    Light:    { text: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)" },
    Moderate: { text: "#D99B43", bg: "rgba(217, 155, 67, 0.16)" },
    Busy:     { text: "var(--warning)", bg: "var(--warning-tint)" },
  };

  // ── Toggle task & check pop animation ────────────────────────────────────────
  const [poppingId, setPoppingId] = useState<string | null>(null);
  const triggerPop = (id: string) => {
    setPoppingId(id);
    window.setTimeout(() => setPoppingId(prev => (prev === id ? null : prev)), 320);
  };
  const toggleTask = (id: string, occDate?: string) => {
    if (onToggleTask) {
      onToggleTask(id, occDate ?? dKey(selectedDate));
      return;
    }
    triggerPop(`task-${id}`);
    setCalTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t));
  };

  // ── Greeting & Entrance Choreography ─────────────────────────────────────────
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const displayName = username ? username.charAt(0).toUpperCase() + username.slice(1) : "";
  const fullGreeting = displayName ? `${greeting}, ${displayName}` : greeting;

  const [typedCount, setTypedCount] = useState(0);
  const [showCursor, setShowCursor] = useState(true);
  const [animateReady, setAnimateReady] = useState(false);
  const hasFinishedTypingRef = useRef(false);

  useEffect(() => {
    if (!introComplete) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion || hasFinishedTypingRef.current) {
      setTypedCount(fullGreeting.length);
      setShowCursor(false);
      setAnimateReady(true);
      return;
    }

    const readyTimer = window.setTimeout(() => setAnimateReady(true), 80);
    let idx = 0;
    let typeTimer: number | undefined;
    let cursorTimer: number | undefined;

    const typeNext = () => {
      idx += 1;
      setTypedCount(idx);
      if (idx < fullGreeting.length) {
        typeTimer = window.setTimeout(typeNext, 35);
      } else {
        hasFinishedTypingRef.current = true;
        cursorTimer = window.setTimeout(() => setShowCursor(false), 500);
      }
    };

    typeTimer = window.setTimeout(typeNext, 40);


  return () => {
      window.clearTimeout(readyTimer);
      if (typeTimer) window.clearTimeout(typeTimer);
      if (cursorTimer) window.clearTimeout(cursorTimer);
    };
  }, [introComplete, fullGreeting]);

  const [mobileBriefOpen, setMobileBriefOpen] = useState(false);

  const mobileCalLeft = Math.max(0, CAL_TARGET - totCal);
  const mobileWater = hydrationLogs.find(h => h.date === dKey(selectedDate));
  const mobileWaterCups = mobileWater?.cups ?? 0;
  const mobileWaterGoal = mobileWater?.goalCups ?? DEFAULT_HYDRATION_GOAL_CUPS;

  const renderReviewReadyBanners = () => {
    const todayNow = new Date();
    const todayKeyLocal = dKey(todayNow);
    const currentMonthKey = `${todayNow.getFullYear()}-${String(todayNow.getMonth() + 1).padStart(2, "0")}`;
    const currentWeekStart = getWeeklyOverview(insightsDataset, todayNow).startDateStr;

    const isWeeklyDay = isWeeklyReviewDue(todayNow);
    const isMonthlyDay = isMonthlyReviewDue(todayNow);
    if (!isWeeklyDay && !isMonthlyDay) return null;

    const weeklyDone = isReviewCompleted("weekly", currentWeekStart);
    const monthlyDone = isReviewCompleted("monthly", currentMonthKey);

    const handleOpen = (type: "weekly" | "monthly") => {
      if (onOpenReview) onOpenReview(type, todayKeyLocal);
      else onOpenInsights?.(type);
    };

    return (
      <div className="space-y-2">
        {isWeeklyDay && (
          <button
            type="button"
            onClick={() => handleOpen("weekly")}
            className="w-full text-left rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--accent-tint)]/60 p-3.5 flex flex-wrap items-center justify-between gap-3 hover:border-[var(--accent-primary)] transition-colors"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-[var(--accent-tint-fg)]">Weekly Review</p>
                {weeklyDone && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#76ABAE]/18 text-[#76ABAE]">
                    Completed ✓ · View again
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {weeklyDone
                  ? "Review complete for this week — tap anytime today to revisit."
                  : "Your week in review is ready — workouts, nutrition, and budget."}
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white inline-flex items-center gap-1 flex-shrink-0">
              {weeklyDone ? "View Review" : "Start Review"} <ArrowRight size={12} />
            </span>
          </button>
        )}
        {isMonthlyDay && (
          <button
            type="button"
            onClick={() => handleOpen("monthly")}
            className="w-full text-left rounded-xl border border-[#76ABAE]/40 bg-[#76ABAE]/12 p-3.5 flex flex-wrap items-center justify-between gap-3 hover:border-[#76ABAE] transition-colors"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-[#76ABAE]">Monthly Review</p>
                {monthlyDone && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#76ABAE]/20 text-[#76ABAE]">
                    Completed ✓ · View again
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {monthlyDone
                  ? "Monthly closeout complete — tap anytime today to revisit."
                  : "Close out the month with your cash flow, workouts, and nutrition trends."}
              </p>
            </div>
            <span className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--accent-primary)] text-white inline-flex items-center gap-1 flex-shrink-0">
              {monthlyDone ? "View Review" : "Start Monthly Review"} <ArrowRight size={12} />
            </span>
          </button>
        )}
      </div>
    );
  };
  const mobileBriefTeaser = dailyBrief.workoutLoggedToday
    ? "Workout logged today"
    : dailyBrief.workoutWindow
    ? `Workout: ${dailyBrief.workoutWindow.label}`
    : activeTrends[0]?.title ?? `${dailyBrief.loadRating} load · ${dailyScore}% score`;

  const renderSmartActionPills = () => {
    const todayKeyLocal = dKey(new Date());
    const usualMeal = onAddMeals ? getUsualMealSuggestion(calMeals, todayKeyLocal, now) : null;
    const usualWorkout = onStartWorkoutFromTemplate
      ? getUsualWorkoutSuggestion(calWorkouts, workoutTemplates, todayKeyLocal, now)
      : null;
    const slotSuggestions = onAddEvent
      ? getSlotSuggestions({
          calEvents,
          calWorkouts,
          calGoals,
          goalLogs,
          todayStr: todayKeyLocal,
          selectedDate,
        })
      : [];

    const pills: { id: string; label: string; onClick: () => void }[] = [];

    if (usualMeal && !dismissedSmartIds.includes(`meal-${usualMeal.slot}`)) {
      pills.push({
        id: `meal-${usualMeal.slot}`,
        label: `Log Usual ${usualMeal.slotLabel} (${usualMeal.name} · ${usualMeal.totalCalories} kcal)`,
        onClick: () => {
          const timeNow = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
          const created = usualMeal.items.map((it, idx) => ({
            ...it,
            id: `usual-${Date.now()}-${idx}`,
            date: todayKeyLocal,
            time: timeNow,
            mealType: usualMeal.slot,
          }));
          onAddMeals?.(created);
          setSmartUndo({
            label: `Logged ${usualMeal.slotLabel} (${usualMeal.totalCalories} kcal)`,
            onUndo: () => {
              created.forEach(m => onDeleteMeal?.(m.id));
              setSmartUndo(null);
            },
          });
        },
      });
    }

    if (usualWorkout && !dismissedSmartIds.includes(`wo-${todayKeyLocal}`) && !activeWorkout) {
      pills.push({
        id: `wo-${todayKeyLocal}`,
        label: `Start ${usualWorkout.title}`,
        onClick: () => {
          onStartWorkoutFromTemplate?.(
            usualWorkout.template,
            usualWorkout.title,
            usualWorkout.workoutType
          );
        },
      });
    } else if (slotSuggestions[0] && !dismissedSmartIds.includes(slotSuggestions[0].id)) {
      const slot = slotSuggestions[0];
      pills.push({
        id: slot.id,
        label: `Block ${slot.label} for ${slot.title}`,
        onClick: () => {
          const eventId = `slot-${Date.now()}`;
          onAddEvent?.({
            id: eventId,
            title: slot.title,
            startDate: slot.date,
            endDate: slot.date,
            startTime: slot.startTime,
            endTime: slot.endTime,
            allDay: false,
            groupId: "",
            notes: slot.type === "workout" ? "Auto-slotted workout window" : "Auto-slotted flexible goal",
            repeatDays: [],
          });
          setSmartUndo({
            label: `Scheduled ${slot.title} at ${slot.label}`,
            onUndo: () => {
              onDeleteEvent?.(eventId);
              setSmartUndo(null);
            },
          });
        },
      });
    }

    const visiblePills = pills.slice(0, 2);
    if (visiblePills.length === 0 && !smartUndo) return null;

    return (
      <div className="space-y-1.5">
        {smartUndo && (
          <div className="px-3 py-1.5 rounded-lg border border-[#76ABAE]/40 bg-[#76ABAE]/12 flex items-center justify-between gap-2 text-xs text-[var(--text-primary)]">
            <span className="truncate">{smartUndo.label}</span>
            <button
              type="button"
              onClick={smartUndo.onUndo}
              className="font-semibold text-[#76ABAE] hover:underline flex-shrink-0"
            >
              Undo
            </button>
          </div>
        )}
        {visiblePills.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {visiblePills.map(p => (
              <div
                key={p.id}
                className="inline-flex items-center rounded-lg border border-[var(--divider)] bg-[var(--surface)] overflow-hidden text-xs"
              >
                <button
                  type="button"
                  onClick={p.onClick}
                  className="px-2.5 py-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent-tint-fg)] transition-colors text-left"
                >
                  {p.label}
                </button>
                <button
                  type="button"
                  onClick={() => dismissSmartAction(p.id)}
                  aria-label={`Dismiss ${p.label}`}
                  className="px-1.5 py-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] border-l border-[var(--divider)]"
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };


  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* ── Logging-First Mobile Home (< 768px only) ── */}
      <div className="md:hidden space-y-5 pb-4">
        {/* 1. Compact Header & Date Switcher */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                {DS[selectedDate.getDay()]} · {MF[selectedDate.getMonth()].slice(0, 3)} {selectedDate.getDate()}
              </p>
              <h1 className="text-xl font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD] truncate">
                {fullGreeting}
              </h1>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                aria-label="Previous day"
                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-95 transition-transform"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                aria-label="Next day"
                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-95 transition-transform"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* 3-Metric Daily Summary Line (Flat, tabular-nums, zero nested cards) */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 py-2.5 border-y border-[var(--divider)] text-xs tabular-nums">
            <button
              type="button"
              onClick={() => onNavigate?.("nutrition")}
              className="text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <span className="font-semibold text-[var(--text-primary)]">{mobileCalLeft.toLocaleString()}</span> kcal left
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.("goals")}
              className="text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <span className="font-semibold text-[var(--text-primary)]">{completedTasks + completedGoals}/{totalTasks + activeGoals}</span> done
              {overdueTasks.length > 0 && (
                <span className="ml-1.5 text-[11px] font-semibold text-[var(--warning)]">
                  +{overdueTasks.length} overdue
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.("budget")}
              className="text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors privacy-blur"
            >
              <span className="font-semibold text-[var(--text-primary)]">{formatUsdWhole(totalRemaining)}</span> budget left
            </button>
          </div>
        </div>

        {/* Time-Aware Check-In (Morning Sleep / Evening Mood) & Review Ready Banners */}
        {renderReviewReadyBanners()}
        {renderSmartActionPills()}
        {renderTimeAwareCheckIn()}

        {/* 2. Instant One-Tap Water (Other actions live inside the bottom + sheet) */}
        {onUpdateHydration && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-secondary)] tabular-nums">
              Water: <strong className="font-semibold text-[var(--text-primary)]">{mobileWaterCups}/{mobileWaterGoal}</strong> cups
            </span>
            <button
              type="button"
              onClick={() => onUpdateHydration(dKey(selectedDate), mobileWaterCups + 1, mobileWaterGoal)}
              className="btn-secondary min-h-[40px] px-3.5 text-xs flex items-center gap-1.5 active:scale-95 tabular-nums"
            >
              <Droplets size={14} className="text-[#76ABAE]" /> +1 Water
            </button>
          </div>
        )}

        {/* 3. Today's Action List (Compact) */}
        <div className="space-y-4">
          {/* Overdue Triage Block (shown only when overdue.length > 0) */}
          {overdueTasks.length > 0 && (
            <div className="border-t border-[var(--warning)]/25 pt-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--warning)] tabular-nums">
                  Overdue ({overdueTasks.length})
                </p>
                {overdueTasks.length >= 2 && onMoveTasksToToday && (
                  <button
                    type="button"
                    onClick={() => onMoveTasksToToday(overdueTasks.map(t => t.id))}
                    className="text-xs font-semibold text-[var(--accent-tint-fg)] hover:underline"
                  >
                    Move All to Today
                  </button>
                )}
              </div>
              <div className="divide-y divide-[var(--divider)]">
                {overdueTasks.map(t => (
                  <div key={`ov-${t.id}`} className="py-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); toggleTask(t.id, t.dueDate); }}
                      aria-label="Mark overdue task complete"
                      className="min-h-[36px] min-w-[36px] -ml-1.5 flex items-center justify-center flex-shrink-0"
                    >
                      <span className="w-5 h-5 rounded-full border-2 border-[var(--warning)]/60 flex items-center justify-center" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDetail("task", t.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">{t.title}</p>
                      <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--warning-tint)] text-[var(--warning)] tabular-nums mt-0.5">
                        {formatOverdueLabel(t, todayStrKey)}
                      </span>
                    </button>
                    {onMoveTasksToToday && (
                      <button
                        type="button"
                        onClick={() => onMoveTasksToToday([t.id])}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--divider)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] flex-shrink-0"
                      >
                        Today
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDetail("task", t.id)}
                      className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex-shrink-0"
                    >
                      Reschedule
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tasks */}
          <div className="border-t border-[var(--divider)] pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Today's Tasks ({completedTasks}/{totalTasks})
              </p>
              <button
                type="button"
                onClick={() => onModal?.("task")}
                className="text-xs font-semibold text-[#76ABAE] min-h-[32px] px-1"
              >
                + Add
              </button>
            </div>
            {timedTasks.length === 0 && untimedTasks.length === 0 && standaloneDueSubtasks.length === 0 ? (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] py-1">No tasks due today.</p>
            ) : (
              <div className="divide-y divide-[var(--divider)]">
                {[...timedTasks, ...untimedTasks].slice(0, 5).map(t => {
                  const isDone = isTaskCompletedOnDate(t, selectedDateStr);

  return (
                  <div key={t.id} className="py-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); toggleTask(t.id, selectedDateStr); }}
                      aria-label={isDone ? "Mark incomplete" : "Mark complete"}
                      className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center flex-shrink-0"
                    >
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                          isDone
                            ? "bg-[#76ABAE] border-[#76ABAE] text-white"
                            : "border-[#5B6570]/45 dark:border-[#9AA5B1]/45"
                        }`}
                      >
                        {isDone && <Check size={11} strokeWidth={3} />}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDetail("task", t.id)}
                      className="flex-1 min-w-0 text-left py-1"
                    >
                      <p className={`text-sm font-medium truncate ${isDone ? "line-through text-[#5B6570] dark:text-[#9AA5B1]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                        {t.title}
                      </p>
                      {t.dueTime && (
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                          {m2d(t2m(t.dueTime))}
                        </p>
                      )}
                    </button>
                  </div>
                  );
                })}
                {standaloneDueSubtasks.map(entry => (
                  <div key={`msub-${entry.parentTask.id}-${entry.subtask.id}`} className="py-2 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onToggleSubtask?.(entry.parentTask.id, entry.subtask.id);
                      }}
                      aria-label={entry.subtask.done ? "Mark subtask incomplete" : "Mark subtask complete"}
                      className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center flex-shrink-0"
                    >
                      <span
                        className={`w-4 h-4 rounded border-2 flex items-center justify-center transition-colors ${
                          entry.subtask.done
                            ? "bg-[#76ABAE] border-[#76ABAE] text-white"
                            : "border-[#5B6570]/45 dark:border-[#9AA5B1]/45"
                        }`}
                      >
                        {entry.subtask.done && <Check size={10} strokeWidth={3} />}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDetail("task", entry.parentTask.id)}
                      className="flex-1 min-w-0 text-left py-1"
                    >
                      <p className={`text-sm font-medium truncate ${entry.subtask.done ? "line-through text-[#5B6570] dark:text-[#9AA5B1]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                        {entry.subtask.title}
                      </p>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] truncate">
                        From: {entry.parentTask.title}
                      </p>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming Events */}
          {eventsOnDay.length > 0 && (
            <div className="border-t border-[var(--divider)] pt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Schedule ({eventsOnDay.length})
              </p>
              <div className="space-y-1.5">
                {eventsOnDay.slice(0, 3).map(ev => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onDetail("event", ev.id)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex items-center gap-2.5 text-left active:scale-[0.99] transition-transform"
                  >
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: gColor(groups, ev.groupId) }} />
                    <span className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate flex-1">{ev.title}</span>
                    <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums flex-shrink-0">
                      {ev.allDay || !ev.startTime ? "All day" : m2d(t2m(ev.startTime))}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Today's Goals */}
          {todaysGoals.length > 0 && (
            <div className="border-t border-[var(--divider)] pt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Habits & Goals ({completedGoals}/{activeGoals})
              </p>
              <div className="divide-y divide-[var(--divider)]">
                {todaysGoals.map(g => {
                  const done = isGoalDoneOnDate(g, selectedDateStr);

  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGoalLog(g.id, selectedDate)}
                      className="w-full min-h-[48px] py-2 flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
                    >
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                          done ? "bg-[#7B6D8D] border-[#7B6D8D] text-white" : "border-[#5B6570]/45 dark:border-[#9AA5B1]/45"
                        }`}
                      >
                        {done && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span className={`text-sm font-medium flex-1 truncate ${done ? "line-through text-[#5B6570] dark:text-[#9AA5B1]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                        {g.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 4. Collapsible Brief & Insights Accordion */}
        <div className="border border-[var(--divider)] rounded-2xl bg-[#F7F3EC] dark:bg-[#26303D] overflow-hidden">
          <button
            type="button"
            onClick={() => setMobileBriefOpen(o => !o)}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-black/5 dark:active:bg-white/5 transition-colors"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#76ABAE]">
                Brief &amp; Insights
              </p>
              <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate mt-0.5">
                {mobileBriefTeaser}
              </p>
            </div>
            <ChevronDown
              size={16}
              className={`text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0 transition-transform duration-200 ${
                mobileBriefOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {mobileBriefOpen && (
            <div className="px-4 pb-4 pt-2 border-t border-[var(--divider)] space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">Workout Window</p>
                  {dailyBrief.workoutLoggedToday ? (
                    <p className="font-semibold text-[#76ABAE] mt-0.5">Logged today</p>
                  ) : dailyBrief.workoutWindow ? (
                    <>
                      <p className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums mt-0.5">
                        {dailyBrief.workoutWindow.label}
                      </p>
                      {dailyBrief.workoutWindow.reason && (
                        <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                          {dailyBrief.workoutWindow.reason}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="font-semibold text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">Packed today</p>
                  )}
                </div>
                <div>
                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">Lunch Window</p>
                  <p className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums mt-0.5">
                    {dailyBrief.lunchWindow ? dailyBrief.lunchWindow.label : "Tight midday"}
                  </p>
                </div>
              </div>

              {activeTrends.slice(0, 2).map(trend => (
                <div key={trend.id} className="pt-2 border-t border-[var(--divider)]">
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">{trend.title}</p>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">{trend.detail}</p>
                </div>
              ))}

              <button
                type="button"
                onClick={() => (onOpenInsights ? onOpenInsights() : onNavigate?.("insights"))}
                className="w-full min-h-[44px] rounded-xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-xs font-bold text-[#76ABAE] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
              >
                View Full Insights <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Existing Desktop Home Layout (100% unchanged, md+ only) ── */}
      <div className="hidden md:flex md:flex-col md:h-full md:overflow-hidden">

      {/* ── Editorial Header ── */}
      <div
        className={`px-4 md:px-2 pt-6 md:pt-2 pb-5 flex-shrink-0 border-b border-[var(--divider)] ${introComplete ? "animate-cascade" : "opacity-0"}`}
        style={{ animationDelay: "0ms" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
                aria-label="Previous day"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
                aria-label="Next day"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  {DF[selectedDate.getDay()]} · {MF[selectedDate.getMonth()]} {selectedDate.getDate()}
                </p>
                {!isToday(selectedDate) && (
                  <button
                    type="button"
                    onClick={() => setSelectedDate(todayDate())}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#76ABAE]/18 text-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                  >
                    Today
                  </button>
                )}
                {todaysHolidays.map(h => (
                  <span
                    key={h.id}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border"
                    style={{
                      backgroundColor:
                        h.holidayCategory === "federal"
                          ? "rgba(217, 155, 67, 0.16)"
                          : "rgba(118, 171, 174, 0.16)",
                      borderColor:
                        h.holidayCategory === "federal"
                          ? "rgba(217, 155, 67, 0.35)"
                          : "rgba(118, 171, 174, 0.35)",
                      color: h.holidayCategory === "federal" ? "#B87D28" : "#56888B",
                    }}
                  >
                    {h.title}
                  </span>
                ))}
              </div>
              <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD] mt-0.5 min-h-[1.2em]">
                <span>{fullGreeting.slice(0, typedCount)}</span>
                {showCursor && introComplete && (
                  <span
                    aria-hidden="true"
                    className="inline-block w-[2.5px] h-[0.9em] ml-1 align-middle rounded-full bg-[#76ABAE] animate-blink-cursor"
                  />
                )}
              </h1>
            </div>
          </div>

          {/* Unified Daily Score & Streak Pill */}
          <div className="inline-flex items-center rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] divide-x divide-[var(--divider)] overflow-hidden">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#76ABAE]" />
              Daily Score {dailyScore}%
            </span>
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-tint-fg)] tabular-nums">
              <Flame size={13} />
              {activeStreak}d streak
            </span>
          </div>
        </div>
      </div>

      {/* ── Scrollable Dashboard Body ── */}
      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6" style={{ scrollbarWidth: "none" }}>

        {/* ── Dedicated Daily Brief + Live Insights Row ── */}
        <div
          className={`grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)] border-b border-[var(--divider)] ${introComplete ? "animate-cascade" : "opacity-0"}`}
          style={{ animationDelay: "40ms" }}
        >
          {/* A. Daily Brief Section */}
          <div className="lg:col-span-8 py-5 lg:pr-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {dailyBrief.mode === "morning" ? (
                  <Sun size={15} className="text-[#D99B43]" />
                ) : dailyBrief.mode === "midday" ? (
                  <Clock size={15} className="text-[#76ABAE]" />
                ) : (
                  <Moon size={15} className="text-[#7B6D8D]" />
                )}
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  {dailyBrief.mode === "morning"
                    ? "Morning Brief"
                    : dailyBrief.mode === "midday"
                    ? "Midday Check-In"
                    : "Night Brief"}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {dailyBrief.mode !== "night" ? (
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{
                      backgroundColor: loadBadgeColors[dailyBrief.loadRating].bg,
                      color: loadBadgeColors[dailyBrief.loadRating].text,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: loadBadgeColors[dailyBrief.loadRating].text }}
                    />
                    {dailyBrief.loadRating} Load
                  </span>
                ) : (
                  dailyBrief.unfinishedTasks.length > 0 &&
                  onRolloverTasksToTomorrow && (
                    <button
                      type="button"
                      onClick={() => onRolloverTasksToTomorrow(dailyBrief.unfinishedTasks.map(t => t.id))}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                    >
                      Move {dailyBrief.unfinishedTasks.length} task{dailyBrief.unfinishedTasks.length === 1 ? "" : "s"} to tomorrow
                      <ArrowRight size={11} className="text-[#76ABAE]" />
                    </button>
                  )
                )}
              </div>
            </div>

            {dailyBrief.mode === "morning" && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Workout Window</p>
                  {dailyBrief.workoutLoggedToday ? (
                    <p className="text-xs font-semibold text-[#76ABAE] mt-0.5 flex items-center gap-1">
                      <Check size={12} className="flex-shrink-0" />
                      Workout logged today
                    </p>
                  ) : dailyBrief.workoutWindow ? (
                    <>
                      <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums mt-0.5">
                        {dailyBrief.workoutWindow.label}
                      </p>
                      {dailyBrief.workoutWindow.reason && (
                        <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] mt-0.5 truncate" title={dailyBrief.workoutWindow.reason}>
                          {dailyBrief.workoutWindow.reason}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                      Schedule packed today
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Lunch Window</p>
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums mt-0.5">
                    {dailyBrief.lunchWindow ? dailyBrief.lunchWindow.label : "Tight midday"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Fitness Cadence</p>
                  <p className="text-xs font-semibold text-[#76ABAE] tabular-nums mt-0.5">
                    {dailyBrief.workoutStreakDays > 0
                      ? `${dailyBrief.workoutStreakDays}d streak`
                      : dailyBrief.daysSinceLastWorkout !== null
                      ? `${dailyBrief.daysSinceLastWorkout}d since workout`
                      : "Fresh start"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Budget Guardrail</p>
                  <p className="text-xs font-semibold text-[var(--accent-tint-fg)] tabular-nums mt-0.5 truncate">
                    {dailyBrief.budgetAlertText ?? "On budget"}
                  </p>
                </div>
              </div>
            )}

            {dailyBrief.mode === "midday" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                {/* Accomplished */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#76ABAE]">
                    Accomplished
                  </p>
                  <div className="space-y-1 text-xs text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                    <p className="flex items-center gap-1.5">
                      <Check size={12} className="text-[#76ABAE] flex-shrink-0" />
                      <span>
                        {dailyBrief.middaySummary.accomplished.tasksDone} task{dailyBrief.middaySummary.accomplished.tasksDone === 1 ? "" : "s"} · {dailyBrief.middaySummary.accomplished.habitsDone} habit{dailyBrief.middaySummary.accomplished.habitsDone === 1 ? "" : "s"}
                      </span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Check size={12} className="text-[#76ABAE] flex-shrink-0" />
                      <span>
                        {dailyBrief.middaySummary.accomplished.workoutsLogged} workout{dailyBrief.middaySummary.accomplished.workoutsLogged === 1 ? "" : "s"} · {dailyBrief.middaySummary.accomplished.proteinLogged}g protein · {dailyBrief.middaySummary.accomplished.caloriesLogged} cal
                      </span>
                    </p>
                  </div>
                </div>

                {/* Still Left Today */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Still Left Today
                  </p>
                  <div className="space-y-1 text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                    <p className="truncate">
                      {dailyBrief.middaySummary.remaining.tasksOpen} open task{dailyBrief.middaySummary.remaining.tasksOpen === 1 ? "" : "s"} · {dailyBrief.middaySummary.remaining.habitsLeft} habit{dailyBrief.middaySummary.remaining.habitsLeft === 1 ? "" : "s"} · {dailyBrief.middaySummary.remaining.proteinLeft}g protein / {dailyBrief.middaySummary.remaining.caloriesLeft} cal left
                    </p>
                    {dailyBrief.workoutLoggedToday ? (
                      <p className="flex items-center gap-1.5 text-[#76ABAE] font-medium">
                        <Check size={12} className="flex-shrink-0" />
                        Workout logged today
                      </p>
                    ) : dailyBrief.middaySummary.remaining.openWorkoutWindow ? (
                      <div className="space-y-0.5">
                        <p className="truncate text-[#303841] dark:text-[#EFE8DD] font-medium">
                          Workout window: {dailyBrief.middaySummary.remaining.openWorkoutWindow.label}
                        </p>
                        {dailyBrief.middaySummary.remaining.openWorkoutWindow.reason && (
                          <p className="truncate text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">
                            {dailyBrief.middaySummary.remaining.openWorkoutWindow.reason}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="truncate text-[#303841] dark:text-[#EFE8DD] font-medium">
                        {dailyBrief.middaySummary.remaining.nextEventLabel
                          ? `Next: ${dailyBrief.middaySummary.remaining.nextEventLabel}`
                          : "Schedule packed for the rest of today"}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {dailyBrief.mode === "night" && (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Tasks</p>
                    <p className="text-sm font-bold tabular-nums text-[#76ABAE]">
                      {dailyBrief.scorecard.tasksDone}/{dailyBrief.scorecard.tasksTotal}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Habits</p>
                    <p className="text-sm font-bold tabular-nums text-[#7B6D8D]">
                      {dailyBrief.scorecard.habitsDone}/{dailyBrief.scorecard.habitsTotal}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Spent Today</p>
                    <p className="text-sm font-bold tabular-nums text-[var(--accent-tint-fg)]">
                      {formatUsdWhole(dailyBrief.scorecard.spentToday)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Nutrition</p>
                    <p className="text-sm font-bold tabular-nums text-[#5B8DEF]">
                      {dailyBrief.scorecard.proteinToday}g / {dailyBrief.scorecard.caloriesToday} cal
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  <span>
                    Tomorrow:{" "}
                    <strong className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      {dailyBrief.tomorrowLoadRating}
                    </strong>
                    {dailyBrief.tomorrowFirstEventLabel
                      ? ` · First event ${dailyBrief.tomorrowFirstEventLabel}`
                      : " · Open morning"}
                  </span>
                  {dailyBrief.unfinishedTasks.length > 0 && (
                    <span className="truncate max-w-full">
                      Open: {dailyBrief.unfinishedTasks.slice(0, 2).map(t => t.title).join(", ")}
                      {dailyBrief.unfinishedTasks.length > 2 ? ` +${dailyBrief.unfinishedTasks.length - 2}` : ""}
                    </span>
                  )}
                </div>

                {/* Minimal Health Hub Link */}
                {onNavigate && (
                  <div className="pt-2 border-t border-[var(--divider)] flex items-center justify-between gap-2">
                    <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      Sleep &amp; mood check-in lives in Health
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate("nutrition")}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#76ABAE] hover:underline whitespace-nowrap"
                    >
                      Log today&apos;s sleep &amp; mood <ArrowRight size={12} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* B. Live Insights Section (Compact) */}
          <div className="lg:col-span-4 py-5 lg:pl-7 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CompassStarLogo variant="outline" size={16} strokeWidth={1.8} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Insights
                </p>
              </div>
              {onOpenInsights && (
                <button
                  type="button"
                  onClick={() => onOpenInsights?.()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#76ABAE] hover:underline active:scale-[0.97] transition-all"
                >
                  View all <ArrowRight size={12} />
                </button>
              )}
            </div>

            {activeTrends.length > 0 ? (
              <div className="divide-y divide-[var(--divider)]">
                {activeTrends.slice(0, 2).map(trend => (
                  <div key={trend.id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] leading-snug">
                        {trend.title}
                      </p>
                      <span className="inline-block text-[10px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">
                        {trend.metricBadge}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismissTrend(trend.id)}
                      title="Dismiss for 14 days"
                      aria-label={`Dismiss ${trend.title}`}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:bg-[#F7F3EC] dark:hover:bg-[#26303D] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all flex-shrink-0"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] leading-relaxed">
                Tracking daily patterns—check Insights for weekly reviews
              </p>
            )}
          </div>
        </div>

        {/* ── Calm 2-Column Fluid Editorial Grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)]">

          {/* ── Left Primary Pane: Your Day (Schedule + Tasks + Momentum & Habits) ── */}
          <div className="lg:col-span-7 xl:col-span-8 lg:pr-8 divide-y divide-[var(--divider)]">
            {renderReviewReadyBanners() && (
              <div className="pt-4 pb-2">{renderReviewReadyBanners()}</div>
            )}
            {renderSmartActionPills() && (
              <div className="pt-2 pb-1">{renderSmartActionPills()}</div>
            )}
            {renderTimeAwareCheckIn() && (
              <div className="pt-4 pb-2">{renderTimeAwareCheckIn()}</div>
            )}

          {/* ── Section A: Up Next & Today's Highlights ── */}
          <div
            className={`py-6 space-y-7 ${introComplete ? "animate-cascade" : "opacity-0"}`}
            style={{ animationDelay: "80ms" }}
          >

            {/* Up Next Timeline */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Calendar size={16} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Up Next
                  </p>
                </div>
                {upcoming.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onModal?.("event")}
                    className="text-xs font-semibold text-[#76ABAE] hover:underline"
                  >
                    + Add
                  </button>
                )}
              </div>

              {upcoming.length > 0 ? (
                <div className="relative pl-5 space-y-4">
                  <div className="absolute left-[5px] top-2 bottom-2 w-px bg-[var(--divider)]" />
                  {upcoming.slice(0, 4).map(item => (
                    <div
                      key={`${item.type}-${item.id}`}
                      onClick={() => onDetail(item.type === "event" ? "event" : item.type === "workout" ? "workout" : "task", item.id)}
                      className="relative group flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <span
                        className="absolute -left-5 top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-[#EFE8DD] dark:ring-[#1B222C]"
                        style={{ backgroundColor: item.id === nextItem?.id ? "#76ABAE" : item.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5 flex items-center gap-1 truncate">
                          <span>
                            {item.allDay ? "All day" : `${m2d(item.startMin)} – ${m2d(item.endMin)}`}
                          </span>
                          {item.location && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              · <MapPin size={10} className="inline flex-shrink-0" /> {item.location}
                            </span>
                          )}
                        </p>
                      </div>
                      <span className="text-xs text-[var(--text-secondary)] capitalize flex-shrink-0">
                        {item.type}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-3 flex flex-col items-start gap-3">
                  <p className="text-sm text-[#5B6570] dark:text-[#9AA5B1]">Nothing scheduled next on your timeline.</p>
                  <button
                    type="button"
                    onClick={() => onModal?.("event")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                  >
                    <Plus size={13} className="text-[#76ABAE]" /> Schedule Event
                  </button>
                </div>
              )}
            </div>

            {/* Today's Highlights */}
            <div className="pt-6 border-t border-[var(--divider)]">
              <div className="flex items-center gap-2 mb-3">
                <Check size={16} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Today's Highlights
                </p>
              </div>

              {(remainingTasks.length === 0 && standaloneDueSubtasks.filter(e => !e.subtask.done).length === 0 && remainingEvents.length === 0 && remainingWorkouts.length === 0 && remainingGoals.length === 0) ? (
                <div className="py-4 flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#76ABAE]/18 flex items-center justify-center">
                    <Check size={13} className="text-[#76ABAE]" />
                  </span>
                  <p className="text-sm font-medium text-[#76ABAE]">All caught up for today</p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--divider)]">
                  {/* Remaining tasks */}
                  {remainingTasks.map(t => (
                    <div key={t.id} onClick={() => onDetail("task", t.id)}
                      className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group">
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); toggleTask(t.id, dKey(selectedDate)); }}
                        className={`w-4 h-4 rounded-full border-2 border-[#76ABAE] flex items-center justify-center flex-shrink-0 active:scale-[0.97] transition-all duration-150 ${poppingId === `task-${t.id}` ? "animate-check-pop" : ""}`}
                        style={{ backgroundColor: isTaskCompletedOnDate(t, dKey(selectedDate)) ? "#76ABAE" : "transparent" }}>
                        {isTaskCompletedOnDate(t, dKey(selectedDate)) && <Check size={10} className="text-white" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate"
                          style={{ textDecoration: isTaskCompletedOnDate(t, dKey(selectedDate)) ? "line-through" : "none" }}>{t.title}</p>
                      </div>
                      <SubtaskBadge subtasks={t.subtasks} accentColor="#76ABAE" />
                      {!t.done && !t.dueTime && onTimeBlockTask && (
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); setTimeBlockTaskTarget(t); }}
                          title="Time-block task"
                          className="p-1.5 rounded-full text-[#76ABAE] hover:bg-[#76ABAE]/15 flex-shrink-0"
                        >
                          <Clock size={12} />
                        </button>
                      )}
                      {!t.done && onStartFocus && (
                        <button
                          type="button"
                          onClick={e => { e.stopPropagation(); onStartFocus({ kind: "task", id: t.id, title: t.title }); }}
                          title="Start Focus Timer"
                          className="p-1.5 rounded-lg text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] flex-shrink-0"
                        >
                          <Timer size={12} />
                        </button>
                      )}
                      {t.groupId && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: `${gColor(groups, t.groupId)}1F`, color: gColor(groups, t.groupId) }}>
                          {gName(groups, t.groupId)}
                        </span>
                      )}
                    </div>
                  ))}

                  {/* Remaining standalone due subtasks */}
                  {standaloneDueSubtasks.filter(e => !e.subtask.done).map(entry => (
                    <div
                      key={`dsub-${entry.parentTask.id}-${entry.subtask.id}`}
                      onClick={() => onDetail("task", entry.parentTask.id)}
                      className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group"
                    >
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onToggleSubtask?.(entry.parentTask.id, entry.subtask.id);
                        }}
                        aria-label={`Toggle subtask ${entry.subtask.title}`}
                        className="w-4 h-4 rounded border-2 border-[#76ABAE] flex items-center justify-center flex-shrink-0 active:scale-[0.97] transition-all duration-150"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">
                          {entry.subtask.title}
                        </p>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] truncate">
                          From: {entry.parentTask.title}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Remaining events */}
                  {remainingEvents.map(e => (
                    <div key={e.id} onClick={() => onDetail("event", e.id)}
                      className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group">
                      <span className="w-4 h-4 rounded-full bg-[#76ABAE]/18 flex items-center justify-center flex-shrink-0">
                        <Check size={10} className="text-[#76ABAE]" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">{e.title}</p>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums flex items-center gap-1 truncate">
                          <span>
                            {e.allDay || !e.startTime ? "All day" : `${m2d(t2m(e.startTime))} – ${m2d(t2m(e.endTime))}`}
                          </span>
                          {e.location && (
                            <span className="inline-flex items-center gap-0.5 truncate">
                              · <MapPin size={10} className="inline flex-shrink-0" /> {e.location}
                            </span>
                          )}
                        </p>
                      </div>
                      {e.groupId && gName(groups, e.groupId) !== "None" && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: `${gColor(groups, e.groupId)}1F`, color: gColor(groups, e.groupId) }}>
                          {gName(groups, e.groupId)}
                        </span>
                      )}
                    </div>
                  ))}

                  {/* Remaining workouts */}
                  {remainingWorkouts.map(w => (
                    <div key={w.id} onClick={() => onDetail("workout", w.id)}
                      className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group">
                      <span className="w-4 h-4 rounded-full bg-[var(--accent-tint)] flex items-center justify-center flex-shrink-0">
                        <Dumbbell size={10} className="text-[var(--accent-tint-fg)]" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[var(--accent-tint-fg)] transition-colors truncate">{w.name}</p>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                          {m2d(t2m(w.startTime))} – {m2d(t2m(w.endTime))}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Remaining goals */}
                  {remainingGoals.map(g => (
                    <div key={g.id} onClick={() => onDetail("goal", g.id)}
                      className="w-full flex items-center gap-3 py-3 text-left cursor-pointer group">
                      <button
                        type="button"
                        aria-label={`Complete ${g.title}`}
                        onClick={e => { e.stopPropagation(); triggerPop(`hl-goal-${g.id}`); toggleGoalLog(g.id, selectedDate); }}
                        className={`w-4 h-4 rounded-full border-2 border-[#76ABAE] flex items-center justify-center flex-shrink-0 active:scale-[0.97] transition-all duration-150 ${poppingId === `hl-goal-${g.id}` ? "animate-check-pop" : ""}`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#76ABAE]/40" />
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">{g.title}</p>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                          {g.amount} {g.unit} · {g.days.map(d => DS[d]).join(", ")}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── Section B: Daily Momentum & Habit Streaks ── */}
          <div
            className={`py-6 space-y-7 ${introComplete ? "animate-cascade" : "opacity-0"}`}
            style={{ animationDelay: "160ms" }}
          >

            {/* Metric Rings */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Target size={16} className="text-[#7B6D8D]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Daily Momentum
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <ProgressRing
                  pct={tasksPct}
                  color="#76ABAE"
                  label="Tasks"
                  subtitle={`${completedTasks}/${totalTasks}`}
                  icon={Check}
                  animateReady={animateReady}
                  onClick={() => totalTasks === 0 ? onModal?.("task") : onNavigate?.("calendar")}
                />
                <ProgressRing
                  pct={goalsPct}
                  color="#7B6D8D"
                  label="Goals"
                  subtitle={`${completedGoals}/${activeGoals}`}
                  icon={Target}
                  animateReady={animateReady}
                  onClick={() => activeGoals === 0 ? onModal?.("goal") : onNavigate?.("goals")}
                />
                <ProgressRing
                  pct={eventsPct}
                  color="#4D6D82"
                  label="Events"
                  subtitle={`${passedEvents}/${eventCount}`}
                  icon={Calendar}
                  animateReady={animateReady}
                  onClick={() => eventCount === 0 ? onModal?.("event") : onNavigate?.("calendar")}
                />
              </div>
            </div>

            {/* Habit Streaks */}
            <div className="pt-6 border-t border-[var(--divider)]">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Flame size={16} className="text-[#5B8DEF]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Habit Streaks
                  </p>
                </div>
                {todayGoalsWithStreak.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onModal?.("goal")}
                    className="text-xs font-semibold text-[#76ABAE] hover:underline"
                  >
                    + Add
                  </button>
                )}
              </div>

              {todayGoalsWithStreak.length === 0 ? (
                <div className="py-3 flex flex-col items-start gap-3">
                  <p className="text-sm text-[#5B6570] dark:text-[#9AA5B1]">No daily goals scheduled for today.</p>
                  <button
                    type="button"
                    onClick={() => onModal?.("goal")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                  >
                    <Plus size={13} className="text-[#76ABAE]" /> Add Daily Goal
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[var(--divider)]">
                  {todayGoalsWithStreak.map(({ goal, streak }) => {
                    const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dKey(selectedDate));

  return (
                      <div key={goal.id} onClick={() => onDetail("goal", goal.id)}
                        className="flex items-center justify-between gap-3 py-3 cursor-pointer group"
                        style={{ opacity: logged ? 0.7 : 1 }}>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: logged ? "#76ABAE" : "#7B6D8D" }} />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] truncate group-hover:text-[#76ABAE] transition-colors"
                              style={{ textDecoration: logged ? "line-through" : "none" }}>{goal.title}</p>
                            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                              {goal.amount} {goal.unit}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {isFlexibleWeeklyGoal(goal) && onStartFocus && (
                            <button
                              type="button"
                              onClick={e => { e.stopPropagation(); onStartFocus({ kind: "goal", id: goal.id, title: goal.title }); }}
                              title="Start Focus Timer"
                              className="w-7 h-7 rounded-lg flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:opacity-90"
                            >
                              <Timer size={12} />
                            </button>
                          )}
                          {isFlexibleWeeklyGoal(goal) && (() => {
                            const fp = getFlexibleWeeklyProgress(goal, goalLogs, selectedDate);

  return (
                              <span
                                className="inline-flex items-center text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full border"
                                style={{
                                  backgroundColor: fp.isMet ? "rgba(118,171,174,0.18)" : "var(--pill-bg)",
                                  borderColor: fp.isMet ? "#76ABAE" : "var(--divider)",
                                  color: fp.isMet ? "#76ABAE" : "#5B6570",
                                }}
                              >
                                {fp.completed}/{fp.target} this wk
                              </span>
                            );
                          })()}
                          {streak > 0 && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B8DEF]">
                              <Flame size={11} /> {streak}{isFlexibleWeeklyGoal(goal) ? " wk" : "d"}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={logged ? `Uncheck ${goal.title}` : `Complete ${goal.title}`}
                            onClick={e => { e.stopPropagation(); triggerPop(`habit-${goal.id}`); toggleGoalLog(goal.id, selectedDate); }}
                            className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all duration-150 active:scale-[0.97] ${poppingId === `habit-${goal.id}` ? "animate-check-pop" : ""}`}
                            style={{ borderColor: "#76ABAE", backgroundColor: logged ? "#76ABAE" : "transparent" }}>
                            {logged ? <Check size={12} className="text-white" /> : <span className="w-2 h-2 rounded-full bg-[#76ABAE]/40" />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          </div>{/* /Left Primary Pane */}

          {/* ── Right Secondary Pane: Vitals at a Glance (Fitness, Nutrition, Hydration & Budget) ── */}
          <div
            className={`lg:col-span-5 xl:col-span-4 py-6 lg:pl-8 space-y-7 ${introComplete ? "animate-cascade" : "opacity-0"}`}
            style={{ animationDelay: "240ms" }}
          >

            {/* Fitness & Nutrition */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Dumbbell size={16} className="text-[var(--accent-tint-fg)]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Fitness & Nutrition
                </p>
              </div>

              {/* Action Pills */}
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => onModal?.("meal")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                >
                  <Plus size={13} className="text-[#5B8DEF]" /> Log Meal
                </button>
                <button
                  type="button"
                  onClick={() => activeWorkout ? onNavigate?.("fitness") : onModal?.("startWorkout")}
                  className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs active:scale-[0.97]"
                >
                  <Play size={12} fill="currentColor" /> {activeWorkout ? "Resume Workout" : "Start Workout"}
                </button>
              </div>

              {/* Active or logged workout status */}
              {(activeWorkout || todaysWorkout) && (
                <div className="mb-4 pb-3 border-b border-[var(--divider)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] truncate">
                      {activeWorkout ? activeWorkout.name : workoutsOnDay[0].name}
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                      {activeWorkout
                        ? activeWorkout.workoutType === "cardio"
                          ? `In progress · ${activeWorkout.cardio?.activity || "Cardio"}`
                          : activeWorkout.workoutType === "stretch"
                          ? `In progress · ${activeWorkout.stretches?.length ?? 0} stretches`
                          : activeWorkout.workoutType === "sport"
                          ? `In progress · ${activeWorkout.sport?.sport || "Sport"}`
                          : `In progress · ${activeWorkout.exercises.length} exercises`
                        : `${m2d(t2m(workoutsOnDay[0].startTime))} – ${m2d(t2m(workoutsOnDay[0].endTime))}`}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] flex-shrink-0">
                    {activeWorkout ? "Live" : "Done"}
                  </span>
                </div>
              )}

              {/* Nutrition bars */}
              <div className="space-y-3.5">
                <div>
                  <MacroBar label="Calories" value={totCal} target={CAL_TARGET} color="#3B6FD8" animateReady={animateReady} />
                  {alcoholCalToday > 0 && (
                    <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-1">
                      incl. {alcoholCalToday.toLocaleString()} kcal from alcohol
                    </p>
                  )}
                </div>
                <MacroBar label="Protein"  value={totPro}  target={PRO_TARGET}  color="#5B8DEF" animateReady={animateReady} />
                <MacroBar label="Carbs"    value={totCarb} target={CARB_TARGET} color="#D99B43" animateReady={animateReady} />
                <MacroBar label="Fat"      value={totFat}  target={FAT_TARGET}  color="#76ABAE" animateReady={animateReady} />
              </div>

              {/* Compact Hydration Pill */}
              {onUpdateHydration && (() => {
                const dateKey = dKey(selectedDate);
                const hGoal = nutritionGoals.hydrationGoalCups ?? DEFAULT_HYDRATION_GOAL_CUPS;
                const hCups = hydrationLogs.find(h => h.date === dateKey)?.cups ?? 0;

  return (
                  <div className="mt-4 pt-3 border-t border-[var(--divider)] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                      <Droplets size={13} className="text-[#76ABAE]" />
                      Water: {hCups} / {hGoal} cups
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdateHydration(dateKey, Math.max(0, hCups - 1), hGoal)}
                        className="w-6 h-6 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-[0.94]"
                        aria-label="Decrease water cups"
                      >
                        <Minus size={10} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdateHydration(dateKey, hCups + 1, hGoal)}
                        className="px-2 h-6 rounded-full text-[10px] font-bold bg-[#76ABAE]/18 border border-[#76ABAE]/40 text-[#76ABAE] active:scale-[0.94]"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Budget This Month */}
            <div className="pt-6 border-t border-[var(--divider)]">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Wallet size={16} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Budget This Month
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate?.("budget")}
                  className="text-xs font-semibold text-[#76ABAE] hover:underline"
                >
                  Open
                </button>
              </div>

              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-3 pb-4 border-b border-[var(--divider)]">
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Budget</p>
                  <p className="font-bold tabular-nums text-[#76ABAE] text-base mt-0.5 privacy-blur">{formatUsdWhole(totalBudget)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Spent</p>
                  <p className="font-bold tabular-nums text-[var(--accent-tint-fg)] text-base mt-0.5 privacy-blur">{formatUsdWhole(totalSpent)}</p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Left</p>
                  <p className={`font-bold tabular-nums text-base mt-0.5 privacy-blur ${totalRemaining >= 0 ? "text-[var(--text-primary)]" : "text-[var(--warning)]"}`}>
                    {formatUsdWhole(totalRemaining)}
                  </p>
                </div>
              </div>

              {/* Category Breakdown */}
              {activeBudgetCategories.length === 0 ? (
                <div className="pt-4 flex flex-col items-start gap-3">
                  <p className="text-sm text-[#5B6570] dark:text-[#9AA5B1]">No budget categories configured yet.</p>
                  <button
                    type="button"
                    onClick={() => onNavigate?.("budget")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all duration-150"
                  >
                    Set Up Budget <ArrowRight size={13} className="text-[#76ABAE]" />
                  </button>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onNavigate?.("budget")}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onNavigate?.("budget");
                    }
                  }}
                  className="divide-y divide-[var(--divider)] cursor-pointer group"
                >
                  {topCategories.map(cat => (
                    <div key={cat.id} className="py-3">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                          <span className="text-[#303841] dark:text-[#EFE8DD] text-xs font-semibold truncate">{cat.name}</span>
                        </div>
                        <span className={`text-xs font-semibold tabular-nums flex-shrink-0 privacy-blur ${cat.isOver ? "text-[var(--warning)]" : "text-[var(--text-secondary)]"}`}>
                          {formatUsdWhole(cat.spent)} / {formatUsdWhole(cat.monthlyCap)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                        <div
                          className="h-1.5 rounded-full"
                          style={{
                            width: animateReady ? `${cat.percent}%` : "0%",
                            backgroundColor: cat.isOver ? "var(--warning)" : cat.color,
                            transition: "width 750ms cubic-bezier(0.22, 1, 0.36, 1)",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {categorySpending.length > topCategories.length && (
                    <div className="pt-2.5 flex items-center justify-between text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] group-hover:text-[#76ABAE] transition-colors">
                      <span>+{categorySpending.length - topCategories.length} more categories</span>
                      <span className="inline-flex items-center gap-1">
                        View all <ArrowRight size={11} />
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

          </div>
        </div>
      </div>
      </div>

      {timeBlockTaskTarget && onTimeBlockTask && (
        <TimeBlockPopover
          task={timeBlockTaskTarget}
          dateStr={dKey(selectedDate)}
          calEvents={calEvents}
          onConfirm={(dueTime, durationMinutes) =>
            onTimeBlockTask(timeBlockTaskTarget.id, dueTime, durationMinutes)
          }
          onClose={() => setTimeBlockTaskTarget(null)}
        />
      )}
    </div>
  );
}
