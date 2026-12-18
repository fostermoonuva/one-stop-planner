import {
  Dumbbell, Wallet,
  Check, Calendar, Target, Play,
  ChevronLeft, ChevronRight,
  Flame, Plus, ArrowRight,
} from "lucide-react";
import type {
  CalEvent, CalTask, CalMeal, CalWorkout, CalGoal, GoalLog,
  Group, ActiveWO, Subtask, DetailKind, ModalKind, Screen,
} from "../app/App";
import type { BudgetCategory, BudgetTransaction } from "./BudgetView";
import {
  dKey, isToday, t2m, m2d, addDays, todayDate,
  eventApplies, taskApplies, goalApplies,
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
}

// ─── Progress Ring ─────────────────────────────────────────────────────────────

function ProgressRing({ pct, color, label, subtitle, onClick }: {
  pct: number; color: string; label: string; subtitle: string; onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center rounded-2xl p-3 glass-card-interactive cursor-pointer hover:border-black/15 dark:hover:border-white/15 active:scale-[0.98] transition-all duration-200"
    >
      <svg viewBox="0 0 36 36" style={{ width: 52, height: 52 }}>
        <path
          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
          fill="none" stroke="rgba(28,36,33,.08)" strokeWidth="3.5"
          className="dark:stroke-white/10"
        />
        <path
          d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
          fill="none" stroke={color} strokeWidth="3.5"
          strokeDasharray={`${pct},100`} strokeLinecap="round"
        />
        <text x="18" y="20.5" fontSize="7" textAnchor="middle"
          className="fill-[#141715] dark:fill-[#F4F6F5] tabular-nums" fontWeight={700}>{pct}%</text>
      </svg>
      <p className="text-[#141715] dark:text-[#F4F6F5] font-bold text-[11px] mt-1.5">{label}</p>
      <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums text-[11px] mt-0.5">{subtitle}</p>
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

function MacroBar({ label, value, target, color }: {
  label: string; value: number; target: number; color: string;
}) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 whitespace-nowrap">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A] truncate">{label}</span>
        <span className="text-xs font-bold tabular-nums text-[#141715] dark:text-[#F4F6F5] flex-shrink-0">{value}{target > 0 ? ` / ${target}` : ""}</span>
      </div>
      <div className="h-2 rounded-full bg-[#F3F1EC] dark:bg-[#1E2723]">
        <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: color, minWidth: 2 }} />
      </div>
    </div>
  );
}

// ─── Subtask badge (inline, self-contained) ────────────────────────────────────

