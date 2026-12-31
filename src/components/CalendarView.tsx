import { useState, useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings,
  Calendar as CalendarIcon,
  Check,
  Clock,
  Dumbbell,
  Layers,
  MapPin,
  RefreshCw,
  Upload,
  Trash2,
  Timer,
  CreditCard,
  Target,
  PanelRightClose,
  PanelRightOpen,
} from "lucide-react";
import type { ExternalCalendarFeed } from "../lib/icsParser";
import { TimeBlockPopover } from "./TimeBlockPopover";
import type { FocusSessionTarget } from "./FocusTimerBar";
import type { Account, BudgetTransaction } from "./BudgetView";
import type {
  CalEvent,
  CalGoal,
  CalTask,
  CalWorkout,
  DetailKind,
  GoalLog,
  Group,
  ModalKind,
} from "../app/App";
import {
  addDays,
  dKey,
  DF,
  DS,
  gColor,
  gName,
  goalApplies,
  isFlexibleWeeklyGoal,
  isToday,
  m2d,
  MF,
  nextOccurrenceDate,
  subtaskStats,
  t2m,
  taskApplies,
  todayDate,
  upcomingLabel,
} from "../app/App";
import {
  expandEventsForRange,
  getNextOccurrenceDateForEvent,
  getSubtasksDueOnDate,
  isTaskCompletedOnDate,
  type ExpandedCalEvent,
} from "../lib/recurrence";
import { getStatementForDueMonth, type CreditStatementStatus } from "../lib/creditStatements";
import { getUSHolidaysForRange } from "../lib/usHolidays";
import { getReviewEventsForRange } from "../lib/reviewEvents";
import { getDailyNutritionTotals, type AlcoholLog } from "../lib/nutritionEngine";
import { formatUsdExact } from "./BudgetView";
import type { CalMeal } from "../app/App";
import { ModalPortal } from "./ModalPortal";
import { partitionPendingTasks, formatOverdueLabel } from "../lib/taskUtils";

export type CalendarViewMode = "day" | "week" | "month";

export interface CalendarViewProps {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calEvents: CalEvent[];
  calTasks: CalTask[];
  calWorkouts: CalWorkout[];
  groups: Group[];
  onToggleTask: (taskId: string, occurrenceDate?: string) => void;
  onToggleSubtask?: (taskId: string, subtaskId: string) => void;
  onOpenDetail: (kind: DetailKind, id: string) => void;
  onOpenReview?: (type: "weekly" | "monthly", targetDate?: string) => void;
  showReviewEvents?: boolean;
  reviewEventTime?: string;
  onModal: (m: ModalKind) => void;
  externalCalendarFeeds?: ExternalCalendarFeed[];
  onAddExternalFeed?: (feed: ExternalCalendarFeed) => void;
  onDeleteExternalFeed?: (id: string) => void;
  onSyncExternalFeeds?: () => void;
  onUploadIcsFile?: (label: string, color: string, rawText: string) => void;
  syncingExternal?: boolean;
  onTimeBlockTask?: (taskId: string, dueTime: string, durationMinutes: number) => void;
  onMoveTasksToToday?: (taskIds: string[]) => void;
  onStartFocus?: (target: FocusSessionTarget) => void;
  showUSHolidays?: boolean;
  onToggleUSHolidays?: (next: boolean) => void;
  includeHolidayObservances?: boolean;
  onToggleHolidayObservances?: (next: boolean) => void;
  calGoals?: CalGoal[];
  goalLogs?: GoalLog[];
  onToggleGoalLog?: (goalId: string, date: Date) => void;
  accounts?: Account[];
  budgetTransactions?: BudgetTransaction[];
  onOpenBudget?: () => void;
  calMeals?: CalMeal[];
  alcoholLogs?: AlcoholLog[];
  onOpenHealth?: () => void;
  initialSection?: "schedule" | "goals";
  goalsContent?: React.ReactNode;
}

type WorkloadLevel = "light" | "moderate" | "busy" | null;

interface DayWorkload {
  level: WorkloadLevel;
  label: "Light" | "Moderate" | "Busy" | null;
  color: string | null;
  totalEvents: number;
  totalTasks: number;
  totalHours: number;
}

interface TimelineEntry {
  id: string;
  title: string;
  startMin: number;
  endMin: number;
  type: "event" | "task" | "workout";
  color: string;
  done?: boolean;
  subtitle?: string;
  location?: string;
  isExternal?: boolean;
  externalLabel?: string;
}

interface LaidOutEntry extends TimelineEntry {
  col: number;
  totalCols: number;
}

type UpcomingRow = {
  key: string;
  kind: "event" | "task";
  date: Date;
  title: string;
  timeLabel?: string;
  color: string;
  id: string;
};

const SHOW_WORKOUTS_STORAGE_KEY = "osp_cal_show_workouts";
const TL_START = 0;
const TL_END = 24 * 60;
const TL_HEIGHT = TL_END - TL_START; // 1px per minute = 1440px

function getDayWorkload(
  d: Date,
  calEvents: CalEvent[],
  calTasks: CalTask[],
  preExpandedEvents?: ExpandedCalEvent[]
): DayWorkload {
  const dayStr = dKey(d);
  const events = preExpandedEvents ?? expandEventsForRange(calEvents, dayStr, dayStr);
  const tasks = calTasks.filter(t => taskApplies(t, d));

  let totalMinutes = 0;
  let countedEvents = 0;
  events.forEach(e => {
    // Exclude virtual US holidays & linked review events from workload/busyness completely
    if (e.isHoliday || e.linkedReview) return;
    countedEvents++;
    // User-created all-day events count toward busyness (full-day 8h weight)
    if (e.allDay || !e.startTime) {
      totalMinutes += 480;
      return;
    }
    const startMin = t2m(e.startTime);
    const endMin = t2m(e.endTime);
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin)) return;
    if (endMin > startMin) totalMinutes += endMin - startMin;
    else if (endMin === startMin) totalMinutes += 60;
  });
  tasks.forEach(t => {
    if (t.dueTime) totalMinutes += 30;
  });

  const totalHours = totalMinutes / 60;
  let level: WorkloadLevel = null;
  if (totalHours === 0) level = null;
  else if (totalHours <= 2) level = "light";
  else if (totalHours <= 6) level = "moderate";
  else level = "busy";

  const label =
    level === "light" ? "Light" : level === "moderate" ? "Moderate" : level === "busy" ? "Busy" : null;
  const color =
    level === "light" ? "#76ABAE" : level === "moderate" ? "#D99B43" : level === "busy" ? "var(--warning)" : null;

  return {
    level,
    label,
    color,
    totalEvents: countedEvents,
    totalTasks: tasks.length,
    totalHours,
  };
}

function layoutTimelineEntries(items: TimelineEntry[]): LaidOutEntry[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin);
  const res: LaidOutEntry[] = sorted.map(x => ({ ...x, col: 0, totalCols: 1 }));
  const colEnds: number[] = [];
  for (const r of res) {
    let placed = false;
    for (let c = 0; c < colEnds.length; c++) {
      if (colEnds[c] <= r.startMin) {
        r.col = c;
        colEnds[c] = r.endMin;
        placed = true;
        break;
      }
    }
    if (!placed) {
      r.col = colEnds.length;
      colEnds.push(r.endMin);
    }
  }
  for (const r of res) {
    const mx = res.reduce(
      (m, q) => (q !== r && q.startMin < r.endMin && q.endMin > r.startMin ? Math.max(m, q.col + 1) : m),
      r.col + 1
    );
    r.totalCols = mx;
  }
  return res;
}