function SubtaskBadge({ subtasks, accentColor = "#0D9488" }: {
  subtasks: Subtask[] | undefined; accentColor?: string;
}) {
  const stats = subtaskStats(subtasks);
  if (!stats) return null;
  return (
    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0 tabular-nums"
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
}: ExecutiveCommandCenterProps) {
  const now = new Date();
  const NowMin = now.getHours() * 60 + now.getMinutes();

  // ── Today's items ────────────────────────────────────────────────────────────
  const eventsOnDay   = calEvents.filter(e => eventApplies(e, selectedDate));
  const workoutsOnDay = calWorkouts.filter(w => w.date === dKey(selectedDate));
  const timedTasks    = calTasks.filter(t => taskApplies(t, selectedDate) && t.dueTime);
  const untimedTasks  = calTasks.filter(t => taskApplies(t, selectedDate) && !t.dueTime);
  const todaysGoals   = calGoals.filter(g => goalApplies(g, selectedDate));
  const todaysMeals   = calMeals.filter(m => m.date === dKey(selectedDate));

  // ── Metric ring calculations ─────────────────────────────────────────────────
  const totalTasks = timedTasks.length + untimedTasks.length;
  const completedTasks = timedTasks.concat(untimedTasks).filter(t => t.done).length;
  const tasksPct = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  const activeGoals = todaysGoals.length;
  const completedGoals = todaysGoals.filter(g =>
    goalLogs.some(l => l.goalId === g.id && l.date === dKey(selectedDate))
  ).length;
  const goalsPct = activeGoals === 0 ? 0 : Math.round((completedGoals / activeGoals) * 100);

  const eventCount = eventsOnDay.length + workoutsOnDay.length;
  const passedEvents =
    eventsOnDay.filter(e => t2m(e.endTime) && isToday(selectedDate) ? t2m(e.endTime) <= NowMin : false).length +
    workoutsOnDay.filter(w => t2m(w.endTime) && isToday(selectedDate) ? t2m(w.endTime) <= NowMin : false).length;
  const eventsPct = eventCount === 0 ? 0 : Math.round((passedEvents / eventCount) * 100);

  // ── Up Next: immediate next event or high-priority task ──────────────────────
  type UpcomingItem = {
    id: string; title: string; startMin: number; endMin: number;
    type: "event" | "task" | "workout"; color: string; done: boolean;
  };
  const upcoming: UpcomingItem[] = [
    ...eventsOnDay.map(e => ({
      id: e.id, title: e.title,
      startMin: t2m(e.startTime), endMin: t2m(e.endTime) || t2m(e.startTime) + 60,
      type: "event" as const, color: gColor(groups, e.groupId), done: false,
    })),
    ...workoutsOnDay.map(w => ({
      id: w.id, title: w.name,
      startMin: t2m(w.startTime), endMin: t2m(w.endTime) || t2m(w.startTime) + 60,
      type: "workout" as const, color: "#EA580C", done: false,
    })),
    ...timedTasks.filter(t => !t.done).map(t => ({
      id: t.id, title: t.title,
      startMin: t2m(t.dueTime), endMin: t2m(t.dueTime) + 30,
      type: "task" as const, color: gColor(groups, t.groupId), done: t.done,
    })),
  ].sort((a, b) => a.startMin - b.startMin);

  const nextItem = upcoming.find(item => item.startMin >= NowMin) ?? upcoming[0];

  // ── Today's Highlights: remaining uncompleted items ────────────────────────────
  const remainingTasks = [...timedTasks.filter(t => !t.done), ...untimedTasks.filter(t => !t.done)];
  const remainingEvents = eventsOnDay.filter(e => {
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
  const totCal  = todaysMeals.reduce((a, m) => a + m.calories, 0);
  const totPro  = todaysMeals.reduce((a, m) => a + m.protein, 0);
  const totCarb = todaysMeals.reduce((a, m) => a + m.carbs, 0);
  const totFat  = todaysMeals.reduce((a, m) => a + m.fat, 0);

  const CAL_TARGET = 2000, PRO_TARGET = 150, CARB_TARGET = 250, FAT_TARGET = 70;

  // ── Budget Calculations ──────────────────────────────────────────────────────
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthBudgetTransactions = budgetTransactions.filter(t => t.date.startsWith(currentMonth));
  
  const categorySpending = budgetCategories.map(cat => {
    const spent = monthBudgetTransactions
      .filter(t => t.categoryId === cat.id && t.type === "expense")
      .reduce((sum, t) => sum + t.amount, 0);
    const remaining = Math.max(0, cat.monthlyCap - spent);
    const percent = cat.monthlyCap > 0 ? Math.min((spent / cat.monthlyCap) * 100, 100) : 0;
    return { ...cat, spent, remaining, percent };
  });

  const totalBudget = budgetCategories.reduce((sum, cat) => sum + cat.monthlyCap, 0);
  const totalSpent = categorySpending.reduce((sum, cat) => sum + cat.spent, 0);
  const totalRemaining = totalBudget - totalSpent;

  // ── Habit Streaks ────────────────────────────────────────────────────────────
  const todayGoalsWithStreak = todaysGoals.map(g => ({
    goal: g,
    streak: calculateStreak(g, goalLogs, selectedDate),
  }));
  const dailyScore = Math.round((tasksPct + goalsPct + eventsPct) / 3);
  const activeStreak = Math.max(0, ...calGoals.map(g => calculateStreak(g, goalLogs, selectedDate)));

  // ── Toggle task ──────────────────────────────────────────────────────────────
  const toggleTask = (id: string) =>
    setCalTasks(prev => prev.map(t => t.id === id ? { ...t, done: !t.done } : t));

  // ── Greeting ─────────────────────────────────────────────────────────────────
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex flex-col h-full overflow-hidden">

      {/* ── Header ── */}
      <div className="px-5 pt-10 pb-2 flex-shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F3F1EC] dark:bg-[#1E2723] active:scale-[0.98] transition-transform">
            <ChevronLeft size={15} className="text-[#5C6460] dark:text-[#94A09A]" />
          </button>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
              {DF[selectedDate.getDay()]}
            </p>
            <h1 className="text-[#141715] dark:text-[#F4F6F5] font-bold leading-none tracking-tight" style={{ fontSize: 20 }}>
              {MF[selectedDate.getMonth()]} {selectedDate.getDate()}
            </h1>
          </div>
          <button onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F3F1EC] dark:bg-[#1E2723] active:scale-[0.98] transition-transform">
            <ChevronRight size={15} className="text-[#5C6460] dark:text-[#94A09A]" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          {!isToday(selectedDate) && (
            <button onClick={() => setSelectedDate(todayDate())}
              className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#2D5A27]/12 dark:bg-[#4ADE80]/15 text-[#2D5A27] dark:text-[#4ADE80] active:scale-[0.98] transition-transform">
              Today
            </button>
          )}
        </div>
      </div>

      {/* Greeting */}
      <div className="px-5 pb-2 flex-shrink-0">
        <p className="text-[#141715] dark:text-[#F4F6F5] font-bold tracking-tight" style={{ fontSize: 18 }}>
          {greeting}, <span className="capitalize">{username}</span>
        </p>
      </div>

      {/* ── Daily Momentum Strip ── */}
      <div className="px-5 pb-3 flex-shrink-0 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2D5A27]/10 dark:bg-[#4ADE80]/15 text-[#2D5A27] dark:text-[#4ADE80] text-xs font-semibold tabular-nums">
          Daily Score: {dailyScore}%
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EA580C]/10 text-[#EA580C] dark:text-[#FB923C] text-xs font-semibold tabular-nums">
          <Flame size={13} />
          {activeStreak}d streak
        </span>
      </div>

      {/* ── Metric Rings ── */}
      <div className="px-4 pb-3 flex-shrink-0">
        <div className="grid grid-cols-3 gap-3 max-w-sm">
          <ProgressRing
            pct={tasksPct}
            color="var(--color-task)"
            label="Tasks"
            subtitle={`${completedTasks}/${totalTasks}`}
            onClick={() => totalTasks === 0 ? onModal?.("task") : onNavigate?.("calendar")}
          />
          <ProgressRing
            pct={goalsPct}
            color="var(--color-goal)"
            label="Goals"
            subtitle={`${completedGoals}/${activeGoals}`}
            onClick={() => activeGoals === 0 ? onModal?.("goal") : onNavigate?.("goals")}
          />
          <ProgressRing
            pct={eventsPct}
            color="var(--color-event)"
            label="Events"
            subtitle={`${passedEvents}/${eventCount}`}
            onClick={() => eventCount === 0 ? onModal?.("event") : onNavigate?.("calendar")}
          />
        </div>
      </div>

      {/* ── Responsive Bento Grid Dashboard ── */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 md:pb-6 space-y-4" style={{ scrollbarWidth: "none" }}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 items-start">

          {/* ── Left Column (Main Focus) ── */}
          <div className="md:col-span-1 lg:col-span-7 space-y-5">

            {/* Up Next Card */}
            <div className="rounded-2xl p-4 glass-card-interactive">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
                Up Next
              </p>
              {nextItem ? (
                <div className="mt-2 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: `${nextItem.color}1F` }}>
                    {nextItem.type === "event" ? (
                      <Calendar size={15} style={{ color: nextItem.color }} />
                    ) : nextItem.type === "workout" ? (
                      <Dumbbell size={15} style={{ color: nextItem.color }} />
                    ) : (
                      <Check size={15} style={{ color: nextItem.color }} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-[#141715] dark:text-[#F4F6F5]">{nextItem.title}</p>
                    <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 11, marginTop: 2 }}>
                      {m2d(nextItem.startMin)} – {m2d(nextItem.endMin)} · {nextItem.type}
                    </p>
                  </div>
                  <button
                    onClick={() => onDetail(nextItem.type === "event" ? "event" : nextItem.type === "workout" ? "workout" : "task", nextItem.id)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold active:scale-[0.98] transition-transform"
                    style={{ backgroundColor: `${nextItem.color}1F`, color: nextItem.color }}>
                    Open
                  </button>
                </div>
              ) : (
                <div className="mt-3 flex flex-col items-center justify-center py-4 gap-2.5 text-center">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center bg-[#2563EB]/10">
                    <Calendar size={18} className="text-[#2563EB] dark:text-[#60A5FA]" />
                  </div>
                  <p className="text-[#5C6460] dark:text-[#94A09A] text-xs">Nothing coming up next</p>
                  <button
                    type="button"
                    onClick={() => onModal?.("event")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] active:scale-[0.98] transition-all duration-200"
                  >
                    <Plus size={13} /> Schedule Event
                  </button>
                </div>
              )}
            </div>

            {/* Today's Highlights */}
            <div className="rounded-2xl p-4 glass-card">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
                Today's Highlights
              </p>
              {(remainingTasks.length === 0 && remainingEvents.length === 0 && remainingWorkouts.length === 0 && remainingGoals.length === 0) ? (
                <div className="mt-3 flex flex-col items-center justify-center h-20 gap-2">
                  <Check size={20} className="text-[#059669] dark:text-[#34D399]" />
                  <p className="text-xs font-semibold text-[#059669] dark:text-[#34D399]">All caught up!</p>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  {/* Remaining tasks */}
                  {remainingTasks.map(t => (
                    <div key={t.id} onClick={() => onDetail("task", t.id)}
                      className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left glass-card-interactive"
                      style={{ cursor: "pointer" }}>
                      <button
                        onClick={e => { e.stopPropagation(); toggleTask(t.id); }}
                        className="w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 active:scale-[0.98] transition-transform"
                        style={{
                          borderColor: gColor(groups, t.groupId),
                          backgroundColor: t.done ? gColor(groups, t.groupId) : "transparent",
                        }}>
                        {t.done && <Check size={10} className="text-white" />}
                      </button>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#141715] dark:text-[#F4F6F5]"
                          style={{ textDecoration: t.done ? "line-through" : "none" }}>{t.title}</p>
                      </div>
                      <SubtaskBadge subtasks={t.subtasks} accentColor={gColor(groups, t.groupId)} />
                      {t.groupId && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: `${gColor(groups, t.groupId)}1F`, color: gColor(groups, t.groupId) }}>
                          {gName(groups, t.groupId)}
                        </span>
                      )}
                    </div>
                  ))}

                  {/* Remaining events */}
                  {remainingEvents.map(e => (
                    <div key={e.id} onClick={() => onDetail("event", e.id)}
                      className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left glass-card-interactive"
                      style={{ cursor: "pointer" }}>
                      <div className="w-4 h-4 rounded-full flex-shrink-0"
                        style={{ backgroundColor: gColor(groups, e.groupId) }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#141715] dark:text-[#F4F6F5]">{e.title}</p>
                        <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10, marginTop: 1 }}>
                          {m2d(t2m(e.startTime))} – {m2d(t2m(e.endTime))}
                        </p>
                      </div>
                      {e.groupId && (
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
                      className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left glass-card-interactive"
                      style={{ cursor: "pointer" }}>
                      <div className="w-4 h-4 rounded-full flex-shrink-0 bg-[#EA580C] dark:bg-[#FB923C]" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#141715] dark:text-[#F4F6F5]">{w.name}</p>
                        <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10, marginTop: 1 }}>
                          {m2d(t2m(w.startTime))} – {m2d(t2m(w.endTime))}
                        </p>
                      </div>
                    </div>
                  ))}

                  {/* Remaining goals */}
                  {remainingGoals.map(g => (
                    <div key={g.id} onClick={() => onDetail("goal", g.id)}
                      className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left glass-card-interactive"
                      style={{ cursor: "pointer" }}>
                      <Target size={14} style={{ color: gColor(groups, g.groupId) }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#141715] dark:text-[#F4F6F5]">{g.title}</p>
                        <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10, marginTop: 1 }}>
                          {g.amount} {g.unit} · {g.days.map(d => DS[d]).join(", ")}
                        </p>
                      </div>
                      <button
                        onClick={e => { e.stopPropagation(); toggleGoalLog(g.id, selectedDate); }}
                        className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-transform duration-200 active:scale-[0.98]"
                        style={{ borderColor: gColor(groups, g.groupId) }}>
                        <Check size={10} className="text-white" style={{ display: "none" }} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* ── Right Column (Life Snapshot) ── */}
          <div className="md:col-span-1 lg:col-span-5 space-y-5">

            {/* Fitness & Nutrition */}
            <div className="rounded-2xl p-4 glass-card">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
                Fitness & Nutrition
              </p>

              {/* Workout */}
              <div className="mt-3">
                {activeWorkout ? (
                  <div className="rounded-xl p-3 flex items-center gap-3 bg-[#EA580C]/10 border border-[#EA580C]/25">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-[#EA580C]/15">
                      <Dumbbell size={14} className="text-[#EA580C] dark:text-[#FB923C]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[#141715] dark:text-[#F4F6F5] font-semibold text-sm truncate">{activeWorkout.name}</p>
                      <p className="text-[10px] font-medium text-[#EA580C] dark:text-[#FB923C] tabular-nums">In progress · {activeWorkout.exercises.length} exercises</p>
                    </div>
                    <Play size={12} className="text-[#EA580C] dark:text-[#FB923C]" />
                  </div>
                ) : todaysWorkout && !activeWorkout && (
                  <div className="rounded-xl p-3 flex items-center gap-3 bg-[#EA580C]/10">
                    <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 bg-[#EA580C]/15">
                      <Dumbbell size={14} className="text-[#EA580C] dark:text-[#FB923C]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[#141715] dark:text-[#F4F6F5] font-semibold text-sm truncate">
                        {workoutsOnDay.length > 0 ? workoutsOnDay[0].name : "No workout today"}
                      </p>
                      {workoutsOnDay.length > 0 && (
                        <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10 }}>
                          {m2d(t2m(workoutsOnDay[0].startTime))} – {m2d(t2m(workoutsOnDay[0].endTime))}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {!activeWorkout && workoutsOnDay.length === 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onModal?.("meal")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-[#F3F1EC] dark:bg-[#1E2723] text-[#141715] dark:text-[#F4F6F5] border border-black/[0.06] dark:border-white/[0.08] hover:border-black/15 dark:hover:border-white/15 active:scale-[0.98] transition-all duration-200"
                    >
                      <Plus size={13} className="text-[#EA580C] dark:text-[#FB923C]" /> Log Meal
                    </button>
                    <button
                      type="button"
                      onClick={() => onModal?.("startWorkout")}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] active:scale-[0.98] transition-all duration-200"
                    >
                      <Play size={12} fill="currentColor" /> Start Workout
                    </button>
                  </div>
                )}
              </div>

              {/* Nutrition bars */}
              <div className="mt-4 space-y-3">
                <MacroBar label="Calories" value={totCal} target={CAL_TARGET} color="var(--color-meal)" />
                <MacroBar label="Protein"  value={totPro}  target={PRO_TARGET}  color="var(--color-task)" />
                <MacroBar label="Carbs"    value={totCarb} target={CARB_TARGET} color="var(--color-event)" />
                <MacroBar label="Fat"      value={totFat}  target={FAT_TARGET}  color="var(--color-goal)" />
              </div>
            </div>

            {/* Habit Streaks */}
            <div className="rounded-2xl p-4 glass-card">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
                Habit Streaks
              </p>
              {todayGoalsWithStreak.length === 0 ? (
                <div className="mt-3 flex flex-col items-center justify-center py-4 gap-2.5 text-center">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center bg-[#7C3AED]/10">
                    <Target size={18} className="text-[#7C3AED] dark:text-[#A78BFA]" />
                  </div>
                  <p className="text-[#5C6460] dark:text-[#94A09A] text-xs">No daily goals for today</p>
                  <button
                    type="button"
                    onClick={() => onModal?.("goal")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] active:scale-[0.98] transition-all duration-200"
                  >
                    <Plus size={13} /> Add Daily Goal
                  </button>
                </div>
              ) : (
                <div className="mt-2 space-y-2">
                  {todayGoalsWithStreak.map(({ goal, streak }) => {
                    const c = gColor(groups, goal.groupId);
                    const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dKey(selectedDate));
                    return (
                       <div key={goal.id} onClick={() => onDetail("goal", goal.id)}
                         className="flex items-center justify-between rounded-xl px-3 py-2.5 glass-card-interactive"
                         style={{ cursor: "pointer", opacity: logged ? 0.7 : 1 }}>
                         <div className="flex items-center gap-2.5 min-w-0">
                           <div className="w-6 h-6 rounded-full flex-shrink-0" style={{ backgroundColor: `${c}20` }} />
                           <div className="flex-1 min-w-0">
                             <p className="text-[#141715] dark:text-[#F4F6F5] font-semibold text-sm truncate"
                               style={{ textDecoration: logged ? "line-through" : "none" }}>{goal.title}</p>
                             <p className="text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10, marginTop: 1 }}>
                               {goal.amount} {goal.unit}
                             </p>
                           </div>
                         </div>
                         <div className="flex items-center gap-2 flex-shrink-0">
                           {streak > 0 && (
                             <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums px-2 py-0.5 rounded-full bg-[#EA580C]/10 text-[#EA580C] dark:text-[#FB923C]">
                               <Flame size={11} /> {streak}d
                             </span>
                           )}
                           <button
                             type="button"
                             aria-label={logged ? `Uncheck ${goal.title}` : `Complete ${goal.title}`}
                             onClick={e => { e.stopPropagation(); toggleGoalLog(goal.id, selectedDate); }}
                             className="w-7 h-7 rounded-full border-2 flex items-center justify-center transition-transform duration-200 active:scale-[0.98]"
                             style={{ borderColor: c, backgroundColor: logged ? c : "transparent" }}>
                             {logged ? <Check size={12} className="text-white" /> : <span className="w-2 h-2 rounded-full" style={{ backgroundColor: `${c}45` }} />}
                           </button>
                         </div>
                       </div>
                     );
                  })}
                </div>
              )}
            </div>

            {/* Budget Highlights */}
            <div className="rounded-2xl p-4 glass-card">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full flex items-center justify-center bg-[#059669]/12">
                    <Wallet size={13} className="text-[#059669] dark:text-[#34D399]" />
                  </div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5C6460] dark:text-[#94A09A]">
                    Budget This Month
                  </p>
                </div>
              </div>

              {/* Summary */}
              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="rounded-xl p-2.5 bg-[#F3F1EC] dark:bg-[#1E2723]">
                  <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10, marginBottom: 2 }}>Budget</p>
                  <p className="font-bold tabular-nums text-[#059669] dark:text-[#34D399]" style={{ fontSize: 14 }}>${totalBudget.toFixed(0)}</p>
                </div>
                <div className="rounded-xl p-2.5 bg-[#F3F1EC] dark:bg-[#1E2723]">
                  <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10, marginBottom: 2 }}>Spent</p>
                  <p className="font-bold tabular-nums text-[#DC2626] dark:text-[#F87171]" style={{ fontSize: 14 }}>${totalSpent.toFixed(0)}</p>
                </div>
                <div className="rounded-xl p-2.5 bg-[#F3F1EC] dark:bg-[#1E2723]">
                  <p className="text-[#5C6460] dark:text-[#94A09A]" style={{ fontSize: 10, marginBottom: 2 }}>Left</p>
                  <p className={`font-bold tabular-nums ${totalRemaining >= 0 ? "text-[#059669] dark:text-[#34D399]" : "text-[#DC2626] dark:text-[#F87171]"}`} style={{ fontSize: 14 }}>${totalRemaining.toFixed(0)}</p>
                </div>
              </div>

              {/* Category Breakdown */}
              {budgetCategories.length === 0 || totalBudget === 0 ? (
                <div className="text-center py-4 flex flex-col items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center bg-[#059669]/10">
                    <Wallet size={18} className="text-[#059669] dark:text-[#34D399]" />
                  </div>
                  <p className="text-[#5C6460] dark:text-[#94A09A] text-xs">No budget categories yet</p>
                  <button
                    type="button"
                    onClick={() => onNavigate?.("budget")}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#2D5A27] hover:bg-[#23471E] dark:bg-[#4ADE80] dark:hover:bg-[#5EE996] text-white dark:text-[#0A140D] active:scale-[0.98] transition-all duration-200"
                  >
                    Set Up Budget <ArrowRight size={13} />
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {categorySpending.map(cat => (
                    <div key={cat.id} className="rounded-xl p-2.5 bg-[#F3F1EC] dark:bg-[#1E2723]">
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                          <span className="text-[#141715] dark:text-[#F4F6F5] text-xs font-semibold">{cat.name}</span>
                        </div>
                        <span className="text-[#5C6460] dark:text-[#94A09A] text-xs font-bold tabular-nums">
                          ${cat.spent.toFixed(0)} / ${cat.monthlyCap.toFixed(0)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-black/[0.06] dark:bg-white/10">
                        <div
                          className="h-1.5 rounded-full transition-all"
                          style={{
                            width: `${cat.percent}%`,
                            backgroundColor: cat.spent > cat.monthlyCap ? "#DC2626" : cat.color
                          }}
                        />
                      </div>
                      <p className="text-right mt-1 text-[#5C6460] dark:text-[#94A09A] tabular-nums" style={{ fontSize: 10 }}>
                        {cat.remaining >= 0 ? `$${cat.remaining.toFixed(0)} left` : `$${Math.abs(cat.remaining).toFixed(0)} over`}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