function getWeekDays(anchor: Date): Date[] {
  const start = addDays(anchor, -anchor.getDay());
  start.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

function formatWeekTitle(weekDays: Date[]): string {
  const first = weekDays[0];
  const last = weekDays[6];
  const m1 = MF[first.getMonth()].slice(0, 3);
  const m2 = MF[last.getMonth()].slice(0, 3);
  if (first.getFullYear() !== last.getFullYear()) {
    return `${m1} ${first.getDate()}, ${first.getFullYear()} – ${m2} ${last.getDate()}, ${last.getFullYear()}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${m1} ${first.getDate()} – ${m2} ${last.getDate()}, ${last.getFullYear()}`;
  }
  return `${m1} ${first.getDate()} – ${last.getDate()}, ${first.getFullYear()}`;
}

export function CalendarView({
  selectedDate,
  setSelectedDate,
  calEvents,
  calTasks,
  calWorkouts,
  groups,
  onToggleTask,
  onToggleSubtask,
  onOpenDetail,
  onOpenReview,
  showReviewEvents = true,
  reviewEventTime = "",
  onModal,
  externalCalendarFeeds = [],
  onAddExternalFeed,
  onDeleteExternalFeed,
  onSyncExternalFeeds,
  onUploadIcsFile,
  syncingExternal = false,
  onTimeBlockTask,
  onMoveTasksToToday,
  onStartFocus,
  showUSHolidays = true,
  onToggleUSHolidays,
  includeHolidayObservances = true,
  onToggleHolidayObservances,
  calGoals = [],
  goalLogs = [],
  onToggleGoalLog,
  accounts = [],
  budgetTransactions = [],
  onOpenBudget,
  calMeals = [],
  alcoholLogs = [],
  onOpenHealth,
  initialSection = "schedule",
  goalsContent,
}: CalendarViewProps) {
  const [section, setSection] = useState<"schedule" | "goals">(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [upcomingOpen, setUpcomingOpen] = useState(true);
  const [overdueExpanded, setOverdueExpanded] = useState<boolean | null>(null);
  const [selectedMealSlot, setSelectedMealSlot] = useState<"breakfast" | "lunch" | "dinner" | "snack" | null>(null);
  const showEventsLayer = true;
  const showGoalsLayer = true;
  const showWorkoutsLayer = true;
  const showBillsLayer = true;

  const getGoalsForDate = (d: Date, key: string) => {
    const items: { goal: CalGoal; done: boolean; isMissed: boolean; isFlex: boolean }[] = [];
    const pastDay = key < dKey(todayDate());
    for (const g of calGoals) {
      if ((g.goalType ?? "habit") !== "habit") continue;
      const done = goalLogs.some(l => l.goalId === g.id && l.date === key);
      const isFlex = isFlexibleWeeklyGoal(g);
      if (isFlex) {
        // Flexible weekly goals ONLY appear on dates where actually completed
        if (done) items.push({ goal: g, done: true, isMissed: false, isFlex: true });
      } else if (goalApplies(g, d)) {
        items.push({ goal: g, done, isMissed: !done && pastDay, isFlex: false });
      }
    }
    return items;
  };

  const computeLiveAccountBalance = (acc: Account): number => {
    const accountTrans = budgetTransactions.filter(t => t.accountId === acc.id);
    const income = accountTrans.filter(t => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expenses = accountTrans.filter(t => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const transfersOut = budgetTransactions.filter(t => t.type === "transfer" && t.fromAccountId === acc.id).reduce((s, t) => s + t.amount, 0);
    const transfersIn = budgetTransactions.filter(t => t.type === "transfer" && t.toAccountId === acc.id).reduce((s, t) => s + t.amount, 0);
    const cpOut = budgetTransactions.filter(t => t.type === "credit_payment" && t.fromAccountId === acc.id).reduce((s, t) => s + t.amount, 0);
    const cpIn = budgetTransactions.filter(t => t.type === "credit_payment" && t.toAccountId === acc.id).reduce((s, t) => s + t.amount, 0);
    if (acc.type === "credit") {
      return acc.currentBalance + income - expenses + cpIn - cpOut + transfersIn - transfersOut;
    }
    return acc.currentBalance + income - expenses - transfersOut + transfersIn - cpOut + cpIn;
  };

  const getBillsForDate = (d: Date) => {
    const y = d.getFullYear();
    const m = d.getMonth();
    const maxD = new Date(y, m + 1, 0).getDate();
    const bills: {
      account: Account;
      paid: boolean;
      status: CreditStatementStatus;
      remaining: number;
    }[] = [];
    for (const acc of accounts) {
      if (acc.type !== "credit" || !acc.paymentDueDay) continue;
      const clamped = Math.max(1, Math.min(maxD, acc.paymentDueDay));
      if (d.getDate() !== clamped) continue;
      const liveBal = computeLiveAccountBalance(acc);
      const snap = getStatementForDueMonth(acc, liveBal, budgetTransactions, y, m + 1);
      const status: CreditStatementStatus = snap?.status ?? "due";
      const remaining = snap?.remainingStatementDue ?? Math.max(0, -liveBal);
      bills.push({ account: acc, paid: status === "paid", status, remaining });
    }
    return bills;
  };
  const [timeBlockTaskTarget, setTimeBlockTaskTarget] = useState<CalTask | null>(null);
  const [extLabel, setExtLabel] = useState("");
  const [extUrl, setExtUrl] = useState("");
  const [extColor, setExtColor] = useState("#4D6D82");
  const icsFileInputRef = useRef<HTMLInputElement>(null);
  const [viewMonthDate, setViewMonthDate] = useState<Date>(
    () => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1)
  );
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showWorkouts, setShowWorkouts] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SHOW_WORKOUTS_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const addMenuRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const dayScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setViewMonthDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  }, [selectedDate]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    if (addMenuOpen || settingsOpen) {
      document.addEventListener("mousedown", onDocClick);
      return () => document.removeEventListener("mousedown", onDocClick);
    }
  }, [addMenuOpen, settingsOpen]);

  const today = todayDate();
  const todayStr = dKey(today);
  const weekDays = getWeekDays(selectedDate);

  const isCurrentPeriod =
    viewMode === "day"
      ? dKey(selectedDate) === todayStr
      : viewMode === "week"
      ? weekDays.some(d => dKey(d) === todayStr)
      : viewMonthDate.getFullYear() === today.getFullYear() &&
        viewMonthDate.getMonth() === today.getMonth();

  const handleStep = (delta: -1 | 1) => {
    if (viewMode === "day") {
      const next = addDays(selectedDate, delta);
      setSelectedDate(next);
      setViewMonthDate(new Date(next.getFullYear(), next.getMonth(), 1));
    } else if (viewMode === "week") {
      const next = addDays(selectedDate, delta * 7);
      setSelectedDate(next);
      setViewMonthDate(new Date(next.getFullYear(), next.getMonth(), 1));
    } else {
      const nextMonth = new Date(viewMonthDate.getFullYear(), viewMonthDate.getMonth() + delta, 1);
      setViewMonthDate(nextMonth);
    }
  };

  const handleJumpToday = () => {
    const t = todayDate();
    setSelectedDate(t);
    setViewMonthDate(new Date(t.getFullYear(), t.getMonth(), 1));
  };

  const openDayViewFor = (d: Date) => {
    const normalized = new Date(d);
    normalized.setHours(0, 0, 0, 0);
    setSelectedDate(normalized);
    setViewMonthDate(new Date(normalized.getFullYear(), normalized.getMonth(), 1));
    setViewMode("day");
  };

  const toggleShowWorkouts = () => {
    setShowWorkouts(prev => {
      const next = !prev;
      try {
        localStorage.setItem(SHOW_WORKOUTS_STORAGE_KEY, String(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  };

  const headerTitle =
    viewMode === "month"
      ? `${MF[viewMonthDate.getMonth()]} ${viewMonthDate.getFullYear()}`
      : viewMode === "week"
      ? formatWeekTitle(weekDays)
      : `${DF[selectedDate.getDay()]}, ${MF[selectedDate.getMonth()].slice(0, 3)} ${selectedDate.getDate()}`;

  // Auto-scroll Day View timeline on mount / date / mode switch
  useEffect(() => {
    if (viewMode !== "day") return;
    const el = dayScrollRef.current;
    if (!el) return;
    if (isToday(selectedDate)) {
      const nowHour = new Date().getHours();
      el.scrollTop = Math.max(0, (nowHour - 1) * 60);
    } else {
      el.scrollTop = 8 * 60;
    }
  }, [viewMode, selectedDate]);

  // ── Month Grid Data ──
  const year = viewMonthDate.getFullYear();
  const month = viewMonthDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthCells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (monthCells.length % 7 !== 0) monthCells.push(null);

  // ── Pre-expanded Month & Week Events (+ virtual US Holidays) ──
  const monthStartStr = dKey(new Date(year, month, 1));
  const monthEndStr = dKey(new Date(year, month, daysInMonth));
  const monthEventsByDay = new Map<string, ExpandedCalEvent[]>();
  const pushWithHolidays = (map: Map<string, ExpandedCalEvent[]>, startStr: string, endStr: string) => {
    if (showUSHolidays) {
      getUSHolidaysForRange(startStr, endStr, includeHolidayObservances).forEach(h => {
        const list = map.get(h.date) ?? [];
        list.push({ ...h, parentId: h.id, occurrenceDate: h.date, isRecurringInstance: false });
        map.set(h.date, list);
      });
    }
    if (showReviewEvents) {
      getReviewEventsForRange(startStr, endStr, { showReviewEvents, reviewEventTime }).forEach(r => {
        const list = map.get(r.startDate) ?? [];
        list.push({ ...r, parentId: r.id, occurrenceDate: r.startDate, isRecurringInstance: false });
        map.set(r.startDate, list);
      });
    }
    expandEventsForRange(calEvents, startStr, endStr).forEach(ev => {
      const list = map.get(ev.occurrenceDate) ?? [];
      list.push(ev);
      map.set(ev.occurrenceDate, list);
    });
  };
  pushWithHolidays(monthEventsByDay, monthStartStr, monthEndStr);

  const weekStartStr = dKey(weekDays[0]);
  const weekEndStr = dKey(weekDays[6]);
  const weekEventsByDay = new Map<string, ExpandedCalEvent[]>();
  pushWithHolidays(weekEventsByDay, weekStartStr, weekEndStr);

  // ── Upcoming Events & Tasks feed ──
  const upcoming: UpcomingRow[] = [];
  calEvents.forEach(e => {
    const d = getNextOccurrenceDateForEvent(e, today);
    if (!d) return;
    upcoming.push({
      key: `e-${e.id}`,
      kind: "event",
      date: d,
      id: e.id,
      title: e.title,
      timeLabel: e.allDay || !e.startTime ? "All day" : m2d(t2m(e.startTime)),
      color: gColor(groups, e.groupId),
    });
  });
  calTasks.forEach(t => {
    const d = nextOccurrenceDate(t.dueDate, undefined, t.repeatDays, today);
    if (!d) return;
    upcoming.push({
      key: `t-${t.id}`,
      kind: "task",
      date: d,
      id: t.id,
      title: t.title,
      timeLabel: t.dueTime ? m2d(t2m(t.dueTime)) : undefined,
      color: gColor(groups, t.groupId),
    });
  });
  upcoming.sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.timeLabel ?? "").localeCompare(b.timeLabel ?? "")
  );
  const visibleUpcoming = upcoming.slice(0, 30);

  // ── Day View Data ──
  const selectedDateStr = dKey(selectedDate);
  const dayHolidayEvents: ExpandedCalEvent[] = showUSHolidays
    ? getUSHolidaysForRange(selectedDateStr, selectedDateStr, includeHolidayObservances).map(h => ({
        ...h,
        parentId: h.id,
        occurrenceDate: h.date,
        isRecurringInstance: false,
      }))
    : [];
  const dayReviewEvents: ExpandedCalEvent[] = showReviewEvents
    ? getReviewEventsForRange(selectedDateStr, selectedDateStr, { showReviewEvents, reviewEventTime }).map(r => ({
        ...r,
        parentId: r.id,
        occurrenceDate: r.startDate,
        isRecurringInstance: false,
      }))
    : [];
  const rawDayEvents = [
    ...dayHolidayEvents,
    ...dayReviewEvents,
    ...expandEventsForRange(calEvents, selectedDateStr, selectedDateStr),
  ];
  const dayEvents = showEventsLayer ? rawDayEvents : [];
  const allDayEvents = dayEvents.filter(e => e.allDay || !e.startTime);
  const timedDayEvents = dayEvents
    .filter(e => !e.allDay && Boolean(e.startTime))
    .sort((a, b) => t2m(a.startTime) - t2m(b.startTime));
  const dayTasks = showEventsLayer ? calTasks.filter(t => taskApplies(t, selectedDate)) : [];
  const untimedDayTasks = dayTasks.filter(t => !t.dueTime);
  const timedDayTasks = dayTasks.filter(t => !!t.dueTime);
  const dayWorkoutsAll = showWorkouts && showWorkoutsLayer ? calWorkouts.filter(w => w.date === selectedDateStr) : [];
  const dayWorkouts = dayWorkoutsAll.filter(w => Boolean(w.startTime));
  const untimedDayWorkouts = dayWorkoutsAll.filter(w => !w.startTime);
  const dayGoals = showGoalsLayer ? getGoalsForDate(selectedDate, selectedDateStr) : [];
  const dayBills = showBillsLayer ? getBillsForDate(selectedDate) : [];
  const dayWorkload = getDayWorkload(selectedDate, calEvents, calTasks, rawDayEvents);

  const timelineItems: TimelineEntry[] = [];
  timedDayEvents.forEach(e => {
    const sM = t2m(e.startTime);
    const eM = t2m(e.endTime) || sM + 60;
    timelineItems.push({
      id: e.parentId,
      title: e.title,
      startMin: sM,
      endMin: Math.max(eM, sM + 30),
      type: "event",
      color: e.externalColor || gColor(groups, e.groupId),
      location: e.location,
      isExternal: Boolean(e.isExternal),
      externalLabel: e.externalFeedLabel,
      subtitle: e.isExternal
        ? e.externalFeedLabel || "External"
        : e.notes
        ? e.notes.split("\n")[0]
        : gName(groups, e.groupId) !== "None"
        ? gName(groups, e.groupId)
        : undefined,
    });
  });
  timedDayTasks.forEach(t => {
    const sM = t2m(t.dueTime);
    const dur = Math.max(15, t.durationMinutes ?? 30);
    const st = subtaskStats(t.subtasks);
    timelineItems.push({
      id: t.id,
      title: t.title,
      startMin: sM,
      endMin: sM + dur,
      type: "task",
      color: gColor(groups, t.groupId),
      done: t.done,
      subtitle: st ? `${st.done}/${st.total} subtasks` : `${dur}m task`,
    });
  });
  dayWorkouts.forEach(w => {
    const sM = t2m(w.startTime);
    const eM = t2m(w.endTime) || sM + 60;
    timelineItems.push({
      id: w.id,
      title: w.name,
      startMin: sM,
      endMin: Math.max(eM, sM + 30),
      type: "workout",
      color: "#3B6FD8",
      subtitle:
        w.workoutType === "cardio"
          ? w.cardio?.activity || "Cardio"
          : w.workoutType === "stretch"
          ? `${w.stretches?.length ?? 0} stretches`
          : w.workoutType === "sport"
          ? w.sport?.sport || "Sport"
          : `${w.exercises.length} exercise${w.exercises.length !== 1 ? "s" : ""}`,
    });
  });

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Top Schedule | Goals Switcher ── */}
      {goalsContent && (
        <div className="px-4 md:px-2 pt-4 md:pt-2 pb-2 flex-shrink-0 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Calendar
            </p>
            <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
              {section === "goals" ? "Goals" : "Schedule"}
            </h1>
          </div>
          <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            <button
              type="button"
              onClick={() => setSection("schedule")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 active:scale-[0.97] ${
                section === "schedule"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              }`}
            >
              <CalendarIcon size={13} strokeWidth={1.8} className={section === "schedule" ? "text-[#4D6D82] dark:text-[#76ABAE]" : ""} />
              Schedule
            </button>
            <button
              type="button"
              onClick={() => setSection("goals")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 active:scale-[0.97] ${
                section === "goals"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              }`}
            >
              <Target size={13} strokeWidth={1.8} className={section === "goals" ? "text-[#7B6D8D]" : ""} />
              Goals
            </button>
          </div>
        </div>
      )}

      {section === "goals" && goalsContent ? (
        <div className="flex-1 overflow-hidden">
          {goalsContent}
        </div>
      ) : (
      <>
      {/* ── Unified Editorial Calendar Header ── */}
      <div className={`px-4 md:px-2 ${goalsContent ? "pt-2" : "pt-6 md:pt-2"} pb-4 flex-shrink-0 border-b border-[var(--divider)] space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Arrows + Period Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                aria-label={`Previous ${viewMode}`}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={() => handleStep(1)}
                aria-label={`Next ${viewMode}`}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Calendar
              </p>
              <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-xl sm:text-2xl md:text-3xl truncate">
                {headerTitle}
              </h1>
            </div>
          </div>

          {/* Right Controls: Today + View Switcher + Add + Settings */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleJumpToday}
              className={[
                "px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-[0.97]",
                isCurrentPeriod
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  : "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]",
              ].join(" ")}
            >
              Today
            </button>

            {/* Day | Week | Month Segmented Toggle */}
            <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
              {(["day", "week", "month"] as CalendarViewMode[]).map(mode => {
                const active = viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={[
                      "px-3 py-1 rounded-full text-xs font-semibold capitalize transition-all duration-150 active:scale-[0.97]",
                      active
                        ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                        : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                    ].join(" ")}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>

            {/* Direct + Add Button (Event or Task) */}
            <div className="relative" ref={addMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  setAddMenuOpen(o => !o);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-bold transition-all duration-150 active:scale-[0.97]"
              >
                <Plus size={13} /> Add
              </button>
              {addMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-[#F7F3EC] dark:bg-[#222B36] border border-[var(--divider)] shadow-xl p-1.5 z-40 animate-modal-pop">
                  <div className="px-3 py-1.5 border-b border-[var(--divider)] mb-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      For {MF[selectedDate.getMonth()].slice(0, 3)} {selectedDate.getDate()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onModal("event");
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full flex items-center justify-center bg-[#4D6D82]/15 text-[#4D6D82]">
                      <CalendarIcon size={12} />
                    </span>
                    New Event
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onModal("task");
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                  >
                    <span className="w-6 h-6 rounded-full flex items-center justify-center bg-[#76ABAE]/18 text-[#76ABAE]">
                      <Check size={12} />
                    </span>
                    New Task
                  </button>
                </div>
              )}
            </div>

            {/* Calendar Settings Gear */}
            <div className="relative" ref={settingsRef}>
              <button
                type="button"
                onClick={() => {
                  setAddMenuOpen(false);
                  setSettingsOpen(o => !o);
                }}
                aria-label="Calendar settings"
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150"
              >
                <Settings size={14} />
              </button>
              {settingsOpen && (
                <ModalPortal onClose={() => setSettingsOpen(false)}>
                  <div
                    className="w-full md:max-w-sm rounded-t-2xl md:rounded-2xl max-h-[85dvh] overflow-y-auto bg-[var(--modal-bg)] border border-[var(--divider)] shadow-2xl pb-[max(1rem,env(safe-area-inset-bottom))]"
                    onClick={e => e.stopPropagation()}
                  >
                    <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-[var(--divider)] bg-[var(--modal-bg)]">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        Calendar Settings
                      </p>
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(false)}
                        aria-label="Close calendar settings"
                        className="w-11 h-11 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <Plus size={18} className="rotate-45" />
                      </button>
                    </div>
                    <div className="p-4 space-y-3">

                  <label className="flex items-center justify-between gap-2 cursor-pointer py-1">
                    <span className="flex items-center gap-2 text-xs font-medium text-[#303841] dark:text-[#EFE8DD]">
                      <Dumbbell size={13} className="text-[var(--accent-tint-fg)]" />
                      Show workouts in schedule
                    </span>
                    <input
                      type="checkbox"
                      checked={showWorkouts}
                      onChange={toggleShowWorkouts}
                      className="accent-[#76ABAE] w-4 h-4 rounded cursor-pointer"
                    />
                  </label>

                  {onToggleUSHolidays && (
                    <div className="pt-2 border-t border-[var(--divider)] space-y-1.5">
                      <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                        <span className="flex items-center gap-2 text-xs font-medium text-[#303841] dark:text-[#EFE8DD]">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#D99B43]" />
                          Show US Holidays
                        </span>
                        <input
                          type="checkbox"
                          checked={showUSHolidays}
                          onChange={e => onToggleUSHolidays(e.target.checked)}
                          className="accent-[#D99B43] w-4 h-4 rounded cursor-pointer"
                        />
                      </label>
                      {onToggleHolidayObservances && showUSHolidays && (
                        <label className="flex items-center justify-between gap-2 cursor-pointer py-0.5 pl-4">
                          <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                            Include Major Observances
                          </span>
                          <input
                            type="checkbox"
                            checked={includeHolidayObservances}
                            onChange={e => onToggleHolidayObservances(e.target.checked)}
                            className="accent-[#76ABAE] w-3.5 h-3.5 rounded cursor-pointer"
                          />
                        </label>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-[var(--divider)] space-y-1.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      Daily Workload Thresholds
                    </p>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-[#303841] dark:text-[#EFE8DD]">
                        <span className="w-2 h-2 rounded-full bg-[#76ABAE]" /> Light
                      </span>
                      <span className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">≤ 2 hrs</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-[#303841] dark:text-[#EFE8DD]">
                        <span className="w-2 h-2 rounded-full bg-[#D99B43]" /> Moderate
                      </span>
                      <span className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">2 – 6 hrs</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="flex items-center gap-1.5 text-[#303841] dark:text-[#EFE8DD]">
                        <span className="w-2 h-2 rounded-full bg-[var(--warning)]" /> Busy
                      </span>
                      <span className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">&gt; 6 hrs</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onModal("groups");
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] transition-colors"
                  >
                    <Layers size={12} className="text-[#76ABAE]" />
                    Manage Calendar Groups
                  </button>

                  {/* External Calendars (.ics) */}
                  {(onAddExternalFeed || onUploadIcsFile) && (
                    <div className="pt-2.5 border-t border-[var(--divider)] space-y-2">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                          External Calendars (.ics)
                        </p>
                        {onSyncExternalFeeds && externalCalendarFeeds.some(f => f.url) && (
                          <button
                            type="button"
                            onClick={onSyncExternalFeeds}
                            disabled={syncingExternal}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-[#76ABAE] hover:underline disabled:opacity-40"
                          >
                            <RefreshCw size={10} className={syncingExternal ? "animate-spin" : ""} /> Sync
                          </button>
                        )}
                      </div>

                      {externalCalendarFeeds.length > 0 && (
                        <div className="space-y-1 max-h-24 overflow-y-auto">
                          {externalCalendarFeeds.map(f => (
                            <div key={f.id} className="flex items-center justify-between gap-2 text-[11px] py-1">
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: f.color }} />
                                <span className="truncate font-medium text-[#303841] dark:text-[#EFE8DD]">{f.label}</span>
                              </span>
                              {onDeleteExternalFeed && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteExternalFeed(f.id)}
                                  className="text-[#5B6570] hover:text-[var(--accent-tint-fg)]"
                                  aria-label={`Remove ${f.label}`}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <input
                        type="text"
                        placeholder="Label (e.g. Work, UVA)"
                        value={extLabel}
                        onChange={e => setExtLabel(e.target.value)}
                        className="w-full rounded-lg px-2.5 py-1.5 text-[11px] outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
                      />
                      <input
                        type="url"
                        placeholder="Paste .ics feed URL..."
                        value={extUrl}
                        onChange={e => setExtUrl(e.target.value)}
                        className="w-full rounded-lg px-2.5 py-1.5 text-[11px] outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
                      />
                      <div className="flex items-center gap-1.5">
                        {["#4D6D82", "#76ABAE", "#7B6D8D", "#D99B43", "#5B8DEF"].map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setExtColor(c)}
                            className="w-4 h-4 rounded-full"
                            style={{ backgroundColor: c, outline: extColor === c ? "2px solid #303841" : "none", outlineOffset: 1 }}
                          />
                        ))}
                      </div>
                      <div className="flex gap-1.5">
                        {onAddExternalFeed && (
                          <button
                            type="button"
                            disabled={!extLabel.trim() || !extUrl.trim()}
                            onClick={() => {
                              onAddExternalFeed({
                                id: `feed-${Date.now()}`,
                                label: extLabel.trim(),
                                url: extUrl.trim(),
                                color: extColor,
                              });
                              setExtLabel("");
                              setExtUrl("");
                            }}
                            className="flex-1 py-1.5 rounded-full text-[11px] font-bold bg-[#76ABAE] text-white disabled:opacity-40"
                          >
                            Add URL
                          </button>
                        )}
                        {onUploadIcsFile && (
                          <>
                            <input
                              ref={icsFileInputRef}
                              type="file"
                              accept=".ics,text/calendar"
                              className="hidden"
                              onChange={async e => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                const raw = await file.text();
                                onUploadIcsFile(
                                  extLabel.trim() || file.name.replace(/\.ics$/i, ""),
                                  extColor,
                                  raw
                                );
                                setExtLabel("");
                                e.target.value = "";
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => icsFileInputRef.current?.click()}
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
                            >
                              <Upload size={11} /> .ics
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                    </div>
                  </div>
                </ModalPortal>
              )}
            </div>
          </div>
        </div>

        {/* Sub-bar: Workload legend (Month/Week) or selected day status */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-4">
            {[
              ["Light", "#76ABAE"],
              ["Moderate", "#D99B43"],
              ["Busy", "var(--warning)"],
            ].map(([label, color]) => (
              <div key={label} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">{label}</span>
              </div>
            ))}
          </div>
          {viewMode === "day" && (
            <div className="flex items-center gap-2">
              {dayWorkload.label && dayWorkload.color && (
                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D]"
                  style={{ color: dayWorkload.color }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dayWorkload.color }} />
                  {dayWorkload.label} · {dayWorkload.totalHours.toFixed(1)}h
                </span>
              )}
              <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                {dayEvents.length} event{dayEvents.length !== 1 ? "s" : ""} · {dayTasks.length} task
                {dayTasks.length !== 1 ? "s" : ""}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ═══ MONTH-ONLY UPCOMING TOGGLE ═══ */}
      {viewMode === "month" && (
        <div className="px-4 md:px-2 pb-2.5 flex-shrink-0 flex items-center justify-end border-b border-[var(--divider)]">
          <button
            type="button"
            onClick={() => setUpcomingOpen(o => !o)}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
          >
            {upcomingOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
            {upcomingOpen ? "Hide Upcoming" : "Show Upcoming"}
          </button>
        </div>
      )}

      {/* ═══ MAIN VIEW BODY ═══ */}
      <div
        key={viewMode}
        className="flex-1 overflow-y-auto px-4 md:px-2 pb-6 animate-view-fade"
        style={{ scrollbarWidth: "none" }}
      >
        {/* ─── MONTH VIEW ─── */}
        {viewMode === "month" && (
          <div className={`grid grid-cols-1 ${upcomingOpen ? "lg:grid-cols-12 lg:divide-x divide-[var(--divider)]" : ""} divide-y lg:divide-y-0`}>
            <div className={`${upcomingOpen ? "lg:col-span-9 lg:pr-6" : "w-full"} py-5`}>
              <div className="grid grid-cols-7 pb-2 border-b border-[var(--divider)]">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                  <div
                    key={i}
                    className="text-center text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 border-l border-[var(--divider)]">
                {monthCells.map((day, i) => {
                  if (!day) {
                    return (
                      <div
                        key={i}
                        className="min-h-[82px] md:min-h-[108px] lg:min-h-[126px] border-r border-b border-[var(--divider)]"
                      />
                    );
                  }
                  const d = new Date(year, month, day);
                  const dayKey = dKey(d);
                  const dayEvList = showEventsLayer ? (monthEventsByDay.get(dayKey) ?? []) : [];
                  const dayAllDayEv = dayEvList.filter(ev => ev.allDay || !ev.startTime);
                  const dayTimedCount = dayEvList.length - dayAllDayEv.length;
                  // Month View shows strictly Events (incl. optional US Holidays) & Tasks
                  const dayWorkoutsList: CalWorkout[] = [];
                  const dayGoalsList: ReturnType<typeof getGoalsForDate> = [];
                  const dayBillsList: ReturnType<typeof getBillsForDate> = [];
                  const isSel = dayKey === dKey(selectedDate);
                  const isTod = isToday(d);
                  const info = getDayWorkload(d, calEvents, calTasks, monthEventsByDay.get(dayKey) ?? []);
                  const isPast = dayKey < todayStr;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => openDayViewFor(d)}
                      className={[
                        "relative min-h-[82px] md:min-h-[108px] lg:min-h-[126px] p-1.5 flex flex-col items-stretch justify-start border-r border-b border-[var(--divider)] transition-all duration-150 active:scale-[0.98] hover:bg-[#F7F3EC] dark:hover:bg-[#26303D] text-left",
                        isTod ? "bg-[#76ABAE]/12" : "",
                        isSel && !isTod ? "ring-1 ring-inset ring-[#3B6FD8]/75" : "",
                        isSel && isTod ? "ring-1 ring-inset ring-[#76ABAE]" : "",
                      ].join(" ")}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        {info.color ? (
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: info.color }}
                            title={info.label ? `${info.label} (${info.totalHours.toFixed(1)}h)` : undefined}
                          />
                        ) : <span />}
                        <span
                          className={[
                            "leading-none text-xs tabular-nums",
                            isTod
                              ? "px-1.5 py-0.5 rounded-full bg-[#76ABAE] text-white font-bold"
                              : isSel
                              ? "font-bold text-[var(--accent-tint-fg)]"
                              : isPast
                              ? "text-[#5B6570]/55 dark:text-[#9AA5B1]/55"
                              : "font-medium text-[#303841] dark:text-[#EFE8DD]",
                          ].join(" ")}
                        >
                          {day}
                        </span>
                      </div>

                      <div className="flex flex-col gap-0.5 w-full overflow-hidden">
                        {dayAllDayEv.slice(0, 2).map(ev => {
                          const c = ev.linkedReview
                            ? "#3B6FD8"
                            : ev.isHoliday
                            ? (ev.holidayCategory === "federal" ? "#D99B43" : "#76ABAE")
                            : gColor(groups, ev.groupId);
                          return (
                            <span
                              key={`ad-${ev.id}-${dayKey}`}
                              onClick={ev.linkedReview ? e => {
                                e.stopPropagation();
                                onOpenReview?.(ev.linkedReview!.type, ev.linkedReview!.date);
                              } : undefined}
                              className="w-full text-[9px] font-semibold px-1.5 py-0.5 rounded leading-tight truncate"
                              style={{ backgroundColor: `${c}22`, color: c }}
                            >
                              {ev.title}{ev.linkedReview?.isCompleted ? " ✓" : ""}
                            </span>
                          );
                        })}
                        {dayEvList
                          .filter(ev => ev.linkedReview && !ev.allDay && Boolean(ev.startTime))
                          .slice(0, 1)
                          .map(ev => (
                            <span
                              key={`rev-m-${ev.id}-${dayKey}`}
                              onClick={e => {
                                e.stopPropagation();
                                onOpenReview?.(ev.linkedReview!.type, ev.linkedReview!.date);
                              }}
                              className="w-full text-[9px] font-semibold px-1.5 py-0.5 rounded leading-tight truncate bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                            >
                              {ev.title}{ev.linkedReview?.isCompleted ? " ✓" : ""}
                            </span>
                          ))}
                        {dayBillsList.slice(0, 1).map(({ account, status, remaining }) => {
                          const bg =
                            status === "paid"
                              ? "rgba(118,171,174,0.18)"
                              : status === "overdue"
                              ? "rgba(91, 141, 239,0.20)"
                              : status === "open_cycle"
                              ? "rgba(91,101,112,0.12)"
                              : "rgba(217,155,67,0.20)";
                          const fg =
                            status === "paid"
                              ? "#76ABAE"
                              : status === "overdue"
                              ? "#5B8DEF"
                              : status === "open_cycle"
                              ? "#5B6570"
                              : "#D99B43";
                          const text =
                            status === "paid"
                              ? `Paid: ${account.name}`
                              : status === "overdue"
                              ? `Overdue: ${account.name}`
                              : status === "open_cycle"
                              ? `Due: ${account.name}`
                              : `Due: ${account.name}${remaining > 0 ? ` · $${remaining.toFixed(0)}` : ""}`;
                          return (
                            <span
                              key={`bill-${account.id}-${dayKey}`}
                              onClick={e => {
                                e.stopPropagation();
                                onOpenBudget?.();
                              }}
                              className="w-full inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded leading-tight truncate"
                              style={{ backgroundColor: bg, color: fg }}
                            >
                              <CreditCard size={8} className="flex-shrink-0" />
                              <span className="truncate">{text}</span>
                            </span>
                          );
                        })}
                        {dayWorkoutsList.slice(0, 1).map(w => (
                          <span
                            key={`wo-${w.id}`}
                            onClick={e => {
                              e.stopPropagation();
                              onOpenDetail("workout", w.id);
                            }}
                            className="w-full inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded leading-tight truncate bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                          >
                            <Dumbbell size={8} className="flex-shrink-0" />
                            <span className="truncate">{w.name}</span>
                          </span>
                        ))}
                        {dayGoalsList.slice(0, 1).map(({ goal, done, isMissed }) => (
                          <span
                            key={`gl-${goal.id}-${dayKey}`}
                            onClick={e => {
                              if (onToggleGoalLog) {
                                e.stopPropagation();
                                onToggleGoalLog(goal.id, d);
                              }
                            }}
                            className="w-full inline-flex items-center gap-0.5 text-[9px] font-semibold px-1.5 py-0.5 rounded leading-tight truncate"
                            style={{
                              backgroundColor: done
                                ? "rgba(123,109,141,0.22)"
                                : isMissed
                                ? "rgba(91, 141, 239,0.16)"
                                : "rgba(123,109,141,0.10)",
                              color: done ? "#7B6D8D" : isMissed ? "#5B8DEF" : "#7B6D8D",
                            }}
                          >
                            <Target size={8} className="flex-shrink-0" />
                            <span className="truncate">{goal.title}</span>
                          </span>
                        ))}
                        {dayTimedCount > 0 && (
                          <span className="text-[9px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] tabular-nums px-1">
                            {dayTimedCount} event{dayTimedCount !== 1 ? "s" : ""}
                            {info.totalTasks > 0 ? ` · ${info.totalTasks}t` : ""}
                          </span>
                        )}
                        {getSubtasksDueOnDate(calTasks, dayKey)
                          .filter(entry => !entry.parentOnSameDate)
                          .slice(0, 2)
                          .map(entry => {
                            const c = gColor(groups, entry.parentTask.groupId);
                            return (
                              <span
                                key={`msub-${entry.parentTask.id}-${entry.subtask.id}-${dayKey}`}
                                onClick={e => {
                                  e.stopPropagation();
                                  onOpenDetail("task", entry.parentTask.id);
                                }}
                                className={`w-full inline-flex items-center gap-1 text-[9px] font-medium px-1.5 py-0.5 rounded leading-tight truncate border border-[var(--divider)] ${
                                  entry.subtask.done
                                    ? "line-through text-[#5B6570] dark:text-[#9AA5B1] opacity-75"
                                    : "text-[#303841] dark:text-[#EFE8DD]"
                                }`}
                                style={{ borderLeft: `2px solid ${c}` }}
                              >
                                <span className="truncate">{entry.subtask.title}</span>
                              </span>
                            );
                          })}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Upcoming Events & Tasks Rail */}
            {upcomingOpen && (
            <div className="lg:col-span-3 py-5 lg:pl-6">
              <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Upcoming Events & Tasks
              </p>
              {visibleUpcoming.length === 0 ? (
                <div className="py-6 text-sm text-[#5B6570] dark:text-[#9AA5B1]">Nothing upcoming</div>
              ) : (
                <div className="relative pl-5 space-y-4">
                  <div className="absolute left-[5px] top-2 bottom-2 w-px bg-[var(--divider)]" />
                  {visibleUpcoming.map(row => {
                    const accent = row.kind === "event" ? "#4D6D82" : "#76ABAE";
                    return (
                      <button
                        key={row.key}
                        type="button"
                        onClick={() => onOpenDetail(row.kind, row.id)}
                        className="relative w-full flex items-start justify-between gap-3 text-left group cursor-pointer"
                      >
                        <span
                          className="absolute -left-5 top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-[#EFE8DD] dark:ring-[#1B222C]"
                          style={{ backgroundColor: accent }}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">
                            {row.title}
                          </p>
                          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                            {upcomingLabel(row.date)} · {MF[row.date.getMonth()].slice(0, 3)}{" "}
                            {row.date.getDate()}
                            {row.timeLabel ? ` · ${row.timeLabel}` : ""}
                          </p>
                        </div>
                        <span
                          className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex-shrink-0"
                          style={{ color: accent }}
                        >
                          {row.kind === "event" ? "Event" : "Task"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {/* ─── WEEK VIEW ─── */}
        {viewMode === "week" && (
          <div className="py-5">
            <div className="grid grid-cols-1 lg:grid-cols-7 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)] border-y lg:border border-[var(--divider)] lg:rounded-2xl overflow-hidden">
              {weekDays.map(day => {
                const key = dKey(day);
                const isTod = key === todayStr;
                const isSel = key === dKey(selectedDate);
                const rawWeekDayEvs = weekEventsByDay.get(key) ?? [];
                const dayEvList = showEventsLayer ? rawWeekDayEvs : [];
                const wl = getDayWorkload(day, calEvents, calTasks, rawWeekDayEvs);
                const allDayEvs = dayEvList.filter(e => e.allDay || !e.startTime);
                const timedEvs = dayEvList
                  .filter(e => !e.allDay && Boolean(e.startTime))
                  .sort((a, b) => t2m(a.startTime) - t2m(b.startTime));
                const tasks = showEventsLayer
                  ? calTasks
                      .filter(t => taskApplies(t, day))
                      .sort(
                        (a, b) =>
                          Number(isTaskCompletedOnDate(a, key)) - Number(isTaskCompletedOnDate(b, key)) ||
                          t2m(a.dueTime) - t2m(b.dueTime)
                      )
                  : [];
                const weekStandaloneSubtasks = showEventsLayer
                  ? getSubtasksDueOnDate(calTasks, key).filter(entry => !entry.parentOnSameDate)
                  : [];
                // Week View shows strictly Events (incl. optional US Holidays) & Tasks
                const workouts: CalWorkout[] = [];
                const weekDayGoals: ReturnType<typeof getGoalsForDate> = [];
                const weekDayBills: ReturnType<typeof getBillsForDate> = [];
                const totalCount =
                  allDayEvs.length +
                  timedEvs.length +
                  tasks.length +
                  workouts.length +
                  weekDayGoals.length +
                  weekDayBills.length;

                return (
                  <div
                    key={key}
                    onClick={() => openDayViewFor(day)}
                    className={[
                      "min-w-0 p-3.5 lg:p-3 flex flex-col gap-2.5 cursor-pointer transition-colors hover:bg-[#F7F3EC]/65 dark:hover:bg-[#26303D]/55 lg:min-h-[380px]",
                      isTod ? "bg-[#76ABAE]/8" : "",
                      isSel && !isTod ? "bg-[var(--accent-primary)]/[0.04]" : "",
                    ].join(" ")}
                  >
                    {/* Day header */}
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--divider)]">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                          {DS[day.getDay()]}
                        </span>
                        <span
                          className={[
                            "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold tabular-nums",
                            isTod
                              ? "bg-[#76ABAE] text-white"
                              : isSel
                              ? "bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] border border-[var(--accent-primary)]/30"
                              : "text-[#303841] dark:text-[#EFE8DD]",
                          ].join(" ")}
                        >
                          {day.getDate()}
                        </span>
                      </div>

                      {wl.label && wl.color ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex-shrink-0"
                          style={{ color: wl.color }}
                        >
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: wl.color }} />
                          {wl.label}
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#5B6570]/60 dark:text-[#9AA5B1]/60">Free</span>
                      )}
                    </div>

                    {/* Items list */}
                    {totalCount === 0 ? (
                      <p className="text-xs text-[#5B6570]/65 dark:text-[#9AA5B1]/65 py-2">
                        No scheduled items
                      </p>
                    ) : (
                      <div className="space-y-1.5 min-w-0">
                        {/* Credit Card Bills Due */}
                        {weekDayBills.map(({ account, status, remaining }) => {
                          const fg =
                            status === "paid"
                              ? "#76ABAE"
                              : status === "overdue"
                              ? "#5B8DEF"
                              : status === "open_cycle"
                              ? "#5B6570"
                              : "#D99B43";
                          const bg =
                            status === "paid"
                              ? "rgba(118,171,174,0.16)"
                              : status === "overdue"
                              ? "rgba(91, 141, 239,0.18)"
                              : status === "open_cycle"
                              ? "transparent"
                              : "rgba(217,155,67,0.18)";
                          const bd =
                            status === "paid"
                              ? "rgba(118,171,174,0.40)"
                              : status === "overdue"
                              ? "rgba(91, 141, 239,0.45)"
                              : status === "open_cycle"
                              ? "rgba(91,101,112,0.35)"
                              : "rgba(217,155,67,0.45)";
                          const label =
                            status === "paid"
                              ? `Paid: ${account.name}`
                              : status === "overdue"
                              ? `Overdue: ${account.name} · $${remaining.toFixed(0)}`
                              : status === "open_cycle"
                              ? `Due: ${account.name}`
                              : `Due: ${account.name}${remaining > 0 ? ` · $${remaining.toFixed(0)}` : ""}`;
                          return (
                            <button
                              key={`wk-bill-${account.id}-${key}`}
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onOpenBudget?.();
                              }}
                              className="w-full text-left px-2.5 py-1 rounded-full border transition-colors min-w-0 flex items-center gap-1.5"
                              style={{ backgroundColor: bg, borderColor: bd, color: fg }}
                            >
                              <CreditCard size={10} className="flex-shrink-0" />
                              <span className="text-[10px] font-semibold truncate">{label}</span>
                            </button>
                          );
                        })}

                        {/* Goals (Flexible completed + Specific-day status) */}
                        {weekDayGoals.map(({ goal, done, isMissed }) => (
                          <button
                            key={`wk-goal-${goal.id}-${key}`}
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              if (onToggleGoalLog) onToggleGoalLog(goal.id, day);
                              else onOpenDetail("goal", goal.id);
                            }}
                            className="w-full text-left px-2.5 py-1 rounded-full border transition-colors min-w-0 flex items-center gap-1.5"
                            style={{
                              backgroundColor: done
                                ? "rgba(123,109,141,0.20)"
                                : isMissed
                                ? "rgba(91, 141, 239,0.14)"
                                : "rgba(123,109,141,0.08)",
                              borderColor: done
                                ? "rgba(123,109,141,0.45)"
                                : isMissed
                                ? "rgba(91, 141, 239,0.40)"
                                : "rgba(123,109,141,0.30)",
                              color: done ? "#7B6D8D" : isMissed ? "#5B8DEF" : "#7B6D8D",
                            }}
                          >
                            {done ? (
                              <Check size={10} className="flex-shrink-0" />
                            ) : (
                              <Target size={10} className="flex-shrink-0" />
                            )}
                            <span className="text-[10px] font-semibold truncate">{goal.title}</span>
                          </button>
                        ))}

                        {allDayEvs.map(ev => {
                          const c = ev.linkedReview ? "#3B6FD8" : gColor(groups, ev.groupId);
                          return (
                            <button
                              key={`ad-${ev.id}-${key}`}
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                if (ev.linkedReview) onOpenReview?.(ev.linkedReview.type, ev.linkedReview.date);
                                else onOpenDetail("event", ev.parentId);
                              }}
                              className="w-full text-left px-2.5 py-1 rounded-full border transition-colors min-w-0 flex items-center gap-1.5"
                              style={{
                                backgroundColor: `${c}1E`,
                                borderColor: `${c}45`,
                                color: c,
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                style={{ backgroundColor: c }}
                              />
                              <span className="text-[11px] font-semibold truncate">
                                {ev.title}{ev.linkedReview?.isCompleted ? " ✓" : ""}
                              </span>
                            </button>
                          );
                        })}

                        {timedEvs.map(ev => {
                          const c = ev.linkedReview ? "#3B6FD8" : (ev.externalColor || gColor(groups, ev.groupId));
                          return (
                            <button
                              key={`ev-${ev.id}-${key}`}
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                if (ev.linkedReview) onOpenReview?.(ev.linkedReview.type, ev.linkedReview.date);
                                else onOpenDetail("event", ev.parentId);
                              }}
                              className={`w-full text-left px-2.5 py-1.5 rounded-xl bg-[#F7F3EC] dark:bg-[#26303D] border ${
                                ev.isExternal ? "border-dashed border-[#4D6D82]/60" : "border-[var(--divider)]"
                              } hover:border-[#76ABAE] transition-colors min-w-0`}
                              style={{ borderLeft: `3px solid ${c}` }}
                            >
                              <p className="text-[10px] font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1] flex items-center justify-between gap-1">
                                <span>{m2d(t2m(ev.startTime))}</span>
                                {ev.isExternal && (
                                  <span className="text-[9px] uppercase tracking-wider opacity-75">Ext</span>
                                )}
                                {ev.linkedReview?.isCompleted && (
                                  <span className="text-[9px] font-semibold text-[#76ABAE]">Reviewed ✓</span>
                                )}
                              </p>
                              <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                                {ev.title}
                              </p>
                            </button>
                          );
                        })}

                        {tasks.map(t => {
                          const c = gColor(groups, t.groupId);
                          const isTaskDone = isTaskCompletedOnDate(t, key);
                          return (
                            <div
                              key={`tk-${t.id}`}
                              onClick={e => {
                                e.stopPropagation();
                                onOpenDetail("task", t.id);
                              }}
                              className="flex items-start gap-2 px-2.5 py-1.5 rounded-xl bg-[#F7F3EC]/70 dark:bg-[#26303D]/70 border border-[var(--divider)] hover:border-[#76ABAE] transition-colors cursor-pointer min-w-0"
                            >
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onToggleTask(t.id, key);
                                }}
                                aria-label={`Toggle ${t.title}`}
                                className="mt-0.5 w-4 h-4 rounded-full border flex-shrink-0 flex items-center justify-center transition-colors"
                                style={{
                                  borderColor: isTaskDone ? "#76ABAE" : c,
                                  backgroundColor: isTaskDone ? "#76ABAE" : "transparent",
                                }}
                              >
                                {isTaskDone && <Check size={9} className="text-white" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-xs font-medium truncate ${
                                    isTaskDone
                                      ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                                      : "text-[#303841] dark:text-[#EFE8DD]"
                                  }`}
                                >
                                  {t.title}
                                </p>
                                {t.dueTime && (
                                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                                    {m2d(t2m(t.dueTime))}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}

                        {weekStandaloneSubtasks.map(entry => {
                          const c = gColor(groups, entry.parentTask.groupId);
                          return (
                            <div
                              key={`wsub-${entry.parentTask.id}-${entry.subtask.id}-${key}`}
                              onClick={e => {
                                e.stopPropagation();
                                onOpenDetail("task", entry.parentTask.id);
                              }}
                              className="flex items-start gap-2 px-2.5 py-1.5 rounded-xl border border-dashed border-[var(--divider)] hover:border-[#76ABAE] transition-colors cursor-pointer min-w-0"
                            >
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onToggleSubtask?.(entry.parentTask.id, entry.subtask.id);
                                }}
                                aria-label={`Toggle subtask ${entry.subtask.title}`}
                                className="mt-0.5 w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center transition-colors"
                                style={{
                                  borderColor: entry.subtask.done ? "#76ABAE" : c,
                                  backgroundColor: entry.subtask.done ? "#76ABAE" : "transparent",
                                }}
                              >
                                {entry.subtask.done && <Check size={8} className="text-white" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[11px] font-medium truncate ${
                                    entry.subtask.done
                                      ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                                      : "text-[#303841] dark:text-[#EFE8DD]"
                                  }`}
                                >
                                  {entry.subtask.title}
                                </p>
                                <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] truncate">
                                  From: {entry.parentTask.title}
                                </p>
                              </div>
                            </div>
                          );
                        })}

                        {workouts.map(w => (
                          <button
                            key={`wo-${w.id}`}
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onOpenDetail("workout", w.id);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30 hover:border-[var(--accent-primary)] transition-colors min-w-0"
                          >
                            <p className="text-[10px] font-semibold text-[var(--accent-tint-fg)] tabular-nums">
                              {w.startTime ? m2d(t2m(w.startTime)) : "Workout"}
                            </p>
                            <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                              {w.name}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ─── DAY VIEW ─── */}
        {viewMode === "day" && (
          <div className="py-5 space-y-5">
            {/* Calm Daily Summary Row (Google Calendar-style context strip) */}
            {(() => {
              const dk = dKey(selectedDate);
              const dayNut = getDailyNutritionTotals(dk, calMeals, alcoholLogs);
              const daySpent = budgetTransactions
                .filter(t => t.date === dk && t.type === "expense")
                .reduce((s, t) => s + (Number(t.amount) || 0), 0);
              const dayWos = calWorkouts.filter(w => w.date === dk);
              const goalsDone = dayGoals.filter(g => g.done).length;
              const hasAny = dayNut.totalConsumedCalories > 0 || dayWos.length > 0 || daySpent > 0 || dayGoals.length > 0;
              if (!hasAny) return null;
              return (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-3 border-b border-[var(--divider)] text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  {dayNut.totalConsumedCalories > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenHealth?.()}
                      className="inline-flex items-center gap-1.5 hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                    >
                      <span className="font-semibold text-[#5B8DEF]">Meals:</span>
                      <span>
                        {dayNut.totalConsumedCalories.toLocaleString()} kcal · {Math.round(dayNut.protein)}g P
                      </span>
                    </button>
                  )}
                  {dayWos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenDetail("workout", dayWos[0].id)}
                      className="inline-flex items-center gap-1.5 hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                    >
                      <span className="font-semibold text-[var(--accent-tint-fg)]">Workout:</span>
                      <span>{dayWos[0].name}</span>
                    </button>
                  )}
                  {daySpent > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenBudget?.()}
                      className="inline-flex items-center gap-1.5 hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                    >
                      <span className="font-semibold text-[#76ABAE]">Spent:</span>
                      <span>{formatUsdExact(daySpent)}</span>
                    </button>
                  )}
                  {dayGoals.length > 0 && (
                    <button
                      type="button"
                      onClick={() => goalsContent && setSection("goals")}
                      className="inline-flex items-center gap-1.5 hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                    >
                      <span className="font-semibold text-[#7B6D8D]">Goals:</span>
                      <span>{goalsDone}/{dayGoals.length} done</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* All-Day & Daily Items Strip (Events, Bills, Goals, Untimed Workouts — never in 12 AM slot) */}
            {(allDayEvents.length > 0 || dayBills.length > 0 || dayGoals.length > 0 || untimedDayWorkouts.length > 0) && (
              <section className="space-y-2.5 pb-4 border-b border-[var(--divider)]">
                <div className="flex items-center gap-2">
                  <CalendarIcon size={14} className="text-[#4D6D82]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    All Day &amp; Daily Items
                  </p>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#4D6D82] tabular-nums">
                    {allDayEvents.length + dayBills.length + dayGoals.length + untimedDayWorkouts.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {allDayEvents.map(ev => {
                    const c = ev.linkedReview
                      ? "#3B6FD8"
                      : ev.isHoliday
                      ? ev.holidayCategory === "federal"
                        ? "#D99B43"
                        : "#76ABAE"
                      : gColor(groups, ev.groupId);
                    return (
                      <button
                        key={`day-ad-${ev.id}`}
                        type="button"
                        onClick={() => {
                          if (ev.linkedReview) onOpenReview?.(ev.linkedReview.type, ev.linkedReview.date);
                          else onOpenDetail("event", ev.parentId);
                        }}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-left transition-all hover:opacity-90 active:scale-[0.98]"
                        style={{
                          backgroundColor: `${c}1A`,
                          borderColor: `${c}45`,
                          color: c,
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ backgroundColor: c }}
                        />
                        <span className="text-xs font-bold text-[#303841] dark:text-[#EFE8DD]">
                          {ev.title}
                        </span>
                        {ev.linkedReview?.isCompleted && (
                          <span className="text-[10px] font-semibold text-[#76ABAE]">Reviewed ✓</span>
                        )}
                        {ev.location && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                            <MapPin size={10} />
                            {ev.location}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Credit Card Bills Due */}
                  {dayBills.map(({ account, status, remaining }) => {
                    const fg =
                      status === "paid"
                        ? "#76ABAE"
                        : status === "overdue"
                        ? "#5B8DEF"
                        : status === "open_cycle"
                        ? "#5B6570"
                        : "#D99B43";
                    const bg =
                      status === "paid"
                        ? "rgba(118,171,174,0.16)"
                        : status === "overdue"
                        ? "rgba(91, 141, 239,0.18)"
                        : status === "open_cycle"
                        ? "transparent"
                        : "rgba(217,155,67,0.18)";
                    const bd =
                      status === "paid"
                        ? "rgba(118,171,174,0.45)"
                        : status === "overdue"
                        ? "rgba(91, 141, 239,0.45)"
                        : status === "open_cycle"
                        ? "rgba(91,101,112,0.35)"
                        : "rgba(217,155,67,0.45)";
                    const text =
                      status === "paid"
                        ? `✓ Paid: ${account.name}`
                        : status === "overdue"
                        ? `Overdue: ${account.name} · $${remaining.toFixed(0)}`
                        : status === "open_cycle"
                        ? `Due: ${account.name} (open cycle)`
                        : `Due: ${account.name}${remaining > 0 ? ` · $${remaining.toFixed(0)}` : ""}`;
                    return (
                      <button
                        key={`day-bill-${account.id}`}
                        type="button"
                        onClick={() => onOpenBudget?.()}
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-bold transition-all active:scale-[0.98]"
                        style={{ backgroundColor: bg, borderColor: bd, color: fg }}
                      >
                        <CreditCard size={12} />
                        {text}
                      </button>
                    );
                  })}

                  {/* Goals (interactive toggle) */}
                  {dayGoals.map(({ goal, done, isMissed }) => (
                    <button
                      key={`day-goal-${goal.id}`}
                      type="button"
                      onClick={() => {
                        if (onToggleGoalLog) onToggleGoalLog(goal.id, selectedDate);
                        else onOpenDetail("goal", goal.id);
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-bold transition-all active:scale-[0.98]"
                      style={{
                        backgroundColor: done
                          ? "rgba(123,109,141,0.22)"
                          : isMissed
                          ? "rgba(91, 141, 239,0.14)"
                          : "rgba(123,109,141,0.08)",
                        borderColor: done
                          ? "rgba(123,109,141,0.50)"
                          : isMissed
                          ? "rgba(91, 141, 239,0.40)"
                          : "rgba(123,109,141,0.32)",
                        color: done ? "#7B6D8D" : isMissed ? "#5B8DEF" : "#7B6D8D",
                      }}
                    >
                      {done ? <Check size={12} /> : <Target size={12} />}
                      <span>{goal.title}</span>
                      <span className="text-[10px] font-semibold opacity-80">
                        {done ? "Done" : isMissed ? "Missed" : "Pending"}
                      </span>
                    </button>
                  ))}

                  {/* Untimed Workouts */}
                  {untimedDayWorkouts.map(w => (
                    <button
                      key={`day-uwo-${w.id}`}
                      type="button"
                      onClick={() => onOpenDetail("workout", w.id)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-bold bg-[var(--accent-tint)] border-[var(--accent-primary)]/30 text-[var(--accent-tint-fg)] transition-all active:scale-[0.98]"
                    >
                      <Dumbbell size={12} />
                      {w.name}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Untimed / Due Today Tasks Section */}
            {(() => {
              const todayKeyLocal = dKey(todayDate());
              if (dKey(selectedDate) !== todayKeyLocal) return null;
              const { overdue: ovTasks } = partitionPendingTasks(calTasks, todayKeyLocal);
              if (ovTasks.length === 0) return null;
              const isExpanded = overdueExpanded ?? ovTasks.length <= 4;
              return (
                <section className="space-y-2 pb-4 border-b border-[var(--warning)]/25">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setOverdueExpanded(!isExpanded)}
                      className="text-xs font-semibold text-[var(--warning)] tabular-nums flex items-center gap-1.5"
                    >
                      Overdue ({ovTasks.length}) · {isExpanded ? "Hide" : "Show"}
                    </button>
                    {ovTasks.length >= 2 && onMoveTasksToToday && (
                      <button
                        type="button"
                        onClick={() => onMoveTasksToToday(ovTasks.map(t => t.id))}
                        className="text-xs font-semibold text-[var(--accent-tint-fg)] hover:underline"
                      >
                        Move All to Today
                      </button>
                    )}
                  </div>
                  {isExpanded && (
                    <div className="divide-y divide-[var(--divider)]">
                      {ovTasks.map(t => (
                        <div key={`cal-ov-${t.id}`} className="py-2 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onToggleTask(t.id, t.dueDate || selectedDateStr);
                            }}
                            aria-label="Mark overdue task complete"
                            className="w-5 h-5 rounded-full border-2 border-[var(--warning)]/60 flex-shrink-0"
                          />
                          <button
                            type="button"
                            onClick={() => onOpenDetail("task", t.id)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <p className="text-sm font-medium text-[var(--text-primary)] truncate">{t.title}</p>
                            <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--warning-tint)] text-[var(--warning)] tabular-nums mt-0.5">
                              {formatOverdueLabel(t, todayKeyLocal)}
                            </span>
                          </button>
                          {onMoveTasksToToday && (
                            <button
                              type="button"
                              onClick={() => onMoveTasksToToday([t.id])}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--divider)] text-[var(--text-primary)] flex-shrink-0"
                            >
                              Move to Today
                            </button>
                          )}
                          {onTimeBlockTask && (
                            <button
                              type="button"
                              onClick={() => setTimeBlockTaskTarget(t)}
                              className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] flex-shrink-0"
                            >
                              Block
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })()}
            {(() => {
              const standaloneDueSubtasks = showEventsLayer
                ? getSubtasksDueOnDate(calTasks, selectedDateStr).filter(entry => !entry.parentOnSameDate)
                : [];
              const dayTxCount = budgetTransactions.filter(t => t.date === dKey(selectedDate)).length;
              return (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Check size={14} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Untimed &amp; Anytime Items
                  </p>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[var(--card-bg)] border border-[var(--divider)] text-[#76ABAE] tabular-nums">
                    {untimedDayTasks.length + standaloneDueSubtasks.length + dayTxCount}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onModal("event")}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#4D6D82] active:scale-[0.97] transition-all"
                  >
                    <Plus size={12} className="text-[#4D6D82]" /> Event
                  </button>
                  <button
                    type="button"
                    onClick={() => onModal("task")}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all"
                  >
                    <Plus size={12} className="text-[#76ABAE]" /> Task
                  </button>
                </div>
              </div>

              {untimedDayTasks.length === 0 && standaloneDueSubtasks.length === 0 ? (
                <div className="py-4 px-4 rounded-2xl border border-dashed border-[var(--divider)] text-xs text-[#5B6570] dark:text-[#9AA5B1] flex items-center justify-between">
                  <span>No untimed tasks due on this day.</span>
                  <button
                    type="button"
                    onClick={() => onModal("task")}
                    className="font-semibold text-[#76ABAE] hover:underline"
                  >
                    + Add Task
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {untimedDayTasks.map(t => {
                    const c = gColor(groups, t.groupId);
                    const st = subtaskStats(t.subtasks);
                    const isDone = isTaskCompletedOnDate(t, selectedDateStr);
                    return (
                      <div key={t.id} className="py-2.5 space-y-1.5">
                        <div
                          onClick={() => onOpenDetail("task", t.id)}
                          className="flex items-center gap-3 cursor-pointer group"
                        >
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onToggleTask(t.id, selectedDateStr);
                          }}
                          aria-label={`Toggle ${t.title}`}
                          className="w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-all active:scale-[0.92]"
                          style={{
                            borderColor: isDone ? "#76ABAE" : c,
                            backgroundColor: isDone ? "#76ABAE" : "transparent",
                          }}
                        >
                          {isDone && <Check size={11} className="text-white animate-check-pop" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium truncate transition-colors ${
                              isDone
                                ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                                : "text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE]"
                            }`}
                          >
                            {t.title}
                          </p>
                          {t.groupId && gName(groups, t.groupId) !== "None" && (
                            <p className="text-[11px] font-medium mt-0.5" style={{ color: c }}>
                              {gName(groups, t.groupId)}
                            </p>
                          )}
                        </div>
                        {st && (
                          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            {st.done}/{st.total}
                          </span>
                        )}
                        {!isDone && onTimeBlockTask && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setTimeBlockTaskTarget(t);
                            }}
                            title="Time-block task"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] flex-shrink-0"
                          >
                            <Clock size={10} /> Block
                          </button>
                        )}
                        {!isDone && onStartFocus && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onStartFocus({ kind: "task", id: t.id, title: t.title });
                            }}
                            title="Start Focus Timer"
                            className="w-7 h-7 rounded-full flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] flex-shrink-0"
                          >
                            <Timer size={12} />
                          </button>
                        )}
                        </div>
                        {/* Indented interactive subtasks */}
                        {t.subtasks && t.subtasks.length > 0 && (
                          <div className="pl-8 space-y-1">
                            {t.subtasks.map(sub => (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onToggleSubtask?.(t.id, sub.id);
                                }}
                                className="w-full flex items-center gap-2 py-0.5 text-left group/sub"
                              >
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${
                                    sub.done
                                      ? "bg-[#76ABAE] border-[#76ABAE] text-white"
                                      : "border-[var(--divider)] group-hover/sub:border-[#76ABAE]"
                                  }`}
                                >
                                  {sub.done && <Check size={10} strokeWidth={2.5} />}
                                </span>
                                <span
                                  className={`text-xs ${
                                    sub.done
                                      ? "line-through text-[var(--text-secondary)]"
                                      : "text-[var(--text-primary)]"
                                  }`}
                                >
                                  {sub.title}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {standaloneDueSubtasks.map(entry => {
                    const c = gColor(groups, entry.parentTask.groupId);
                    return (
                      <div
                        key={`dsub-${entry.parentTask.id}-${entry.subtask.id}`}
                        className="py-2.5 flex items-center gap-3 group"
                      >
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onToggleSubtask?.(entry.parentTask.id, entry.subtask.id);
                          }}
                          aria-label={`Toggle subtask ${entry.subtask.title}`}
                          className="w-5 h-5 rounded border-2 flex-shrink-0 flex items-center justify-center transition-all active:scale-[0.92]"
                          style={{
                            borderColor: entry.subtask.done ? "#76ABAE" : c,
                            backgroundColor: entry.subtask.done ? "#76ABAE" : "transparent",
                          }}
                        >
                          {entry.subtask.done && <Check size={11} className="text-white animate-check-pop" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDetail("task", entry.parentTask.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p
                            className={`text-sm font-medium truncate transition-colors ${
                              entry.subtask.done
                                ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                                : "text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE]"
                            }`}
                          >
                            {entry.subtask.title}
                          </p>
                          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] truncate mt-0.5">
                            From: {entry.parentTask.title}
                          </p>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Expenses & Income logged on this date inside Untimed & Anytime Items */}
              {(() => {
                const dk = dKey(selectedDate);
                const dayTxs = budgetTransactions.filter(t => t.date === dk);
                if (dayTxs.length === 0) return null;
                return (
                  <div className="divide-y divide-[var(--divider)] border-b border-[var(--divider)]">
                    {dayTxs.map(t => {
                      const isIncome = t.type === "income";
                      return (
                        <button
                          key={`uai-tx-${t.id}`}
                          type="button"
                          onClick={() => onOpenBudget?.()}
                          className="w-full py-2 flex items-center justify-between gap-3 text-left hover:opacity-90 transition-opacity"
                        >
                          <span className="text-sm font-medium text-[var(--text-primary)] whitespace-normal break-words">
                            {t.description || (isIncome ? "Income" : "Expense")}
                          </span>
                          <span
                            className={`text-xs font-semibold tabular-nums flex-shrink-0 ${
                              isIncome ? "text-[#76ABAE]" : "text-[var(--warning)]"
                            }`}
                          >
                            {isIncome ? `+${formatUsdExact(t.amount)}` : formatUsdExact(-t.amount)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}
            </section>
              );
            })()}

            {/* 24-Hour Scrollable Timeline */}
            <section className="pt-4 border-t border-[var(--divider)] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock size={14} className="text-[#4D6D82]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Hourly Schedule · 12 AM – 11:59 PM
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                  {isToday(selectedDate) ? "Live Time" : "8:00 AM Focus"}
                </span>
              </div>

              <div
                ref={dayScrollRef}
                className="rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/55 dark:bg-[#151B23]/65 overflow-y-auto overflow-x-hidden"
                style={{ height: 520, scrollbarWidth: "none" }}
              >
                <div className="p-3">
                  <DayTimeline
                    items={timelineItems}
                    nowMin={isToday(selectedDate) ? nowMinutes : undefined}
                    onItemClick={(id, type) => {
                      if (type === "event") {
                        const rev = dayReviewEvents.find(r => r.id === id);
                        if (rev?.linkedReview) {
                          onOpenReview?.(rev.linkedReview.type, rev.linkedReview.date);
                          return;
                        }
                      }
                      onOpenDetail(
                        type === "event" ? "event" : type === "workout" ? "workout" : "task",
                        id
                      );
                    }}
                  />
                </div>
              </div>
            </section>

            {/* Logged Meals Quick Row for Day View (Click opens itemized Meal Detail Pop-Up) */}
            {(() => {
              const dk = dKey(selectedDate);
              const dayMealsList = calMeals.filter(m => m.date === dk);
              if (dayMealsList.length === 0) return null;
              const slots: ("breakfast" | "lunch" | "snack" | "dinner")[] = ["breakfast", "lunch", "snack", "dinner"];
              const slotDefaultTime: Record<string, string> = {
                breakfast: "8:00 AM",
                lunch: "12:00 PM",
                snack: "3:00 PM",
                dinner: "6:00 PM",
              };
              const grouped = slots
                .map(slot => {
                  const items = dayMealsList.filter(m => m.mealType === slot);
                  const cal = items.reduce((s, m) => s + (Number(m.calories) || 0), 0);
                  const pro = Math.round(items.reduce((s, m) => s + (Number(m.protein) || 0), 0));
                  const timeLbl = items[0]?.time ? m2d(t2m(items[0].time)) : slotDefaultTime[slot];
                  return { slot, items, cal, pro, timeLbl };
                })
                .filter(g => g.items.length > 0);
              return (
                <section className="space-y-2 pt-3 border-t border-[var(--divider)]">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">Meals on Timeline</p>
                  <div className="divide-y divide-[var(--divider)]">
                    {grouped.map(g => (
                      <button
                        key={`day-meal-${g.slot}`}
                        type="button"
                        onClick={() => setSelectedMealSlot(g.slot)}
                        className="w-full py-2 flex items-center justify-between gap-3 text-left hover:opacity-90 transition-opacity"
                      >
                        <div className="min-w-0">
                          <span className="text-sm font-medium capitalize text-[var(--text-primary)]">{g.slot}</span>
                          <span className="text-xs text-[var(--text-secondary)] ml-2 tabular-nums">{g.timeLbl}</span>
                        </div>
                        <span className="text-xs font-semibold text-[var(--accent-tint-fg)] tabular-nums flex-shrink-0">
                          {g.cal} kcal · {g.pro}g P
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })()}
          </div>
        )}
      </div>

      {/* Meal Slot Detail Pop-Up */}
      {selectedMealSlot && (() => {
        const dk = dKey(selectedDate);
        const items = calMeals.filter(m => m.date === dk && m.mealType === selectedMealSlot);
        const totalCal = items.reduce((s, m) => s + (Number(m.calories) || 0), 0);
        const totalPro = Math.round(items.reduce((s, m) => s + (Number(m.protein) || 0), 0));
        const totalCarb = Math.round(items.reduce((s, m) => s + (Number(m.carbs) || 0), 0));
        const totalFat = Math.round(items.reduce((s, m) => s + (Number(m.fat) || 0), 0));
        return (
          <ModalPortal onClose={() => setSelectedMealSlot(null)}>
            <div
              className="w-full md:max-w-sm rounded-t-2xl md:rounded-2xl bg-[var(--modal-bg)] border border-[var(--divider)] p-5 space-y-4 shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold capitalize text-[var(--text-primary)]">{selectedMealSlot}</h3>
                  <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                    {totalCal} kcal · {totalPro}g P · {totalCarb}g C · {totalFat}g F
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMealSlot(null)}
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  aria-label="Close meal details"
                >
                  <Plus size={18} className="rotate-45" />
                </button>
              </div>
              <div className="divide-y divide-[var(--divider)] max-h-60 overflow-y-auto">
                {items.map(it => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setSelectedMealSlot(null);
                      onOpenDetail("meal", it.id);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] whitespace-normal break-words">{it.name}</p>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {it.servings ? `${it.servings}× ` : ""}{it.servingUnit || "serving"} · {Math.round(it.protein)}P / {Math.round(it.carbs)}C / {Math.round(it.fat)}F
                      </p>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)] flex-shrink-0">
                      {it.calories} kcal
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMealSlot(null);
                    onOpenHealth?.();
                  }}
                  className="btn-primary flex-1 py-2.5 text-sm"
                >
                  Open in Health → Nutrition
                </button>
              </div>
            </div>
          </ModalPortal>
        );
      })()}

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
      </>
      )}
    </div>
  );
}

// ─── Editorial 24h Day Timeline ───────────────────────────────────────────────
function DayTimeline({
  items,
  nowMin,
  onItemClick,
}: {
  items: TimelineEntry[];
  nowMin?: number;
  onItemClick: (id: string, type: TimelineEntry["type"]) => void;
}) {
  const laidOut = layoutTimelineEntries(items);
  const hours = Array.from({ length: 24 }, (_, h) => h);

  return (
    <div className="relative" style={{ height: TL_HEIGHT, minHeight: TL_HEIGHT }}>
      {hours.map(h => (
        <div
          key={h}
          className="absolute left-0 right-0 flex items-start gap-2.5"
          style={{ top: h * 60 }}
        >
          <span className="w-12 text-right flex-shrink-0 leading-none text-[10px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] tabular-nums pt-0.5">
            {h === 12 ? "12 PM" : h > 12 ? `${h - 12} PM` : h === 0 ? "12 AM" : `${h} AM`}
          </span>
          <div className="flex-1 border-t border-[var(--divider)] mt-1" />
        </div>
      ))}

      {nowMin !== undefined && nowMin >= TL_START && nowMin < TL_END && (
        <div
          className="absolute left-0 right-0 flex items-center z-20 pointer-events-none"
          style={{ top: nowMin }}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)] flex-shrink-0 ml-[46px]" />
          <div className="flex-1 h-[1.5px] bg-[var(--accent-primary)]" />
        </div>
      )}

      {laidOut.map(item => {
        const top = item.startMin;
        const height = Math.max(item.endMin - item.startMin, 28);
        const isTask = item.type === "task";
        const isEvent = item.type === "event";
        return (
          <button
            key={`${item.type}-${item.id}`}
            type="button"
            onClick={() => onItemClick(item.id, item.type)}
            style={{
              position: "absolute",
              top,
              height,
              left: `calc(54px + ${item.col / item.totalCols} * (100% - 54px))`,
              width: `calc(${1 / item.totalCols} * (100% - 54px) - 4px)`,
              borderLeft: `3.5px solid ${item.color}`,
            }}
            className={[
              "text-left rounded-xl px-2.5 py-1 border border-[var(--divider)] overflow-hidden transition-all hover:border-[#76ABAE] active:scale-[0.99]",
              isEvent || item.type === "workout"
                ? "bg-[#F7F3EC] dark:bg-[#26303D]"
                : "bg-[#EFE8DD] dark:bg-[#1B222C]",
              item.done ? "opacity-50" : "",
            ].join(" ")}
          >
            <div className="flex items-center gap-1.5 h-full min-w-0">
              {isTask && (
                <span
                  className="w-3.5 h-3.5 rounded-full border flex-shrink-0 flex items-center justify-center"
                  style={{
                    borderColor: item.color,
                    backgroundColor: item.done ? item.color : "transparent",
                  }}
                >
                  {item.done && <Check size={8} className="text-white" />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-semibold truncate text-[#303841] dark:text-[#EFE8DD] ${
                    item.done ? "line-through" : ""
                  }`}
                >
                  {item.title}
                </p>
                {height >= 36 && (
                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums truncate flex items-center gap-1">
                    <span>
                      {m2d(item.startMin)}
                      {isEvent ? ` – ${m2d(item.endMin)}` : ""}
                    </span>
                    {item.location ? (
                      <span className="inline-flex items-center gap-0.5 truncate">
                        · <MapPin size={9} className="inline flex-shrink-0" /> {item.location}
                      </span>
                    ) : item.subtitle ? (
                      <span className="truncate">· {item.subtitle}</span>
                    ) : null}
                  </p>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
