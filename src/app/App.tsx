import { useState, useEffect } from "react";
import {
  Home, Heart, Utensils, Target,
  Plus, X, Check,
  Dumbbell, Trash2,
  Play, Calendar, Wallet,
  Moon, Settings,
  Edit3, BookmarkPlus, PanelLeftClose, PanelLeftOpen,
} from "lucide-react";
import { SettingsView } from "../components/SettingsView";
import { CustomDatePicker } from "../components/ui/CustomDatePicker";
import { CustomTimePicker } from "../components/ui/CustomTimePicker";
import ExecutiveCommandCenter from "../components/ExecutiveCommandCenter";
import FitnessView from "../components/FitnessView";
import { HealthView } from "../components/HealthView";
import { CalendarView } from "../components/CalendarView";
import { GoalsView } from "../components/GoalsView";
import InsightsView from "../components/InsightsView";
import { CompassStarLogo, CompassStarOutlineIcon } from "../components/CompassStarLogo";
import {
  ActiveWorkoutOverlay,
  PastWorkoutModal,
  WorkoutTypeSelector,
  WORKOUT_TYPE_META,
  cloneWorkoutTemplatePayload,
} from "../components/WorkoutTrackers";
import { EventFormBody, EventFormModal } from "../components/EventFormModal";
import { RecurrenceSelector } from "../components/ui/RecurrenceSelector";
import { RecurrenceScopeModal } from "../components/ui/RecurrenceScopeModal";
import {
  eventOccursOnDate,
  taskOccursOnDate,
  normalizeTaskRepeatRule,
  isTaskCompletedOnDate,
  formatRepeatSummary,
  type EventRepeatRule,
} from "../lib/recurrence";
import { estimateWorkoutCalories, resolveWorkoutCalories } from "../lib/calorieEstimator";
import type { SleepLog, WeightLog, HydrationLog } from "../lib/healthTypes";
import { QuickCaptureModal } from "../components/QuickCaptureModal";
import { MobileQuickLogSheet } from "../components/MobileQuickLogSheet";
import { AppTutorialModal } from "../components/AppTutorialModal";
import type { ParsedQuickCapture } from "../lib/quickCaptureParser";
import {
  HABIT_AUTO_RULE_OPTIONS,
  type HabitAutoRule,
  type HabitAutoRuleType,
  type HabitAutoEvalContext,
} from "../lib/habitAutoRules";
import {
  loadReviewCalendarPrefs,
  saveReviewCalendarPrefs,
  type LinkedReviewMeta,
} from "../lib/reviewEvents";
import {
  fetchExternalCalendarFeed,
  parseIcsTextToEvents,
  readCachedExternalEvents,
  writeCachedExternalEvents,
  type ExternalCalendarFeed,
} from "../lib/icsParser";
import { enqueueOfflineOp, useOfflineSyncStatus } from "../lib/offlineQueue";
import { AddFoodModal } from "../components/AddFoodModal";
import {
  DEFAULT_NUTRITION_GOALS,
  type FoodItem,
  type NutritionGoals,
  type SavedMeal,
} from "../data/commonFoods";
import {
  type WorkoutType,
  type LiftEquipment,
  type LiftLaterality,
  type MuscleGroup,
  type StretchTargetArea,
  type SportSessionType,
  type LibraryExercise,
  type LibraryStretch,
  FEEL_SCORE_LABELS,
  formatCardioMetrics,
  formatLateralityLabel,
} from "../lib/exerciseLibrary";
import {
  detectCrossDomainTrends,
  getActiveDismissedIds,
  dismissInsight,
  type InsightsDataset,
  type DailyReflection,
} from "../lib/insightsEngine";
import { FocusTimerBar, type FocusSessionTarget } from "../components/FocusTimerBar";
import BudgetView, { getMonthKey } from "../components/BudgetView";
import type { 
  Category, 
  MonthlyBudgetCategory, 
  BudgetTransaction, 
  Account, 
  CategoryGroupSet,
  TransactionItem,
  OutlookProjection,
  BudgetMetadata,
  SurplusCarryover,
  BudgetCategory,
  RecurringTransaction
} from "../components/BudgetView";
import type { PlannerDataPayload, NotificationSettings } from "../lib/plannerStorage";
import {
  loadPlannerData,
  readLegacyLocalPlanner,
  readLocalPlannerBackup,
  savePlannerData,
  writeLocalPlannerBackup,
  loadNotificationSettings,
  saveNotificationSettings,
  syncEventRow,
  deleteEventRow,
  syncTaskRow,
  deleteTaskRow,
  syncGoalRow,
  deleteGoalRow,
  generateUuid,
  isValidUuid,
} from "../lib/plannerStorage";
import { getCommandShortcutLabel } from "../lib/formatters";
import type { EventAlertOption, TaskAlertOption } from "../lib/plannerStorage";
import { loadHolidayPrefs, saveHolidayPrefs, getUSHolidaysForYear } from "../lib/usHolidays";
import {
  DEFAULT_BODY_PROFILE,
  type AlcoholLog,
  type BodyProfile,
} from "../lib/nutritionEngine";
import {
  loadAppPreferences,
  saveAppPreferences,
  syncAppPreferencesToSupabase,
  applyRootPreferenceClasses,
  resolveIsDark,
  type AppPreferences,
} from "../lib/appPreferences";

export interface AppProps {
  userId: string;
  username: string;
  onSignOut: () => void | Promise<void>;
}

// ─── Types ────────────────────────────────────────────────────────────────────
export type Screen     = "home" | "fitness" | "nutrition" | "calendar" | "goals" | "budget" | "insights" | "settings";
export type TodayTab   = "all" | "events" | "tasks" | "goals" | "active";
export type ModalKind  = "event" | "task" | "meal" | "goal" | "startWorkout" | "pastWorkout" | "groups";
export type DetailKind = "event" | "task" | "goal" | "meal" | "workout";
export type MealType  = "breakfast" | "lunch" | "dinner" | "snack";
export type GoalUnit  = "minutes" | "times";

export interface Subtask    { id: string; title: string; dueDate: string; done: boolean; }
export interface Group      { id: string; name: string; color: string; }
export interface CalEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay?: boolean;
  repeat?: EventRepeatRule | null;
  excludedDates?: string[];
  groupId?: string | null;
  location?: string;
  notes: string;
  repeatDays: number[];
  alertOption?: EventAlertOption;
  notificationTimes?: EventAlertOption[];
  alertTimestamp?: string;
  isExternal?: boolean;
  externalFeedId?: string;
  externalFeedLabel?: string;
  externalColor?: string;
  isHoliday?: boolean;
  holidayCategory?: "federal" | "observance";
  linkedReview?: LinkedReviewMeta;
}
export interface CalTask    { id: string; title: string; dueDate: string; dueTime: string; durationMinutes?: number; groupId: string; notes: string; done: boolean; repeatDays: number[]; repeat?: EventRepeatRule | null; completedDates?: string[]; excludedDates?: string[]; subtasks: Subtask[]; alertOption?: TaskAlertOption; }
export interface CalMeal {
  id: string;
  name: string;
  description: string;
  mealType: MealType;
  date: string;
  time: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  foodId?: string;
  servings?: number;
  servingUnit?: string;
  baseCalories?: number;
  baseProtein?: number;
  baseCarbs?: number;
  baseFat?: number;
  savedMealId?: string;
}
export type WSetType = "normal" | "warmup" | "dropset" | "failure";
export interface WSet       { wt: number; reps: number; done: boolean; type?: WSetType; }
export interface WExercise {
  id: string;
  name: string;
  exerciseId?: string;
  equipment?: LiftEquipment;
  laterality?: LiftLaterality;
  muscleGroup?: MuscleGroup;
  sets: WSet[];
}
export interface CardioSessionData {
  activity: string;
  distanceMiles?: number;
  floors?: number;
  inclineOrResistance?: string;
  effort?: number;
  calories?: number;
  notes?: string;
  avgPaceMinPerMile?: number;
  avgSpeedMph?: number;
  floorsPerMin?: number;
}
export interface StretchEntry {
  id: string;
  stretchId?: string;
  name: string;
  targetArea?: StretchTargetArea;
  feelScore: 1 | 2 | 3 | 4 | 5;
  holdSeconds?: number;
}
export interface SportSessionData {
  sport: string;
  sessionType: SportSessionType;
  intensity: number;
  notes?: string;
}
export interface CalWorkout {
  id: string;
  name: string;
  workoutType?: WorkoutType;
  date: string;
  startTime: string;
  endTime: string;
  exercises: WExercise[];
  cardio?: CardioSessionData;
  stretches?: StretchEntry[];
  sport?: SportSessionData;
  notes?: string;
  caloriesBurned?: number;
  caloriesManual?: boolean;
}
export interface WorkoutTemplate {
  id: string;
  name: string;
  workoutType: WorkoutType;
  exercises?: WExercise[];
  cardio?: CardioSessionData;
  stretches?: StretchEntry[];
  sport?: SportSessionData;
  notes?: string;
  createdAt: string;
}
export type GoalType = "habit" | "target";
export type GoalTargetMode = "numeric" | "milestones";
export type GoalFrequencyType = "specific_days" | "weekly_target";
export interface GoalBudgetLink {
  mode: "none" | "account" | "surplus";
  accountId?: string;
  startDate?: string;
}
export interface GoalMilestone { id: string; title: string; done: boolean; }
export interface CalGoal {
  id: string;
  title: string;
  days: number[];
  amount: number;
  unit: GoalUnit;
  groupId: string;
  goalType?: GoalType;
  frequencyType?: GoalFrequencyType;
  weeklyTargetDays?: number;
  targetMode?: GoalTargetMode;
  currentValue?: number;
  targetValue?: number;
  targetUnit?: string;
  milestones?: GoalMilestone[];
  targetDate?: string;
  budgetLink?: GoalBudgetLink;
  autoRule?: HabitAutoRule;
}
export interface GoalLog    { id: string; goalId: string; date: string; }
export interface ActiveWO {
  name: string;
  workoutType?: WorkoutType;
  startedAt: string;
  pausedAt?: string | null;
  accumulatedPausedMs?: number;
  exercises: WExercise[];
  cardio?: CardioSessionData;
  stretches?: StretchEntry[];
  sport?: SportSessionData;
  caloriesBurned?: number;
  caloriesManual?: boolean;
  restEndTimestamp?: number | null;
  restTotalSeconds?: number;
  restDefaultSeconds?: number;
}
export interface TLItem     { id: string; title: string; startMin: number; endMin: number; type: string; color: string; subtitle?: string; done?: boolean; subtaskDone?: number; subtaskTotal?: number; }
export interface LayItem extends TLItem { col: number; totalCols: number; }

// ─── Constants ────────────────────────────────────────────────────────────────
export const DS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
export const DF = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
export const MF = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const TL_START = 0 * 60, TL_END = 24 * 60, TL_H = TL_END - TL_START;
export const PCOLORS = ["#76ABAE","#4D6D82","#7B6D8D","#5B8DEF","#D99B43","#3B6FD8","#5B6570","#303841"];
export const DEFAULT_GROUPS: Group[] = [
  { id:"g1", name:"School",   color:"#4D6D82" },
  { id:"g2", name:"Work",     color:"#76ABAE" },
  { id:"g3", name:"Personal", color:"#7B6D8D" },
  { id:"g4", name:"Fitness",  color:"#3B6FD8" },
  { id:"g5", name:"Food",     color:"#5B8DEF" },
  { id:"g6", name:"Wellness", color:"#D99B43" },
];

// ─── Entity Palette ─────────────────────────────────────────────────────────────
export const ENTITY_COLORS = {
  event:   "#4D6D82", // Deep Slate-Blue
  task:    "#76ABAE", // Coastal Teal
  goal:    "#7B6D8D", // Muted Slate-Plum
  workout: "#3B6FD8", // Burnt Orange
  meal:    "#5B8DEF", // Warm Coral
  budget:  "#76ABAE", // Coastal Teal
} as const;
export type EntityType = keyof typeof ENTITY_COLORS;

// ─── Sidebar Navigation (Unified 5-Item Model Matching Mobile) ───────────────
const SIDEBAR_ITEMS: { id: Screen; icon: React.ElementType; label: string }[] = [
  { id: "home",      icon: Home,                   label: "Home" },
  { id: "calendar",  icon: Calendar,               label: "Calendar" },
  { id: "nutrition", icon: Heart,                  label: "Health" },
  { id: "budget",    icon: Wallet,                 label: "Budget" },
  { id: "insights",  icon: CompassStarOutlineIcon, label: "Insights" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const todayDate  = () => { const n = new Date(); n.setHours(0,0,0,0); return n; };
export const dKey    = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
export const addDays = (d: Date, n: number) => { const r = new Date(d); r.setDate(d.getDate() + n); return r; };
export const isToday = (d: Date) => dKey(d) === dKey(todayDate());
export const t2m     = (t: string) => { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const m2d     = (m: number) => { const h = Math.floor(m/60), mn = m%60, ap = h>=12?"PM":"AM", hr = h>12?h-12:h===0?12:h; return `${hr}${mn?":"+String(mn).padStart(2,"0"):""} ${ap}`; };
export const fmtT    = (s: number) => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
export const uid     = () => generateUuid();
export const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };

export const eventApplies = (e: CalEvent, d: Date) => eventOccursOnDate(e, dKey(d));
export const taskApplies = (t: CalTask, d: Date) => taskOccursOnDate(t, dKey(d));
export const isHabitGoal = (g: CalGoal) => (g.goalType ?? "habit") === "habit";
export const isFlexibleWeeklyGoal = (g: CalGoal) =>
  isHabitGoal(g) && g.frequencyType === "weekly_target" && (g.weeklyTargetDays ?? 0) > 0;
export const goalApplies = (g: CalGoal, d: Date) =>
  isHabitGoal(g) && (isFlexibleWeeklyGoal(g) || g.days.includes(d.getDay()));

export const gColor = (groups: Group[], id?: string | null) =>
  (id ? groups.find(g => g.id === id)?.color : undefined) ?? "#76ABAE";
export const gName  = (groups: Group[], id?: string | null) =>
  (id ? groups.find(g => g.id === id)?.name : undefined) ?? "None";

export const fmtDateStr = (s: string) => {
  const d = new Date(s + "T00:00:00");
  return `${DF[d.getDay()]}, ${MF[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
};

/** Human label for an upcoming date: "Today", "Tomorrow", or "Aug 12". */
export const upcomingLabel = (d: Date) => {
  const t = todayDate();
  const diff = Math.round((d.getTime() - t.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return `${MF[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
};

export function computeEventAlertTimestamp(option: EventAlertOption, dateStr: string, timeStr: string): string | undefined {
  if (option === "none") return undefined;
  
  const base = new Date(`${dateStr}T${timeStr || "00:00"}:00`);
  const offset = {
    "at_time": 0,
    "5min": -5,
    "15min": -15,
    "30min": -30,
    "1hour": -60,
    "1day": -1440,
  }[option] || 0;
  
  base.setMinutes(base.getMinutes() + offset);
  return base.toISOString();
}

/**
 * First occurrence date at/after `from` for an entity with `repeatDays`.
 * Single (non-repeating) items only count if their start date is >= `from`.
 */
export const nextOccurrenceDate = (
  startDate: string,
  endDate: string | undefined,
  repeatDays: number[],
  from: Date
): Date | null => {
  const t = new Date(from);
  t.setHours(0, 0, 0, 0);
  const start = new Date(startDate + "T00:00:00");

  if (repeatDays.length === 0) {
    return startDate >= dKey(t) ? new Date(start) : null;
  }

  // Repeating: find the first valid day-of-week at/after max(today, startDate), within endDate.
  let cursor = start < t ? new Date(t) : new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const end = endDate ? new Date(endDate + "T00:00:00") : null;
  for (let i = 0; i < 370; i++) {
    if (repeatDays.includes(cursor.getDay())) {
      if (!end || cursor <= end) return new Date(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return null;
};

//const dayCount = (date: Date, ev: CalEvent[], ta: CalTask[]) =>
  //ev.filter(e => eventApplies(e, date)).length + ta.filter(t => taskApplies(t, date)).length;

// ─── Shared Small Components ──────────────────────────────────────────────────
export const inputCls = "w-full rounded-xl px-4 py-3 text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/65 dark:placeholder:text-[#9AA5B1]/65 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] transition-all duration-200 focus:border-[#76ABAE]";
export const inputSty = { caretColor: "#3B6FD8" } as React.CSSProperties;
export const labelSty = { color: "var(--text-secondary)", fontSize: 11, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase" as const };
export const cardSty  = { backgroundColor: "var(--pill-bg)", border: "1px solid var(--divider)" } as React.CSSProperties;
export const cardCls  = "bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]";

function DaySelector({ selected, onChange }: { selected: number[]; onChange: (d: number[]) => void }) {
  const toggle = (i: number) => onChange(selected.includes(i) ? selected.filter(x => x !== i) : [...selected, i]);
  return (
    <div className="flex gap-1.5">
      {["S","M","T","W","T","F","S"].map((d, i) => (
        <button key={i} onClick={() => toggle(i)} className="flex-1 h-8 rounded-full text-xs font-semibold border transition-colors"
          style={{ backgroundColor: selected.includes(i) ? "rgba(118,171,174,.20)" : "transparent",
            borderColor: selected.includes(i) ? "#76ABAE" : "var(--divider)",
            color: selected.includes(i) ? "#76ABAE" : "var(--text-secondary)" }}>
          {d}
        </button>
      ))}
    </div>
  );
}

function GroupPicker({ groups, selected, onChange }: { groups: Group[]; selected: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={() => onChange("")} className="px-3 py-1.5 rounded-full text-xs font-semibold border"
        style={{ backgroundColor: !selected ? "rgba(118,171,174,.20)" : "transparent", borderColor: !selected ? "#76ABAE" : "var(--divider)", color: !selected ? "#76ABAE" : "var(--text-secondary)" }}>
        None
      </button>
      {groups.map(g => (
      <button key={g.id} onClick={() => onChange(g.id)} className="px-3 py-1.5 rounded-full text-xs font-semibold border"
        style={{ backgroundColor: selected === g.id ? `${g.color}20` : "transparent",
          borderColor: selected === g.id ? g.color : "var(--divider)",
          color: selected === g.id ? g.color : "var(--text-secondary)" }}>
          {g.name}
        </button>
      ))}
    </div>
  );
}

export function subtaskStats(subtasks: Subtask[] | undefined) {
  const list = subtasks ?? [];
  if (!list.length) return null;
  const done = list.filter(s => s.done).length;
  return { done, total: list.length, allDone: done === list.length };
}

export function applySubtaskCompletion(task: CalTask): CalTask {
  // One-way rule: checking off subtasks must NEVER auto-complete the parent task.
  return task;
}

function SubtaskEditor({
  subtasks, onChange, parentDueDate, accentColor = "#6366F1",
}: {
  subtasks: Subtask[];
  onChange: (subtasks: Subtask[]) => void;
  parentDueDate: string;
  accentColor?: string;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState("");

  const add = () => {
    if (!newTitle.trim()) return;
    onChange([...subtasks, { id: uid(), title: newTitle.trim(), dueDate: newDate || parentDueDate, done: false }]);
    setNewTitle("");
    setNewDate("");
  };

  const toggle = (id: string) => onChange(subtasks.map(st => st.id === id ? { ...st, done: !st.done } : st));
  const remove = (id: string) => onChange(subtasks.filter(st => st.id !== id));

  return (
    <div>
      <p className="mb-1.5" style={labelSty}>Subtasks (optional)</p>
      {subtasks.length > 0 && (
        <div className="space-y-1.5 mb-2">
          {subtasks.map(st => (
              <div key={st.id} className="flex items-center gap-2 p-2 rounded-lg" style={{ backgroundColor: "rgba(255,255,255,.6)" }}>
              <button type="button" onClick={() => toggle(st.id)} className="w-4 h-4 rounded border flex items-center justify-center flex-shrink-0"
                style={{ borderColor: accentColor, backgroundColor: st.done ? accentColor : "transparent" }}>
                {st.done && <Check size={10} className="text-white" />}
              </button>
              <span className="flex-1 text-xs" style={{ color: st.done ? "#78716C" : "#1C1917", textDecoration: st.done ? "line-through" : "none" }}>
                {st.title}
                {st.dueDate && st.dueDate !== parentDueDate && (
                  <span style={{ color: "#78716C" }}> ({st.dueDate})</span>
                )}
              </span>
              <button type="button" onClick={() => remove(st.id)}>
                <X size={12} style={{ color: "#78716C" }} />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <input className={inputCls} style={{ ...inputSty, fontSize: 12 }} placeholder="Subtask name" value={newTitle}
          onChange={e => setNewTitle(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} />
        <div className="grid grid-cols-2 gap-2">
          <CustomDatePicker value={newDate} onChange={setNewDate} />
          <button type="button" onClick={add} className="py-2 rounded-xl font-bold text-xs text-white" style={{ backgroundColor: accentColor }}>
            Add subtask
          </button>
        </div>
      </div>
    </div>
  );
}

function TaskSubtaskSection({ task, accentColor, onUpdate }: {
  task: CalTask; accentColor: string; onUpdate: (t: CalTask) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const stats = subtaskStats(task.subtasks);

  const updateSubtasks = (subtasks: Subtask[]) => onUpdate(applySubtaskCompletion({ ...task, subtasks }));

  const add = () => {
    if (!newTitle.trim()) return;
    updateSubtasks([...(task.subtasks || []), { id: uid(), title: newTitle.trim(), dueDate: task.dueDate, done: false }]);
    setNewTitle("");
  };

  const toggle = (id: string) => {
    const next = (task.subtasks || []).map(st => st.id === id ? { ...st, done: !st.done } : st);
    updateSubtasks(next);
  };

  return (
    <div>
      <p className="mb-2" style={{ ...labelSty, fontSize: 9 }}>
        Subtasks{stats ? ` (${stats.done}/${stats.total})` : ""}
      </p>
      {(task.subtasks?.length ?? 0) > 0 && (
        <div className="space-y-2 mb-3">
          {(task.subtasks ?? []).map(st => (
            <div key={st.id} className="flex items-start gap-2.5 p-3 rounded-xl" style={{ backgroundColor: "rgba(255,255,255,.04)" }}>
              <button type="button" onClick={() => toggle(st.id)}
                className="w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 mt-0.5"
                style={{ borderColor: accentColor, backgroundColor: st.done ? accentColor : "transparent" }}>
                {st.done && <Check size={10} className="text-white" />}
              </button>
              <div className="flex-1 min-w-0">
                <p className="text-sm" style={{ color: st.done ? "#7878A4" : "#EEEEF8", textDecoration: st.done ? "line-through" : "none" }}>
                  {st.title}
                </p>
                {st.dueDate && st.dueDate !== task.dueDate && (
                  <p className="text-xs mt-0.5" style={{ color: "#4E4E72" }}>{fmtDateStr(st.dueDate)}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input className={inputCls} style={{ ...inputSty, fontSize: 12 }} placeholder="Add a subtask…" value={newTitle}
          onChange={e => setNewTitle(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} />
        <button type="button" onClick={add} className="px-4 py-2 rounded-xl font-bold text-xs text-white flex-shrink-0"
          style={{ backgroundColor: newTitle.trim() ? accentColor : "rgba(99,102,241,.35)", color: newTitle.trim() ? "#fff" : "#6366F1" }}>
          Add
        </button>
      </div>
    </div>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl glass-modal md:mx-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-center pt-3 md:hidden">
          <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
        </div>
        <div className="flex items-center justify-between px-6 pt-4 pb-3 border-b border-[var(--divider)]">
          <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">{title}</h2>
          <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] active:scale-[0.98] transition-transform">
            <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto space-y-4" style={{ maxHeight: "82vh", scrollbarWidth: "none" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function InfoRow({ icon, label, children }: { icon: string; label: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5 border-b border-[var(--divider)]">
      <div className="flex items-start gap-3">
        <span style={{ fontSize: 14, lineHeight: 1.2 }}>{icon}</span>
        <div>
          <p className="text-[#5B6570] dark:text-[#9AA5B1] text-[10px] font-semibold uppercase tracking-wider mb-0.5">{label}</p>
          <p className="text-[#303841] dark:text-[#EFE8DD] text-sm" style={{ lineHeight: 1.5 }}>{children}</p>
        </div>
      </div>
    </div>
  );
}

// ─── Active Workout Overlay moved to src/components/WorkoutTrackers.tsx ──────

// ─── Event Modal moved to src/components/EventFormModal.tsx ──────────────────

// ─── Task Modal ───────────────────────────────────────────────────────────────
function TaskModal({ groups, selectedDate, onAdd, onClose, defaultTaskAlert }: { groups: Group[]; selectedDate: Date; onAdd: (t: CalTask) => void; onClose: () => void; defaultTaskAlert?: TaskAlertOption; }) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(dKey(selectedDate));
  const [dueTime, setDueTime] = useState("");
  const [repeat, setRepeat] = useState<EventRepeatRule | null>(null);
  const [groupId, setGroupId] = useState("");
  const [notes, setNotes] = useState("");
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [alertOption, setAlertOption] = useState<TaskAlertOption>(defaultTaskAlert || "15min");

  const submit = () => {
    if (!title.trim()) return;
    const legacyDays =
      repeat?.frequency === "custom" && repeat.unit === "week" && repeat.daysOfWeek?.length
        ? repeat.daysOfWeek
        : [];
    const task: CalTask = {
      id: uid(), title: title.trim(), dueDate, dueTime, groupId, notes,
      repeatDays: legacyDays,
      repeat,
      completedDates: [],
      done: false, subtasks, alertOption,
    };
    onAdd(applySubtaskCompletion(task));
    onClose();
  };

  return (
    <ModalShell title="New Task" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="Main task name" value={title} onChange={e => setTitle(e.target.value)} autoFocus />
      <div><p className="mb-1.5" style={labelSty}>Due Date</p>
        <CustomDatePicker value={dueDate} onChange={setDueDate} /></div>
      <div><p className="mb-1.5" style={labelSty}>Due Time (optional)</p>
        <CustomTimePicker value={dueTime} onChange={setDueTime} clearable placeholder="Anytime" /></div>
      <div><p className="mb-1.5" style={labelSty}>Remind Me</p>
        <select value={alertOption} onChange={e => setAlertOption(e.target.value as TaskAlertOption)} className={inputCls} style={inputSty}>
          <option value="none">None</option>
          <option value="at_due">At due time</option>
          <option value="15min">15 mins before</option>
          <option value="1hour">1 hour before</option>
          <option value="9am_due_date">9:00 AM on due date</option>
        </select>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Repeat</p><RecurrenceSelector value={repeat} anchorDate={dueDate} onChange={setRepeat} /></div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} placeholder="Additional notes..." value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} parentDueDate={dueDate} accentColor={groupId ? gColor(groups, groupId) : "#76ABAE"} />
      <button onClick={submit} className="w-full py-3.5 rounded-full font-bold text-sm transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: title.trim() ? "#3B6FD8" : "rgba(59, 111, 216,.25)", color: title.trim() ? "#fff" : "#3B6FD8" }}>
        {title.trim() ? "Add Task" : "Enter a name to continue"}
      </button>
    </ModalShell>
  );
}

// ─── Goal Modal & Shared Form ─────────────────────────────────────────────────
function GoalFormBody({
  initialGoal,
  groups,
  accounts = [],
  submitLabel,
  onSave,
  onCancel,
}: {
  initialGoal?: CalGoal;
  groups: Group[];
  accounts?: Account[];
  submitLabel: string;
  onSave: (g: CalGoal) => void;
  onCancel?: () => void;
}) {
  const [goalType, setGoalType] = useState<GoalType>(initialGoal?.goalType ?? "habit");
  const [title, setTitle] = useState(initialGoal?.title ?? "");
  const [frequencyType, setFrequencyType] = useState<GoalFrequencyType>(
    initialGoal?.frequencyType ?? "specific_days"
  );
  const [weeklyTargetDays, setWeeklyTargetDays] = useState<number>(
    initialGoal?.weeklyTargetDays ?? 3
  );
  const [days, setDays] = useState<number[]>(initialGoal?.days ?? []);
  const [amount, setAmount] = useState(String(initialGoal?.amount ?? 1));
  const [unit, setUnit] = useState<GoalUnit>(initialGoal?.unit ?? "times");
  const [groupId, setGroupId] = useState(initialGoal?.groupId ?? "");
  const [autoRuleType, setAutoRuleType] = useState<HabitAutoRuleType>(
    initialGoal?.autoRule?.type ?? "manual"
  );
  const [autoRuleThreshold, setAutoRuleThreshold] = useState<string>(() => {
    if (initialGoal?.autoRule?.threshold != null) return String(initialGoal.autoRule.threshold);
    return "";
  });
  const [autoRuleModality, setAutoRuleModality] = useState<"any" | "lift" | "cardio" | "stretch" | "sport">(
    initialGoal?.autoRule?.workoutModality ?? "any"
  );

  // Target / Milestone fields
  const [targetMode, setTargetMode] = useState<GoalTargetMode>(initialGoal?.targetMode ?? "numeric");
  const [currentValue, setCurrentValue] = useState(String(initialGoal?.currentValue ?? 0));
  const [targetValue, setTargetValue] = useState(String(initialGoal?.targetValue ?? 100));
  const [targetUnit, setTargetUnit] = useState(initialGoal?.targetUnit ?? "");
  const [milestones, setMilestones] = useState<GoalMilestone[]>(initialGoal?.milestones ?? []);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState("");
  const [targetDate, setTargetDate] = useState(initialGoal?.targetDate ?? "");
  const [budgetLinkMode, setBudgetLinkMode] = useState<GoalBudgetLink["mode"]>(
    initialGoal?.budgetLink?.mode ?? "none"
  );
  const [budgetLinkAccountId, setBudgetLinkAccountId] = useState<string>(
    initialGoal?.budgetLink?.accountId ?? ""
  );

  const addMilestone = () => {
    const trimmed = newMilestoneTitle.trim();
    if (!trimmed) return;
    setMilestones(prev => [...prev, { id: uid(), title: trimmed, done: false }]);
    setNewMilestoneTitle("");
  };

  const canSubmit =
    title.trim().length > 0 &&
    (goalType === "habit"
      ? frequencyType === "weekly_target"
        ? weeklyTargetDays >= 1 && weeklyTargetDays <= 7
        : days.length > 0
      : targetMode === "numeric"
      ? (Number(targetValue) || 0) > 0
      : milestones.length > 0);

  const handleSave = () => {
    if (!canSubmit) return;
    if (goalType === "habit") {
      const builtAutoRule: HabitAutoRule | undefined =
        autoRuleType === "manual"
          ? undefined
          : {
              type: autoRuleType,
              threshold:
                autoRuleType === "protein_target"
                  ? Number(autoRuleThreshold) || 90
                  : autoRuleType === "calorie_target"
                  ? Number(autoRuleThreshold) || 100
                  : autoRuleType === "hydration_target"
                  ? Number(autoRuleThreshold) || 8
                  : autoRuleType === "sleep_hours"
                  ? Number(autoRuleThreshold) || 7
                  : undefined,
              workoutModality: autoRuleType === "workout_logged" ? autoRuleModality : undefined,
            };
      onSave({
        id: initialGoal?.id ?? uid(),
        title: title.trim(),
        goalType: "habit",
        frequencyType,
        weeklyTargetDays: frequencyType === "weekly_target" ? weeklyTargetDays : undefined,
        days: frequencyType === "weekly_target" ? [0, 1, 2, 3, 4, 5, 6] : days,
        amount: Math.max(1, Number(amount) || 1),
        unit,
        groupId,
        autoRule: builtAutoRule,
      });
    } else {
      onSave({
        id: initialGoal?.id ?? uid(),
        title: title.trim(),
        goalType: "target",
        days: [],
        amount: 1,
        unit: "times",
        groupId,
        targetMode,
        currentValue: targetMode === "numeric" ? Math.max(0, Number(currentValue) || 0) : undefined,
        targetValue: targetMode === "numeric" ? Math.max(1, Number(targetValue) || 1) : undefined,
        targetUnit: targetMode === "numeric" ? targetUnit.trim() : undefined,
        milestones: targetMode === "milestones" ? milestones : undefined,
        targetDate: targetDate || undefined,
        budgetLink:
          targetMode === "numeric" && budgetLinkMode !== "none"
            ? {
                mode: budgetLinkMode,
                accountId: budgetLinkMode === "account" ? budgetLinkAccountId || undefined : undefined,
                startDate: initialGoal?.budgetLink?.startDate ?? dKey(todayDate()),
              }
            : undefined,
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Goal Type Switcher */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
        {(
          [
            { id: "habit", label: "Repeating Habit" },
            { id: "target", label: "Target / Milestone" },
          ] as { id: GoalType; label: string }[]
        ).map(opt => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setGoalType(opt.id)}
            className={`py-2 rounded-full text-xs font-semibold transition-all ${
              goalType === opt.id
                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                : "text-[#5B6570] dark:text-[#9AA5B1]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <input
        className={inputCls}
        style={inputSty}
        placeholder={goalType === "habit" ? "e.g. Meditate, Read 20 pages" : "e.g. Save $2,000, Ship App v1"}
        value={title}
        onChange={e => setTitle(e.target.value)}
        autoFocus={!initialGoal}
      />

      {goalType === "habit" ? (
        <>
          <div>
            <p className="mb-1.5" style={labelSty}>Frequency</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "specific_days", label: "Specific Days" },
                  { id: "weekly_target", label: "Flexible Weekly" },
                ] as { id: GoalFrequencyType; label: string }[]
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFrequencyType(opt.id)}
                  className="py-2 rounded-full text-xs font-semibold border transition-colors"
                  style={{
                    backgroundColor: frequencyType === opt.id ? "rgba(118,171,174,.20)" : "transparent",
                    borderColor: frequencyType === opt.id ? "#76ABAE" : "var(--divider)",
                    color: frequencyType === opt.id ? "#76ABAE" : "var(--text-secondary)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {frequencyType === "weekly_target" ? (
            <div>
              <p className="mb-1.5" style={labelSty}>
                Target Days Per Week ({weeklyTargetDays} day{weeklyTargetDays === 1 ? "" : "s"} / week)
              </p>
              <div className="grid grid-cols-7 gap-1.5">
                {[1, 2, 3, 4, 5, 6, 7].map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setWeeklyTargetDays(n)}
                    className="h-9 rounded-full text-xs font-bold border tabular-nums transition-all active:scale-[0.95]"
                    style={{
                      backgroundColor: weeklyTargetDays === n ? "rgba(59, 111, 216,.18)" : "transparent",
                      borderColor: weeklyTargetDays === n ? "#3B6FD8" : "var(--divider)",
                      color: weeklyTargetDays === n ? "#3B6FD8" : "var(--text-secondary)",
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                Complete on any {weeklyTargetDays} day{weeklyTargetDays === 1 ? "" : "s"} each week (Sun–Sat).
              </p>
            </div>
          ) : (
            <div>
              <p className="mb-1.5" style={labelSty}>Scheduled Days</p>
              <DaySelector selected={days} onChange={setDays} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="mb-1.5" style={labelSty}>Amount</p>
              <input
                type="number"
                className={inputCls}
                style={inputSty}
                placeholder="1"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                min="1"
              />
            </div>
            <div>
              <p className="mb-1.5" style={labelSty}>Unit</p>
              <div className="flex gap-2">
                {(["times", "minutes"] as GoalUnit[]).map(u => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    className="flex-1 py-3 rounded-full text-xs font-semibold capitalize border"
                    style={{
                      backgroundColor: unit === u ? "rgba(118,171,174,.20)" : "transparent",
                      borderColor: unit === u ? "#76ABAE" : "var(--divider)",
                      color: unit === u ? "#76ABAE" : "var(--text-secondary)",
                    }}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1 border-t border-[var(--divider)]">
            <p className="mb-1" style={labelSty}>Auto-Complete Rule (Zero-Tap)</p>
            <select
              value={autoRuleType}
              onChange={e => {
                const next = e.target.value as HabitAutoRuleType;
                setAutoRuleType(next);
                if (next === "protein_target") setAutoRuleThreshold("90");
                else if (next === "calorie_target") setAutoRuleThreshold("100");
                else if (next === "hydration_target") setAutoRuleThreshold("8");
                else if (next === "sleep_hours") setAutoRuleThreshold("7");
              }}
              className={inputCls}
              style={inputSty}
            >
              {HABIT_AUTO_RULE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {autoRuleType === "workout_logged" && (
              <div className="flex flex-wrap gap-1.5">
                {(["any", "lift", "cardio", "stretch", "sport"] as const).map(mod => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => setAutoRuleModality(mod)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border capitalize ${
                      autoRuleModality === mod
                        ? "border-[var(--accent-primary)] bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                        : "border-[var(--divider)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {mod}
                  </button>
                ))}
              </div>
            )}

            {(autoRuleType === "protein_target" ||
              autoRuleType === "calorie_target" ||
              autoRuleType === "hydration_target" ||
              autoRuleType === "sleep_hours") && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step={autoRuleType === "sleep_hours" ? "0.5" : "1"}
                  min="1"
                  value={autoRuleThreshold}
                  onChange={e => setAutoRuleThreshold(e.target.value)}
                  className="w-24 rounded-lg px-3 py-2 text-sm tabular-nums border border-[var(--divider)] bg-[var(--surface)] text-[var(--text-primary)] outline-none"
                />
                <span className="text-xs text-[var(--text-secondary)]">
                  {autoRuleType === "protein_target"
                    ? "% of daily protein target"
                    : autoRuleType === "calorie_target"
                    ? "% of daily calorie target (max)"
                    : autoRuleType === "hydration_target"
                    ? "cups of water"
                    : "hours of sleep"}
                </span>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div>
            <p className="mb-1.5" style={labelSty}>Tracking Mode</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "numeric", label: "Numeric Target" },
                  { id: "milestones", label: "Milestone Checklist" },
                ] as { id: GoalTargetMode; label: string }[]
              ).map(m => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTargetMode(m.id)}
                  className="py-2.5 rounded-full text-xs font-semibold border transition-colors"
                  style={{
                    backgroundColor: targetMode === m.id ? "rgba(217,155,67,.18)" : "transparent",
                    borderColor: targetMode === m.id ? "#D99B43" : "var(--divider)",
                    color: targetMode === m.id ? "#D99B43" : "var(--text-secondary)",
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {targetMode === "numeric" ? (
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <p className="mb-1.5" style={labelSty}>Current</p>
                <input
                  type="number"
                  className={inputCls}
                  style={inputSty}
                  value={currentValue}
                  onChange={e => setCurrentValue(e.target.value)}
                  min="0"
                />
              </div>
              <div>
                <p className="mb-1.5" style={labelSty}>Target</p>
                <input
                  type="number"
                  className={inputCls}
                  style={inputSty}
                  value={targetValue}
                  onChange={e => setTargetValue(e.target.value)}
                  min="1"
                />
              </div>
              <div>
                <p className="mb-1.5" style={labelSty}>Unit</p>
                <input
                  className={inputCls}
                  style={inputSty}
                  placeholder="books, $"
                  value={targetUnit}
                  onChange={e => setTargetUnit(e.target.value)}
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p style={labelSty}>Milestones</p>
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  style={inputSty}
                  placeholder="Add milestone step..."
                  value={newMilestoneTitle}
                  onChange={e => setNewMilestoneTitle(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addMilestone();
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={addMilestone}
                  className="px-4 rounded-xl text-xs font-bold bg-[#76ABAE] text-white flex-shrink-0"
                >
                  Add
                </button>
              </div>
              {milestones.length > 0 && (
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)] max-h-40 overflow-y-auto">
                  {milestones.map(ms => (
                    <div key={ms.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setMilestones(prev =>
                            prev.map(x => (x.id === ms.id ? { ...x, done: !x.done } : x))
                          )
                        }
                        className="flex items-center gap-2 text-left flex-1 min-w-0"
                      >
                        <span
                          className="w-4 h-4 rounded-full border flex-shrink-0 flex items-center justify-center"
                          style={{
                            borderColor: "#76ABAE",
                            backgroundColor: ms.done ? "#76ABAE" : "transparent",
                          }}
                        >
                          {ms.done && <Check size={9} className="text-white" />}
                        </span>
                        <span
                          className={`text-xs truncate ${
                            ms.done
                              ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                              : "text-[#303841] dark:text-[#EFE8DD]"
                          }`}
                        >
                          {ms.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMilestones(prev => prev.filter(x => x.id !== ms.id))}
                        className="p-1 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                        aria-label={`Remove ${ms.title}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div>
            <p className="mb-1.5" style={labelSty}>Target Date (optional)</p>
            <CustomDatePicker
              value={targetDate}
              onChange={setTargetDate}
              clearable
              placeholder="No target date"
            />
          </div>

          {targetMode === "numeric" && (
            <div className="space-y-2 pt-2 border-t border-[var(--divider)]">
              <p style={labelSty}>Auto-Sync from Budget</p>
              <select
                className={inputCls}
                style={inputSty}
                value={budgetLinkMode}
                onChange={e => setBudgetLinkMode(e.target.value as GoalBudgetLink["mode"])}
              >
                <option value="none">Manual (default)</option>
                <option value="account">Account Balance</option>
                <option value="surplus">Monthly Net Surplus</option>
              </select>
              {budgetLinkMode === "account" && (
                <select
                  className={inputCls}
                  style={inputSty}
                  value={budgetLinkAccountId}
                  onChange={e => setBudgetLinkAccountId(e.target.value)}
                >
                  <option value="">Select Savings / Investment Account…</option>
                  {accounts
                    .filter(a => a.type === "savings" || a.type === "hysa" || a.type === "investment" || a.type === "checking")
                    .map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} (${a.currentBalance.toFixed(0)})
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}
        </>
      )}

      <div>
        <p className="mb-1.5" style={labelSty}>Group</p>
        <GroupPicker groups={groups} selected={groupId} onChange={setGroupId} />
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          className="flex-1 py-3.5 rounded-full font-bold text-sm transition-all duration-200 active:scale-[0.98]"
          style={{
            backgroundColor: canSubmit ? "#3B6FD8" : "rgba(59, 111, 216,.25)",
            color: canSubmit ? "#fff" : "#3B6FD8",
          }}
        >
          {!title.trim()
            ? "Enter a goal name"
            : goalType === "habit" && !days.length
            ? "Select at least one day"
            : goalType === "target" && targetMode === "milestones" && milestones.length === 0
            ? "Add at least one milestone"
            : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-3.5 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

function GoalModal({ groups, accounts, onAdd, onClose }: { groups: Group[]; accounts: Account[]; onAdd: (g: CalGoal) => void; onClose: () => void }) {
  return (
    <ModalShell title="New Goal" onClose={onClose}>
      <GoalFormBody
        groups={groups}
        accounts={accounts}
        submitLabel="Create Goal"
        onSave={g => {
          onAdd(g);
          onClose();
        }}
      />
    </ModalShell>
  );
}

// ─── Start Workout Modal ──────────────────────────────────────────────────────
function StartWorkoutModal({
  workoutTemplates = [],
  onStart,
  onOpenPast,
  onClose,
}: {
  workoutTemplates?: WorkoutTemplate[];
  onStart: (name: string, workoutType: WorkoutType, template?: WorkoutTemplate) => void;
  onOpenPast: () => void;
  onClose: () => void;
}) {
  const [workoutType, setWorkoutType] = useState<WorkoutType>("lift");
  const [name, setName] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const selectedTemplate = workoutTemplates.find(t => t.id === selectedTemplateId);
  const defaultTitle = selectedTemplate?.name || `${WORKOUT_TYPE_META[workoutType].label} Session`;

  const handleSelectTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = workoutTemplates.find(t => t.id === tplId);
    if (tpl) {
      setWorkoutType(tpl.workoutType);
      setName(tpl.name);
    }
  };

  const launch = () => {
    onStart(name.trim() || defaultTitle, workoutType, selectedTemplate);
    onClose();
  };

  return (
    <ModalShell title="Start Live Workout" onClose={onClose}>
      {workoutTemplates.length > 0 && (
        <div>
          <p className="mb-1.5" style={labelSty}>Start from Template (optional)</p>
          <select
            className={inputCls}
            style={inputSty}
            value={selectedTemplateId}
            onChange={e => handleSelectTemplate(e.target.value)}
          >
            <option value="">Blank workout…</option>
            {workoutTemplates.map(tpl => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({WORKOUT_TYPE_META[tpl.workoutType].label})
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <p className="mb-2" style={labelSty}>Workout Type</p>
        <WorkoutTypeSelector
          value={workoutType}
          onChange={wt => {
            setWorkoutType(wt);
            if (selectedTemplate && selectedTemplate.workoutType !== wt) {
              setSelectedTemplateId("");
            }
          }}
        />
      </div>
      <div>
        <p className="mb-1.5" style={labelSty}>Session Name (optional)</p>
        <input
          className={inputCls}
          style={inputSty}
          placeholder={`e.g. ${defaultTitle}`}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") launch(); }}
        />
      </div>
      <button
        type="button"
        onClick={launch}
        className="w-full py-3.5 rounded-full text-white font-bold text-base flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: WORKOUT_TYPE_META[workoutType].color }}
      >
        <Play size={18} fill="currentColor" /> Start {WORKOUT_TYPE_META[workoutType].label}
      </button>
      <button
        type="button"
        onClick={() => { onClose(); onOpenPast(); }}
        className="w-full py-2 text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
      >
        Logging a completed workout instead? Log Past Workout →
      </button>
    </ModalShell>
  );
}

// ─── Groups Modal ─────────────────────────────────────────────────────────────
function GroupsModal({ groups, setGroups, onClose }: { groups: Group[]; setGroups: (g: Group[]) => void; onClose: () => void }) {
  const [newName, setNewName] = useState("");
  const [selColor, setSelColor] = useState(PCOLORS[0]);
  const [adding, setAdding] = useState(false);

  const addGroup = () => {
    if (!newName.trim()) return;
    setGroups([...groups, { id: uid(), name: newName.trim(), color: selColor }]);
    setNewName(""); setAdding(false);
  };

  return (
    <ModalShell title="Groups" onClose={onClose}>
      <div className="divide-y divide-[var(--divider)]">
        {groups.map(g => (
          <div key={g.id} className="flex items-center gap-3 py-3">
            <div className="w-6 h-6 rounded-full flex-shrink-0" style={{ backgroundColor: `${g.color}25`, outline: `2px solid ${g.color}` }} />
            <p className="flex-1 text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm">{g.name}</p>
            <button onClick={() => setGroups(groups.filter(x => x.id !== g.id))}
              className="w-7 h-7 rounded-full flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]">
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
      {adding ? (
        <div className="pt-3 border-t border-[var(--divider)] space-y-3">
          <input className={inputCls} style={inputSty} placeholder="Group name" value={newName} onChange={e => setNewName(e.target.value)} autoFocus />
          <div><p className="mb-2" style={labelSty}>Color</p>
            <div className="flex flex-wrap gap-2">
              {PCOLORS.map(c => (
                <button key={c} onClick={() => setSelColor(c)} className="w-8 h-8 rounded-full"
                  style={{ backgroundColor: c, outline: selColor === c ? "3px solid #76ABAE" : "none", outlineOffset: 2 }} />
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={addGroup} className="flex-1 py-2.5 rounded-full font-bold text-white text-sm" style={{ backgroundColor: selColor }}>Add</button>
            <button onClick={() => { setAdding(false); setNewName(""); }} className="flex-1 py-2.5 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} className="w-full py-3 rounded-full border border-dashed border-[var(--divider)] font-semibold text-sm text-[#5B6570] dark:text-[#9AA5B1] hover:border-[#76ABAE]">
          + New Group
        </button>
      )}
    </ModalShell>
  );
}

// ─── Edit Forms (used inside DetailModal) ────────────────────────────────────

function TaskEditForm({ task, groups, onSave, onCancel }: { task: CalTask; groups: Group[]; onSave: (t: CalTask) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.dueDate);
  const [dueTime, setDueTime] = useState(task.dueTime);
  const [repeat, setRepeat] = useState<EventRepeatRule | null>(
    () =>
      task.repeat ??
      (task.repeatDays?.length
        ? { frequency: "custom", interval: 1, unit: "week", daysOfWeek: task.repeatDays, endType: "never" }
        : null)
  );
  const [groupId, setGroupId] = useState(task.groupId);
  const [notes, setNotes] = useState(task.notes);
  const [subtasks, setSubtasks] = useState<Subtask[]>(task.subtasks || []);

  return (
    <div className="space-y-4 pt-2">
      <input className={inputCls} style={inputSty} value={title} onChange={e => setTitle(e.target.value)} />
      <div><p className="mb-1.5" style={labelSty}>Due Date</p>
        <CustomDatePicker value={dueDate} onChange={setDueDate} /></div>
      <div><p className="mb-1.5" style={labelSty}>Due Time (optional)</p>
        <CustomTimePicker value={dueTime} onChange={setDueTime} clearable placeholder="Anytime" /></div>
      <div><p className="mb-1.5" style={labelSty}>Repeat</p><RecurrenceSelector value={repeat} anchorDate={dueDate} onChange={setRepeat} /></div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} parentDueDate={dueDate} accentColor={groupId ? gColor(groups, groupId) : "#76ABAE"} />

      <div className="flex gap-2">
        <button onClick={() => {
          const legacyDays =
            repeat?.frequency === "custom" && repeat.unit === "week" && repeat.daysOfWeek?.length
              ? repeat.daysOfWeek
              : [];
          onSave(applySubtaskCompletion({ ...task, title, dueDate, dueTime, repeatDays: legacyDays, repeat, groupId, notes, subtasks }));
        }}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
    </div>
  );
}

function GoalEditForm({ goal, groups, onSave, onCancel }: { goal: CalGoal; groups: Group[]; onSave: (g: CalGoal) => void; onCancel: () => void }) {
  return (
    <div className="pt-2">
      <GoalFormBody
        initialGoal={goal}
        groups={groups}
        submitLabel="Save"
        onSave={onSave}
        onCancel={onCancel}
      />
    </div>
  );
}

function MealEditForm({ meal, onSave, onCancel }: { meal: CalMeal; onSave: (m: CalMeal) => void; onCancel: () => void }) {
  const [name, setName] = useState(meal.name);
  const [description, setDescription] = useState(meal.description);
  const [mealType, setMealType] = useState<MealType>(meal.mealType);
  const [date, setDate] = useState(meal.date);
  const [time, setTime] = useState(meal.time);
  const [calories, setCalories] = useState(String(meal.calories));
  const [protein, setProtein] = useState(String(meal.protein));
  const [carbs, setCarbs] = useState(String(meal.carbs));
  const [fat, setFat] = useState(String(meal.fat));
  const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
  return (
    <div className="space-y-4 pt-2">
      <input className={inputCls} style={inputSty} value={name} onChange={e => setName(e.target.value)} />
      <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Description (optional)" />
      <div><p className="mb-1.5" style={labelSty}>Meal Type</p>
        <div className="grid grid-cols-4 gap-2">
          {MEAL_TYPES.map(t => (
            <button key={t} onClick={() => setMealType(t)} className="py-2 rounded-full text-xs font-semibold capitalize border"
              style={{ backgroundColor: mealType === t ? "rgba(91, 141, 239,.20)" : "transparent", color: mealType === t ? "#5B8DEF" : "var(--text-secondary)", borderColor: mealType === t ? "#5B8DEF" : "var(--divider)" }}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Date</p><CustomDatePicker value={date} onChange={setDate} /></div>
        <div><p className="mb-1.5" style={labelSty}>Time</p><CustomTimePicker value={time} onChange={setTime} /></div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Calories</p>
        <input type="number" className={inputCls} style={inputSty} value={calories} onChange={e => setCalories(e.target.value)} /></div>
      <div className="grid grid-cols-3 gap-2">
        {[{l:"Protein",v:meal.protein,s:setProtein,c:"#5B8DEF"},{l:"Carbs",v:meal.carbs,s:setCarbs,c:"#D99B43"},{l:"Fat",v:meal.fat,s:setFat,c:"#76ABAE"}].map(f => (
          <div key={f.l}><p className="mb-1.5" style={{ ...labelSty, color: f.c }}>{f.l}</p>
            <input type="number" className={inputCls} style={{ ...inputSty, outline: `1px solid ${f.c}30` } as React.CSSProperties} value={f.v} onChange={e => f.s(e.target.value)} /></div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave({ ...meal, name, description, mealType, date, time, calories: Number(calories)||0, protein: Number(protein)||0, carbs: Number(carbs)||0, fat: Number(fat)||0 })}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
    </div>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────
function DetailModal({
  kind, id, groups, selectedDate, goalLogs, toggleGoalLog,
  calEvents, calTasks, calGoals, calMeals, calWorkouts,
  bodyWeightLbs,
  onClose, onUpdateEvent, onUpdateTask, onUpdateGoal, onUpdateMeal,
  onDeleteEvent, onDeleteTask, onDeleteGoal, onDeleteMeal, onDeleteWorkout,
  onTaskToggle, onEditWorkout, onSaveWorkoutTemplate,
}: {
  kind: DetailKind; id: string;
  groups: Group[]; selectedDate: Date;
  goalLogs: GoalLog[]; toggleGoalLog: (goalId: string, date: Date) => void;
  calEvents: CalEvent[]; calTasks: CalTask[]; calGoals: CalGoal[]; calMeals: CalMeal[]; calWorkouts: CalWorkout[];
  bodyWeightLbs?: number;
  onClose: () => void;
  onUpdateEvent: (e: CalEvent) => void; onUpdateTask: (t: CalTask) => void;
  onUpdateGoal: (g: CalGoal) => void;  onUpdateMeal: (m: CalMeal) => void;
  onDeleteEvent: (id: string) => void; onDeleteTask: (id: string) => void;
  onDeleteGoal: (id: string) => void;  onDeleteMeal: (id: string) => void; onDeleteWorkout: (id: string) => void;
  onTaskToggle: (id: string, occurrenceDate?: string) => void;
  onEditWorkout?: (workout: CalWorkout) => void;
  onSaveWorkoutTemplate?: (tpl: WorkoutTemplate) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingTplOpen, setSavingTplOpen] = useState(false);
  const [tplNameDraft, setTplNameDraft] = useState("");
  const [tplSavedMsg, setTplSavedMsg] = useState(false);

  const event   = kind === "event"   ? calEvents.find(x => x.id === id)   : undefined;
  const task    = kind === "task"    ? calTasks.find(x => x.id === id)    : undefined;
  const goal    = kind === "goal"    ? calGoals.find(x => x.id === id)    : undefined;
  const meal    = kind === "meal"    ? calMeals.find(x => x.id === id)    : undefined;
  const workout = kind === "workout" ? calWorkouts.find(x => x.id === id) : undefined;

  if (!event && !task && !goal && !meal && !workout) return null;

  const handleDelete = () => {
    if (kind === "event")   onDeleteEvent(id);
    if (kind === "task")    onDeleteTask(id);
    if (kind === "goal")    onDeleteGoal(id);
    if (kind === "meal")    onDeleteMeal(id);
    if (kind === "workout") onDeleteWorkout(id);
    onClose();
  };

  const title = event?.title ?? task?.title ?? goal?.title ?? meal?.name ?? workout?.name ?? "";
  const color = event ? gColor(groups, event.groupId) : task ? gColor(groups, task.groupId) : goal ? gColor(groups, goal.groupId) : meal ? "#3B6FD8" : "#3B6FD8";
  const kindLabel = kind === "event" ? "Event" : kind === "task" ? "Task" : kind === "goal" ? "Goal" : kind === "meal" ? "Meal" : "Workout";

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl glass-modal md:mx-4" onClick={e => e.stopPropagation()}>
        <div className="flex justify-center pt-3 md:hidden">
          <div className="w-10 h-1 rounded-full" style={{ backgroundColor: "rgba(255,255,255,.14)" }} />
        </div>
        <div className="px-5 pt-3 pb-3">
          <div className="flex items-start gap-2 mb-1">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: color }} />
                <span className="text-[10px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] uppercase tracking-wider">{kindLabel}</span>
              </div>
              <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold leading-snug tracking-tight" style={{ fontSize: 18 }}>{title}</h2>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0 pt-1">
              {!event?.isExternal && (
                !confirmDelete ? (
                  <button onClick={() => setConfirmDelete(true)} className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]">
                    <Trash2 size={13} />
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    <button onClick={handleDelete} className="px-3 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]">Delete</button>
                    <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Keep</button>
                  </div>
                )
              )}
              <button onClick={onClose} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]">
                <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>
          </div>
        </div>

        <div className="px-5 pb-8 overflow-y-auto space-y-3" style={{ maxHeight: "72vh", scrollbarWidth: "none" }}>
          {editing ? (
            <>
              {event && (
                <EventFormBody
                  mode="edit"
                  initialEvent={event}
                  selectedDate={selectedDate}
                  groups={groups}
                  onSave={e => { onUpdateEvent(e); setEditing(false); }}
                  onCancel={() => setEditing(false)}
                  onDelete={eid => { onDeleteEvent(eid); onClose(); }}
                />
              )}
              {task    && <TaskEditForm  task={task}     groups={groups} onSave={t => { onUpdateTask(t);  setEditing(false); }} onCancel={() => setEditing(false)} />}
              {goal    && <GoalEditForm  goal={goal}     groups={groups} onSave={g => { onUpdateGoal(g);  setEditing(false); }} onCancel={() => setEditing(false)} />}
              {meal    && <MealEditForm  meal={meal}                     onSave={m => { onUpdateMeal(m);  setEditing(false); }} onCancel={() => setEditing(false)} />}
            </>
          ) : (
            <>
              {event && (() => {
                const repeatText = formatRepeatSummary(event);
                const alertList = event.notificationTimes?.length
                  ? event.notificationTimes.filter(a => a !== "none")
                  : event.alertOption && event.alertOption !== "none"
                  ? [event.alertOption]
                  : [];
                const alertLabelMap: Record<string, string> = {
                  at_time: "At time of event",
                  "5min": "5 mins before",
                  "15min": "15 mins before",
                  "30min": "30 mins before",
                  "1hour": "1 hour before",
                  "1day": "1 day before",
                };
                return (
                  <>
                    {event.groupId && gName(groups, event.groupId) !== "None" && (
                      <div>
                        <span className="px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: `${color}20`, color }}>
                          {gName(groups, event.groupId)}
                        </span>
                      </div>
                    )}
                    <InfoRow icon="🗓" label="Date">
                      {!event.repeat && event.repeatDays.length > 0
                        ? `Starts ${fmtDateStr(event.startDate)}${event.endDate ? ` · until ${fmtDateStr(event.endDate)}` : ""}`
                        : !event.endDate || event.startDate === event.endDate
                        ? fmtDateStr(event.startDate)
                        : `${fmtDateStr(event.startDate)} → ${fmtDateStr(event.endDate)}`}
                    </InfoRow>
                    <InfoRow icon="🕐" label="Time">
                      {event.allDay || !event.startTime
                        ? "All day"
                        : `${m2d(t2m(event.startTime))} – ${m2d(t2m(event.endTime))}`}
                    </InfoRow>
                    {repeatText !== "Does not repeat" && (
                      <InfoRow icon="🔁" label="Repeats">{repeatText}</InfoRow>
                    )}
                    {event.location && (
                      <InfoRow icon="📍" label="Location">{event.location}</InfoRow>
                    )}
                    {alertList.length > 0 && (
                      <InfoRow icon="🔔" label="Alerts">
                        {alertList.map(a => alertLabelMap[a] || a).join(" · ")}
                      </InfoRow>
                    )}
                    {event.notes && <InfoRow icon="📝" label="Notes">{event.notes}</InfoRow>}
                  </>
                );
              })()}

              {task && (() => {
                const taskDateKey = dKey(selectedDate);
                const isTaskDone = isTaskCompletedOnDate(task, taskDateKey);
                return (
                <>
                  <button onClick={e => { e.stopPropagation(); onTaskToggle(task.id, taskDateKey); }}
                    className="w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-all duration-150 active:scale-[0.97]"
                    style={{ backgroundColor: isTaskDone ? `${gColor(groups, task.groupId)}15` : "rgba(255,255,255,.06)", outline: isTaskDone ? `1px solid ${gColor(groups, task.groupId)}40` : "none" }}>
                    <div className="w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                      style={{ borderColor: gColor(groups, task.groupId), backgroundColor: isTaskDone ? gColor(groups, task.groupId) : "transparent" }}>
                      {isTaskDone && <Check size={12} className="text-white animate-check-pop" />}
                    </div>
                    <span className="text-sm font-semibold flex-1 text-left"
                      style={{ color: isTaskDone ? "#78716C" : "#EEEEF8", textDecoration: isTaskDone ? "line-through" : "none" }}>
                      {isTaskDone ? "Done — tap to undo" : "Mark as done"}
                    </span>
                  </button>
                  {task.groupId && <div><span className="px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: `${gColor(groups, task.groupId)}20`, color: gColor(groups, task.groupId) }}>{gName(groups, task.groupId)}</span></div>}
                  <InfoRow icon="📅" label="Due">{fmtDateStr(task.dueDate)}{task.dueTime ? ` at ${m2d(t2m(task.dueTime))}` : ""}</InfoRow>
                  {task.repeatDays.length > 0 && <InfoRow icon="🔁" label="Repeats">{task.repeatDays.map(d => DS[d]).join(", ")}</InfoRow>}
                  {task.notes && <InfoRow icon="📝" label="Notes">{task.notes}</InfoRow>}

                  <TaskSubtaskSection
                    task={task}
                    accentColor={gColor(groups, task.groupId)}
                    onUpdate={onUpdateTask}
                  />
                </>
                );
              })()}

              {goal && (
                <>
                  {goal.groupId && <div><span className="px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: `${color}20`, color }}>{gName(groups, goal.groupId)}</span></div>}
                  {isHabitGoal(goal) ? (
                    <>
                      <InfoRow icon="📊" label="Target">{goal.amount} {goal.unit}</InfoRow>
                      <InfoRow icon="📅" label="Schedule">
                        {isFlexibleWeeklyGoal(goal)
                          ? `${goal.weeklyTargetDays} day${goal.weeklyTargetDays === 1 ? "" : "s"} / week (flexible)`
                          : goal.days.map(d => DF[d]).join(", ")}
                      </InfoRow>
                      {goalApplies(goal, selectedDate) && (() => {
                        const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dKey(selectedDate));
                        return (
                          <button onClick={() => toggleGoalLog(goal.id, selectedDate)}
                            className="w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-all duration-150 active:scale-[0.97] border border-[var(--divider)]"
                            style={{ backgroundColor: logged ? `${color}15` : "var(--pill-bg)", outline: logged ? `1px solid ${color}40` : "none" }}>
                            <div className="w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                              style={{ borderColor: color, backgroundColor: logged ? color : "transparent" }}>
                              {logged && <Check size={12} className="text-white animate-check-pop" />}
                            </div>
                            <span className={`text-sm font-semibold ${logged ? "text-[#5B6570] dark:text-[#9AA5B1]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                              {logged ? `Logged for ${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()} — tap to undo` : `Log for ${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()}`}
                            </span>
                          </button>
                        );
                      })()}
                    </>
                  ) : (
                    <>
                      {goal.targetDate && <InfoRow icon="🗓" label="Target Date">{fmtDateStr(goal.targetDate)}</InfoRow>}
                      {(goal.targetMode ?? "numeric") === "numeric" ? (() => {
                        const cur = goal.currentValue ?? 0;
                        const tgt = Math.max(1, goal.targetValue ?? 100);
                        const pct = Math.min(100, Math.round((cur / tgt) * 100));
                        const step = tgt >= 1000 ? 50 : tgt >= 100 ? 10 : 1;
                        return (
                          <div className="space-y-3 py-2">
                            <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
                              <span className="text-[#303841] dark:text-[#EFE8DD]">
                                {cur.toLocaleString()} / {tgt.toLocaleString()}{goal.targetUnit ? ` ${goal.targetUnit}` : ""}
                              </span>
                              <span style={{ color }}>{pct}%</span>
                            </div>
                            <div className="h-2 w-full rounded-full bg-[#E5DDD0] dark:bg-[#151B23] overflow-hidden">
                              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button type="button" onClick={() => onUpdateGoal({ ...goal, currentValue: Math.max(0, cur - step) })}
                                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]">
                                -{step}
                              </button>
                              <button type="button" onClick={() => onUpdateGoal({ ...goal, currentValue: cur + step })}
                                className="px-3 py-1.5 rounded-full text-xs font-bold text-white" style={{ backgroundColor: color }}>
                                +{step}
                              </button>
                            </div>
                          </div>
                        );
                      })() : (
                        <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                          {(goal.milestones ?? []).map(ms => (
                            <button key={ms.id} type="button"
                              onClick={() => onUpdateGoal({
                                ...goal,
                                milestones: (goal.milestones ?? []).map(x => x.id === ms.id ? { ...x, done: !x.done } : x),
                              })}
                              className="w-full py-2.5 flex items-center gap-2.5 text-left">
                              <span className="w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center"
                                style={{ borderColor: ms.done ? "#76ABAE" : color, backgroundColor: ms.done ? "#76ABAE" : "transparent" }}>
                                {ms.done && <Check size={10} className="text-white" />}
                              </span>
                              <span className={`text-sm ${ms.done ? "line-through text-[#5B6570] dark:text-[#9AA5B1]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>
                                {ms.title}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {meal && (
                <>
                  <div><span className="px-3 py-1 rounded-full text-xs font-semibold capitalize bg-[#5B8DEF]/15 text-[#5B8DEF]">{meal.mealType}</span></div>
                  <InfoRow icon="🗓" label="Date">{fmtDateStr(meal.date)}{meal.time ? ` at ${m2d(t2m(meal.time))}` : ""}</InfoRow>
                  <InfoRow icon="🔥" label="Calories">{meal.calories} kcal</InfoRow>
                  <div className="grid grid-cols-3 gap-3 py-2 border-b border-[var(--divider)] tabular-nums">
                    {[{l:"Protein",v:meal.protein,c:"#5B8DEF"},{l:"Carbs",v:meal.carbs,c:"#D99B43"},{l:"Fat",v:meal.fat,c:"#76ABAE"}].map(n => (
                      <div key={n.l} className="text-center">
                        <p className="font-bold text-base" style={{ color: n.c }}>{n.v}g</p>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">{n.l}</p>
                      </div>
                    ))}
                  </div>
                  {meal.description && <InfoRow icon="📝" label="Notes">{meal.description}</InfoRow>}
                </>
              )}

              {workout && (() => {
                const wType = workout.workoutType ?? "lift";
                const durMin = Math.max(0, t2m(workout.endTime) - t2m(workout.startTime));
                const resolvedCal = resolveWorkoutCalories(workout, bodyWeightLbs);
                const cardioCalc = wType === "cardio" && workout.cardio
                  ? formatCardioMetrics({
                      activity: workout.cardio.activity,
                      durationMin: durMin,
                      distanceMiles: workout.cardio.distanceMiles,
                      floors: workout.cardio.floors,
                    })
                  : null;
                const handleSaveTemplateFromDetail = () => {
                  if (!onSaveWorkoutTemplate) return;
                  const tplName = tplNameDraft.trim() || workout.name || `${WORKOUT_TYPE_META[wType].label} Routine`;
                  onSaveWorkoutTemplate({
                    id: `wtpl-${uid()}`,
                    name: tplName,
                    workoutType: wType,
                    exercises: wType === "lift"
                      ? workout.exercises.map(ex => ({
                          ...ex,
                          id: uid(),
                          sets: ex.sets.map(s => ({ ...s, id: uid(), done: false })),
                        }))
                      : undefined,
                    cardio: wType === "cardio" && workout.cardio
                      ? {
                          activity: workout.cardio.activity,
                          inclineOrResistance: workout.cardio.inclineOrResistance,
                        }
                      : undefined,
                    stretches: wType === "stretch" && workout.stretches
                      ? workout.stretches.map(st => ({
                          ...st,
                          id: uid(),
                          feelScore: 3 as const,
                        }))
                      : undefined,
                    sport: wType === "sport" && workout.sport
                      ? {
                          sport: workout.sport.sport,
                          sessionType: workout.sport.sessionType,
                          intensity: workout.sport.intensity,
                        }
                      : undefined,
                    notes: workout.notes,
                    createdAt: new Date().toISOString(),
                  });
                  setSavingTplOpen(false);
                  setTplNameDraft("");
                  setTplSavedMsg(true);
                  window.setTimeout(() => setTplSavedMsg(false), 2500);
                };
                return (
                  <>
                    <div>
                      <span
                        className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: `${WORKOUT_TYPE_META[wType].color}20`,
                          color: WORKOUT_TYPE_META[wType].color,
                        }}
                      >
                        {WORKOUT_TYPE_META[wType].label}
                      </span>
                    </div>
                    <InfoRow icon="🗓" label="Date">{fmtDateStr(workout.date)}</InfoRow>
                    <InfoRow icon="🕐" label="Time">{m2d(t2m(workout.startTime))} – {m2d(t2m(workout.endTime))}</InfoRow>
                    <InfoRow icon="⏱" label="Duration">{durMin} min</InfoRow>
                    <InfoRow icon="🔥" label={resolvedCal.isManual ? "Calories Burned" : "Est. Calories Burned"}>
                      {resolvedCal.isManual ? "" : "~"}{resolvedCal.calories} kcal
                    </InfoRow>

                    {wType === "lift" && workout.exercises.length > 0 && (
                      <div>
                        <p className="mb-2" style={labelSty}>Exercises</p>
                        <div className="divide-y divide-[var(--divider)]">
                          {workout.exercises.map(ex => (
                            <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{ex.name}</p>
                                {(ex.equipment || ex.laterality) && (
                                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                                    {ex.equipment || "Barbell"} · {formatLateralityLabel(ex.laterality)}
                                  </p>
                                )}
                              </div>
                              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                                {ex.sets.length} sets · {ex.sets.filter(s => s.done).length} done
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {wType === "cardio" && workout.cardio && (
                      <>
                        <InfoRow icon="🏃" label="Activity">{workout.cardio.activity}</InfoRow>
                        {workout.cardio.distanceMiles !== undefined && (
                          <InfoRow icon="📍" label="Distance">{workout.cardio.distanceMiles} miles</InfoRow>
                        )}
                        {workout.cardio.floors !== undefined && (
                          <InfoRow icon="🪜" label="Floors">{workout.cardio.floors} floors</InfoRow>
                        )}
                        {cardioCalc?.paceLabel && (
                          <InfoRow icon="⚡" label="Pace / Rate">
                            {cardioCalc.paceLabel}
                            {cardioCalc.avgSpeedMph ? ` (${cardioCalc.avgSpeedMph} mph)` : ""}
                          </InfoRow>
                        )}
                        {workout.cardio.inclineOrResistance && (
                          <InfoRow icon="⛰" label="Incline / Resistance">{workout.cardio.inclineOrResistance}</InfoRow>
                        )}
                        {workout.cardio.effort !== undefined && (
                          <InfoRow icon="🔥" label="Effort (RPE)">{workout.cardio.effort} / 10</InfoRow>
                        )}
                        {workout.cardio.notes && <InfoRow icon="📝" label="Notes">{workout.cardio.notes}</InfoRow>}
                      </>
                    )}

                    {wType === "stretch" && (workout.stretches?.length ?? 0) > 0 && (
                      <div>
                        <p className="mb-2" style={labelSty}>Stretches</p>
                        <div className="divide-y divide-[var(--divider)]">
                          {workout.stretches!.map(st => (
                            <div key={st.id} className="py-2.5 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{st.name}</p>
                                {st.targetArea && (
                                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                                    {st.targetArea}{st.holdSeconds ? ` · ${st.holdSeconds}s hold` : ""}
                                  </p>
                                )}
                              </div>
                              <span className="text-xs font-semibold text-[#76ABAE] tabular-nums">
                                {st.feelScore}/5 · {FEEL_SCORE_LABELS[st.feelScore]}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {wType === "sport" && workout.sport && (
                      <>
                        <InfoRow icon="🏅" label="Sport">{workout.sport.sport}</InfoRow>
                        <InfoRow icon="🎯" label="Session Type">{workout.sport.sessionType}</InfoRow>
                        <InfoRow icon="🔥" label="Intensity">{workout.sport.intensity} / 10</InfoRow>
                        {workout.sport.notes && <InfoRow icon="📝" label="Notes">{workout.sport.notes}</InfoRow>}
                      </>
                    )}

                    {savingTplOpen && onSaveWorkoutTemplate && (
                      <div className="p-3 rounded-xl border border-[var(--divider)] bg-[#EFE8DD]/60 dark:bg-[#1B222C]/70 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                          Save as Reusable Template
                        </p>
                        <input
                          className={inputCls}
                          style={inputSty}
                          placeholder={workout.name || `${WORKOUT_TYPE_META[wType].label} Routine`}
                          value={tplNameDraft}
                          onChange={e => setTplNameDraft(e.target.value)}
                          autoFocus
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={handleSaveTemplateFromDetail}
                            className="flex-1 py-2 rounded-full text-xs font-bold bg-[#76ABAE] text-white active:scale-[0.98]"
                          >
                            Save Template
                          </button>
                          <button
                            type="button"
                            onClick={() => setSavingTplOpen(false)}
                            className="px-4 py-2 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {tplSavedMsg && (
                      <p className="text-xs font-semibold text-[#76ABAE] text-center">
                        Saved to Workout Templates!
                      </p>
                    )}

                    <div className="pt-1 flex flex-wrap gap-2">
                      {onEditWorkout && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onEditWorkout(workout);
                          }}
                          className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#76ABAE]/18 text-[#76ABAE] flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-[0.98]"
                        >
                          <Edit3 size={14} /> Edit Workout
                        </button>
                      )}
                      {onSaveWorkoutTemplate && !savingTplOpen && (
                        <button
                          type="button"
                          onClick={() => {
                            setTplNameDraft(workout.name || "");
                            setSavingTplOpen(true);
                          }}
                          className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-[0.98]"
                        >
                          <BookmarkPlus size={14} /> Save as Template
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}

              {kind !== "workout" && !event?.isExternal && (
                <button onClick={() => setEditing(true)}
                  className="w-full py-3 rounded-full font-semibold text-sm bg-[#76ABAE]/18 text-[#76ABAE] transition-all duration-200 active:scale-[0.98]">
                  Edit
                </button>
              )}
              {event?.isExternal && (
                <p className="text-center text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] py-2 border-t border-[var(--divider)]">
                  {event.isHoliday
                    ? event.holidayCategory === "federal"
                      ? "Read-only · US Federal Holiday"
                      : "Read-only · US Observance"
                    : `Read-only external calendar event (${event.externalFeedLabel || ".ics feed"})`}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Add Menu ─────────────────────────────────────────────────────────────────
function AddMenu({ onSelect, onClose }: { onSelect: (m: ModalKind) => void; onClose: () => void }) {
  const opts: { icon: React.ElementType; label: string; m: ModalKind; c: string }[] = [
    { icon: Calendar, label: "Event",   m: "event",        c: "#4D6D82" },
    { icon: Check,    label: "Task",    m: "task",         c: "#76ABAE" },
    { icon: Utensils, label: "Meal",    m: "meal",         c: "#5B8DEF" },
    { icon: Dumbbell, label: "Workout", m: "startWorkout", c: "#3B6FD8" },
    { icon: Target,   label: "Goal",    m: "goal",         c: "#7B6D8D" },
  ];
  return (
    <div className="fixed inset-0 z-40 flex items-end md:items-center md:justify-center bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full md:max-w-md px-4 pb-24 md:pb-6 animate-modal-pop" onClick={e => e.stopPropagation()}>
        <div className="grid grid-cols-5 gap-2 mb-3">
          {opts.map(o => (
            <button key={o.label} onClick={() => { onSelect(o.m); onClose(); }}
              className="flex flex-col items-center gap-2 py-4 rounded-2xl bg-[#F7F3EC] dark:bg-[#222B36] border border-[var(--divider)] transition-all duration-150 hover:border-[#76ABAE] active:scale-[0.97]">
              <div className="w-10 h-10 rounded-full flex items-center justify-center" style={{ backgroundColor: `${o.c}20` }}>
                <o.icon size={18} style={{ color: o.c }} />
              </div>
              <span className="text-[#303841] dark:text-[#EFE8DD] font-semibold" style={{ fontSize: 10 }}>{o.label}</span>
            </button>
          ))}
        </div>
        <button onClick={onClose} className="w-full py-3.5 rounded-full font-semibold text-sm bg-[#F7F3EC] dark:bg-[#222B36] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-[0.97] transition-all duration-150">
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── Bottom Nav (Mobile-Only 4-Tab + Centered Quick-Log Bar) ────────────────
function BottomNav({
  screen,
  onChange,
  onAddClick,
}: {
  screen: Screen;
  onChange: (s: Screen) => void;
  onAccountClick: () => void;
  onAddClick: () => void;
  username: string;
  hasInsightsDot?: boolean;
}) {
  const isCalendarActive = screen === "calendar" || screen === "goals";
  const isHealthActive = screen === "nutrition" || screen === "fitness";

  const primaryLeft: { id: Screen; icon: React.ElementType; label: string; active: boolean }[] = [
    { id: "home", icon: Home, label: "Home", active: screen === "home" },
    { id: "calendar", icon: Calendar, label: "Calendar", active: isCalendarActive },
  ];
  const primaryRight: { id: Screen; icon: React.ElementType; label: string; active: boolean }[] = [
    { id: "nutrition", icon: Heart, label: "Health", active: isHealthActive },
    { id: "budget", icon: Wallet, label: "Budget", active: screen === "budget" },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-[var(--card-bg)]/95 backdrop-blur-xl border-t border-[var(--divider)] pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 px-2"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 items-center gap-1">
        {primaryLeft.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className="min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
          >
            <item.icon
              size={19}
              strokeWidth={item.active ? 2.2 : 1.7}
              className={item.active ? "text-[var(--accent-tint-fg)]" : "text-[var(--text-secondary)]"}
            />
            <span
              className={`text-[10px] font-semibold leading-none ${
                item.active ? "text-[var(--accent-tint-fg)]" : "text-[var(--text-secondary)]"
              }`}
            >
              {item.label}
            </span>
          </button>
        ))}

        {/* Center prominent Quick-Log + button (flat, no glow) */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onAddClick}
            aria-label="Open Quick Log"
            className="w-11 h-11 rounded-lg flex items-center justify-center bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] active:scale-95 transition-transform"
          >
            <Plus size={20} strokeWidth={2.2} />
          </button>
        </div>

        {primaryRight.map(item => (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            className="min-h-[48px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-transform"
          >
            <item.icon
              size={19}
              strokeWidth={item.active ? 2.2 : 1.7}
              className={item.active ? "text-[var(--accent-tint-fg)]" : "text-[var(--text-secondary)]"}
            />
            <span
              className={`text-[10px] font-semibold leading-none ${
                item.active ? "text-[var(--accent-tint-fg)]" : "text-[var(--text-secondary)]"
              }`}
            >
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </nav>
  );
}

function applyPlannerPayload(
  data: PlannerDataPayload,
  apply: {
    setCalEvents: (v: CalEvent[]) => void;
    setCalTasks: (v: CalTask[]) => void;
    setCalMeals: (v: CalMeal[]) => void;
    setCalWorkouts: (v: CalWorkout[]) => void;
    setCalGoals: (v: CalGoal[]) => void;
    setGoalLogs: (v: GoalLog[]) => void;
    setGroups: (v: Group[]) => void;
    setActiveWorkout: (v: ActiveWO | null) => void;
    setCustomExercises: (v: LibraryExercise[]) => void;
    setCustomStretches: (v: LibraryStretch[]) => void;
    setWorkoutTemplates: (v: WorkoutTemplate[]) => void;
    setBodyWeightLbs: (v: number | null) => void;
    setUserFoods: (v: FoodItem[]) => void;
    setSavedMeals: (v: SavedMeal[]) => void;
    setNutritionGoals: (v: NutritionGoals) => void;
    setSleepLogs: (v: SleepLog[]) => void;
    setWeightLogs: (v: WeightLog[]) => void;
    setHydrationLogs: (v: HydrationLog[]) => void;
    setBodyProfile: (v: BodyProfile) => void;
    setAlcoholLogs: (v: AlcoholLog[]) => void;
    setRecurringTransactions: (v: RecurringTransaction[]) => void;
    setExternalCalendarFeeds: (v: ExternalCalendarFeed[]) => void;
    setDailyReflections: (v: DailyReflection[]) => void;
    setShowWorkoutOverlay: (v: boolean) => void;
    setCategories: (v: Category[]) => void;
    setMonthlyBudgetCategories: (v: MonthlyBudgetCategory[]) => void;
    setBudgetCategories: (v: BudgetCategory[]) => void;
    setBudgetTransactions: (v: BudgetTransaction[]) => void;
    setAccounts: (v: Account[]) => void;
    setCategoryGroupSets: (v: CategoryGroupSet[]) => void;
    setTransactionItems: (v: TransactionItem[]) => void;
    setOutlookProjection: (v: OutlookProjection | null) => void;
    setBudgetMetadata: (v: BudgetMetadata | null) => void;
    setSurplusCarryovers: (v: SurplusCarryover[]) => void;
  },
) {
  if (Array.isArray(data.calEvents)) apply.setCalEvents(data.calEvents as CalEvent[]);
  if (Array.isArray(data.calTasks)) {
    apply.setCalTasks((data.calTasks as CalTask[]).map((t) => ({ ...t, subtasks: t.subtasks || [] })));
  }
  if (Array.isArray(data.calMeals)) apply.setCalMeals(data.calMeals as CalMeal[]);
  if (Array.isArray(data.calWorkouts)) apply.setCalWorkouts(data.calWorkouts as CalWorkout[]);
  if (Array.isArray(data.calGoals)) apply.setCalGoals(data.calGoals as CalGoal[]);
  if (Array.isArray(data.goalLogs)) apply.setGoalLogs(data.goalLogs as GoalLog[]);
  if (Array.isArray(data.groups)) apply.setGroups(data.groups as Group[]);
  if (data.activeWorkout) {
    apply.setActiveWorkout(data.activeWorkout as ActiveWO);
    apply.setShowWorkoutOverlay(true);
  }
  if (Array.isArray(data.customExercises)) apply.setCustomExercises(data.customExercises as LibraryExercise[]);
  if (Array.isArray(data.customStretches)) apply.setCustomStretches(data.customStretches as LibraryStretch[]);
  if (Array.isArray(data.workoutTemplates)) apply.setWorkoutTemplates(data.workoutTemplates as WorkoutTemplate[]);
  if (typeof data.bodyWeightLbs === "number" && data.bodyWeightLbs > 0) {
    apply.setBodyWeightLbs(data.bodyWeightLbs);
  } else if (data.bodyWeightLbs === null) {
    apply.setBodyWeightLbs(null);
  }
  if (Array.isArray(data.userFoods)) apply.setUserFoods(data.userFoods as FoodItem[]);
  if (Array.isArray(data.savedMeals)) apply.setSavedMeals(data.savedMeals as SavedMeal[]);
  if (data.nutritionGoals && typeof data.nutritionGoals === "object") {
    apply.setNutritionGoals({ ...DEFAULT_NUTRITION_GOALS, ...(data.nutritionGoals as Partial<NutritionGoals>) });
  }
  if (Array.isArray(data.sleepLogs)) apply.setSleepLogs(data.sleepLogs as SleepLog[]);
  if (Array.isArray(data.weightLogs)) apply.setWeightLogs(data.weightLogs as WeightLog[]);
  if (Array.isArray(data.hydrationLogs)) apply.setHydrationLogs(data.hydrationLogs as HydrationLog[]);
  if (data.bodyProfile && typeof data.bodyProfile === "object") {
    apply.setBodyProfile({ ...DEFAULT_BODY_PROFILE, ...(data.bodyProfile as Partial<BodyProfile>) });
  }
  if (Array.isArray(data.alcoholLogs)) {
    // Merge remote & local alcohol logs by ID so unsynced local drinks aren't wiped on hydration
    let localAlc: AlcoholLog[] = [];
    try {
      const raw = localStorage.getItem("osp_alcohol_logs");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localAlc = parsed as AlcoholLog[];
      }
    } catch {
      /* ignore */
    }
    const mergedMap = new Map<string, AlcoholLog>();
    for (const a of data.alcoholLogs as AlcoholLog[]) {
      if (a && a.id) mergedMap.set(a.id, a);
    }
    for (const a of localAlc) {
      if (a && a.id && !mergedMap.has(a.id)) mergedMap.set(a.id, a);
    }
    const merged = Array.from(mergedMap.values());
    try {
      localStorage.setItem("osp_alcohol_logs", JSON.stringify(merged));
    } catch {
      /* ignore */
    }
    apply.setAlcoholLogs(merged);
  }
  if (Array.isArray(data.recurringTransactions)) apply.setRecurringTransactions(data.recurringTransactions as RecurringTransaction[]);
  if (Array.isArray(data.externalCalendarFeeds)) apply.setExternalCalendarFeeds(data.externalCalendarFeeds as ExternalCalendarFeed[]);
  if (Array.isArray(data.dailyReflections)) apply.setDailyReflections(data.dailyReflections as DailyReflection[]);
  // ── Budget state ──────────────────────────────────────────────────────────
  if (Array.isArray(data.categories)) apply.setCategories(data.categories as Category[]);
  if (Array.isArray(data.monthlyBudgetCategories)) apply.setMonthlyBudgetCategories(data.monthlyBudgetCategories as MonthlyBudgetCategory[]);
  if (Array.isArray(data.budgetCategories)) apply.setBudgetCategories(data.budgetCategories as BudgetCategory[]);
  if (Array.isArray(data.budgetTransactions)) apply.setBudgetTransactions(data.budgetTransactions as BudgetTransaction[]);
  if (Array.isArray(data.accounts)) apply.setAccounts(data.accounts as Account[]);
  if (Array.isArray(data.categoryGroupSets)) apply.setCategoryGroupSets(data.categoryGroupSets as CategoryGroupSet[]);
  if (Array.isArray(data.transactionItems)) apply.setTransactionItems(data.transactionItems as TransactionItem[]);
  if (data.outlookProjection) apply.setOutlookProjection(data.outlookProjection as OutlookProjection);
  if (data.budgetMetadata) apply.setBudgetMetadata(data.budgetMetadata as BudgetMetadata);
  if (Array.isArray(data.surplusCarryovers)) apply.setSurplusCarryovers(data.surplusCarryovers as SurplusCarryover[]);
}
// ─── App ──────────────────────────────────────────────────────────────────────
export default function App({ userId, username, onSignOut }: AppProps) {
  const [displayName, setDisplayName] = useState(username);
  useEffect(() => { setDisplayName(username); }, [username]);
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(() => loadAppPreferences());
  const [screen, setScreen]       = useState<Screen>(() => loadAppPreferences().defaultLandingPage || "home");
  const [insightsInitialTab, setInsightsInitialTab] = useState<"weekly" | "monthly" | "coach">("weekly");
  const [insightsTargetDate, setInsightsTargetDate] = useState<string | undefined>(undefined);
  const [showReviewEvents, setShowReviewEvents] = useState<boolean>(() => loadReviewCalendarPrefs().showReviewEvents);
  const [reviewEventTime, setReviewEventTime] = useState<string>(() => loadReviewCalendarPrefs().reviewEventTime);
  const [, setReviewStateTick] = useState(0);

  const handleUpdateReviewCalendarPrefs = (next: { showReviewEvents?: boolean; reviewEventTime?: string }) => {
    const resolvedShow = next.showReviewEvents ?? showReviewEvents;
    const resolvedTime = next.reviewEventTime ?? reviewEventTime;
    setShowReviewEvents(resolvedShow);
    setReviewEventTime(resolvedTime);
    saveReviewCalendarPrefs({ showReviewEvents: resolvedShow, reviewEventTime: resolvedTime });
  };

  const openReview = (type: "weekly" | "monthly", targetDate?: string) => {
    setInsightsInitialTab(type);
    setInsightsTargetDate(targetDate);
    setScreen("insights");
  };
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("osp_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem("osp_sidebar_collapsed", String(next)); } catch { /* ignore */ }
      return next;
    });
  };
  const [, setTodayTab]   = useState<TodayTab>("all");
  const [modal, setModal]         = useState<ModalKind | null>(null);
  const [addOpen, setAddOpen]     = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(todayDate);
  const [showWorkoutOverlay, setShowWorkoutOverlay] = useState(false);
  const [taskScopePending, setTaskScopePending] = useState<{
    taskId: string;
    occurrenceDate: string;
    isCompleting: boolean;
  } | null>(null);
  const [isWorkoutFocusMode, setIsWorkoutFocusMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("osp_workout_focus_mode") === "true";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("osp_workout_focus_mode", String(isWorkoutFocusMode));
    } catch {
      /* ignore */
    }
  }, [isWorkoutFocusMode]);
  const [detailItem, setDetailItem] = useState<{ kind: DetailKind; id: string } | null>(null);
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "error">("idle");
  const offlineSync = useOfflineSyncStatus();
  const [darkMode, setDarkMode] = useState<boolean>(() => resolveIsDark(loadAppPreferences().themeMode));
  const handleUpdateAppPreferences = (patch: Partial<AppPreferences>) => {
    setAppPreferences(prev => {
      const next = { ...prev, ...patch };
      saveAppPreferences(next);
      void syncAppPreferencesToSupabase(next);
      return next;
    });
  };
  const [dismissedInsightIds, setDismissedInsightIds] = useState<string[]>(() => getActiveDismissedIds());

  const [calEvents,   setCalEvents]   = useState<CalEvent[]>([]);
  const [calTasks,    setCalTasks]    = useState<CalTask[]>([]);
  const [calMeals,    setCalMeals]    = useState<CalMeal[]>([]);
  const [calWorkouts, setCalWorkouts] = useState<CalWorkout[]>([]);
  const [calGoals,    setCalGoals]    = useState<CalGoal[]>([]);
  const [goalLogs,    setGoalLogs]    = useState<GoalLog[]>([]);
  const [groups,      setGroups]      = useState<Group[]>(DEFAULT_GROUPS);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWO | null>(null);
  const [editingWorkout, setEditingWorkout] = useState<CalWorkout | null>(null);
  const [customExercises, setCustomExercises] = useState<LibraryExercise[]>([]);
  const [customStretches, setCustomStretches] = useState<LibraryStretch[]>([]);
  const [workoutTemplates, setWorkoutTemplates] = useState<WorkoutTemplate[]>([]);
  const [bodyWeightLbs, setBodyWeightLbs] = useState<number | null>(null);
  const [userFoods, setUserFoods] = useState<FoodItem[]>([]);
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const [nutritionGoals, setNutritionGoals] = useState<NutritionGoals>(DEFAULT_NUTRITION_GOALS);
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [hydrationLogs, setHydrationLogs] = useState<HydrationLog[]>([]);
  const [bodyProfile, setBodyProfile] = useState<BodyProfile>(() => {
    try {
      const raw = localStorage.getItem("osp_body_profile");
      if (raw) return { ...DEFAULT_BODY_PROFILE, ...JSON.parse(raw) };
    } catch {
      /* ignore */
    }
    return DEFAULT_BODY_PROFILE;
  });
  const [alcoholLogs, setAlcoholLogs] = useState<AlcoholLog[]>(() => {
    try {
      const raw = localStorage.getItem("osp_alcohol_logs");
      if (raw) return JSON.parse(raw) as AlcoholLog[];
    } catch {
      /* ignore */
    }
    return [];
  });
  const [recurringTransactions, setRecurringTransactions] = useState<RecurringTransaction[]>([]);
  const [externalCalendarFeeds, setExternalCalendarFeeds] = useState<ExternalCalendarFeed[]>([]);
  const [dailyReflections, setDailyReflections] = useState<DailyReflection[]>([]);
  const [focusTarget, setFocusTarget] = useState<FocusSessionTarget | null>(null);
  const [externalEvents, setExternalEvents] = useState<CalEvent[]>(() => readCachedExternalEvents());
  const [holidayPrefs, setHolidayPrefs] = useState(() => loadHolidayPrefs());
  const showUSHolidays = holidayPrefs.showHolidays;
  const includeHolidayObservances = holidayPrefs.includeObservances;
  const setShowUSHolidays = (next: boolean) => {
    setHolidayPrefs(prev => {
      const updated = { ...prev, showHolidays: next };
      saveHolidayPrefs(updated);
      return updated;
    });
  };
  const setIncludeHolidayObservances = (next: boolean) => {
    setHolidayPrefs(prev => {
      const updated = { ...prev, includeObservances: next };
      saveHolidayPrefs(updated);
      return updated;
    });
  };
  const [syncingExternal, setSyncingExternal] = useState(false);
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [mobileQuickLogOpen, setMobileQuickLogOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);

  const tutorialStorageKey = `osp_tutorial_completed_${userId || "default"}`;

  useEffect(() => {
    try {
      if (localStorage.getItem(tutorialStorageKey) === "true") return;
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setTutorialOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, [tutorialStorageKey]);

  const markTutorialCompleted = () => {
    try {
      localStorage.setItem(tutorialStorageKey, "true");
    } catch {
      /* ignore */
    }
  };
  const [foodModalInitialQuery, setFoodModalInitialQuery] = useState<string | undefined>(undefined);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(curr => (curr === msg ? null : curr)), 2600);
  };

  // Global Cmd+K / Ctrl+K shortcut for Universal Quick-Capture
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickCaptureOpen(open => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  
  // New two-tier category system
  const [categories, setCategories] = useState<Category[]>([]);
  const [monthlyBudgetCategories, setMonthlyBudgetCategories] = useState<MonthlyBudgetCategory[]>([]);
  
  // Legacy state for backward compatibility
  const [budgetCategories, setBudgetCategories] = useState<BudgetCategory[]>([]);
  const [budgetTransactions, setBudgetTransactions] = useState<BudgetTransaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categoryGroupSets, setCategoryGroupSets] = useState<CategoryGroupSet[]>([]);
  
  // New budget entities
  const [transactionItems, setTransactionItems] = useState<TransactionItem[]>([]);
  const [outlookProjection, setOutlookProjection] = useState<OutlookProjection | null>(null);
  const [budgetMetadata, setBudgetMetadata] = useState<BudgetMetadata | null>(null);
  const [surplusCarryovers, setSurplusCarryovers] = useState<SurplusCarryover[]>([]);
  
  const [loaded, setLoaded] = useState(false);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings | null>(null);

  // ── Load planner data for this account ──
  useEffect(() => {
    let cancelled = false;
    setLoaded(false);

    (async () => {
      const apply = {
        setCalEvents, setCalTasks, setCalMeals, setCalWorkouts, setCalGoals,
        setGoalLogs, setGroups, setActiveWorkout, setCustomExercises, setCustomStretches,
        setWorkoutTemplates, setBodyWeightLbs,
        setUserFoods, setSavedMeals, setNutritionGoals,
        setSleepLogs, setWeightLogs, setHydrationLogs,
        setBodyProfile, setAlcoholLogs,
        setRecurringTransactions, setExternalCalendarFeeds, setDailyReflections, setShowWorkoutOverlay,
        setCategories, setMonthlyBudgetCategories, setBudgetCategories,
        setBudgetTransactions, setAccounts, setCategoryGroupSets,
        setTransactionItems, setOutlookProjection, setBudgetMetadata,
        setSurplusCarryovers,
      };

      try {
        let payload = await loadPlannerData(userId);
        if (!payload) {
          payload = readLocalPlannerBackup(userId) ?? readLegacyLocalPlanner();
          if (payload) await savePlannerData(userId, payload);
        }
        if (!cancelled && payload) applyPlannerPayload(payload, apply);
      } catch {
        const fallback = readLocalPlannerBackup(userId) ?? readLegacyLocalPlanner();
        if (!cancelled && fallback) applyPlannerPayload(fallback, apply);
        if (!cancelled) setSyncStatus("error");
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();

    return () => { cancelled = true };
  }, [userId]);

  // ── Load notification settings ──
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const settings = await loadNotificationSettings(userId);
        if (!cancelled && settings) setNotificationSettings(settings);
      } catch {
        // Silently fail - defaults will be used
      }
    })();
    return () => { cancelled = true };
  }, [userId]);

  // ── Apply theme mode & accessibility root classes ──
  useEffect(() => {
    applyRootPreferenceClasses(appPreferences);
    setDarkMode(resolveIsDark(appPreferences.themeMode));

    if (
      appPreferences.themeMode !== "system" ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setDarkMode(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [appPreferences]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("darkMode", JSON.stringify(darkMode));
  }, [darkMode]);

  // ── Auto-save to cloud (debounced) + local backup ──
  useEffect(() => {
    if (!loaded) return;

    const payload: PlannerDataPayload = {
      calEvents, calTasks, calMeals, calWorkouts, calGoals, goalLogs, groups, activeWorkout,
      customExercises, customStretches, workoutTemplates, bodyWeightLbs,
      userFoods, savedMeals, nutritionGoals,
      sleepLogs, weightLogs, hydrationLogs,
      recurringTransactions, externalCalendarFeeds, dailyReflections,
      budgetCategories, budgetTransactions, accounts,
      categories, monthlyBudgetCategories, transactionItems, categoryGroupSets,
      outlookProjection, budgetMetadata, surplusCarryovers,
    };
    writeLocalPlannerBackup(userId, payload);

    const timer = window.setTimeout(() => {
      if (!navigator.onLine) {
        enqueueOfflineOp({ table: "planner_data", action: "update", userId, payload });
        setSyncStatus("error");
        return;
      }
      setSyncStatus("saving");
      savePlannerData(userId, payload)
        .then(() => setSyncStatus("idle"))
        .catch(() => {
          enqueueOfflineOp({ table: "planner_data", action: "update", userId, payload });
          setSyncStatus("error");
        });
    }, 700);

    return () => window.clearTimeout(timer);
  }, [loaded, userId, calEvents, calTasks, calMeals, calWorkouts, calGoals, goalLogs, groups, activeWorkout,
      customExercises, customStretches, workoutTemplates, bodyWeightLbs, userFoods, savedMeals, nutritionGoals,
      sleepLogs, weightLogs, hydrationLogs, bodyProfile, alcoholLogs, recurringTransactions, externalCalendarFeeds, dailyReflections,
      categories, monthlyBudgetCategories, budgetCategories, budgetTransactions, accounts,
      categoryGroupSets, transactionItems, outlookProjection, budgetMetadata, surplusCarryovers]);

  const openModal = (m: ModalKind) => {
    if (m === "startWorkout" && activeWorkout) {
      showToast("Finish or discard your active workout before starting a new one");
      setShowWorkoutOverlay(true);
      setAddOpen(false);
      return;
    }
    setModal(m);
    setAddOpen(false);
  };

  const startWorkout = (
    name: string,
    workoutType: WorkoutType = "lift",
    template?: WorkoutTemplate,
  ) => {
    if (activeWorkout) {
      showToast("Finish or discard your active workout before starting a new one");
      setShowWorkoutOverlay(true);
      setModal(null);
      return;
    }
    const cloned = template ? cloneWorkoutTemplatePayload(template, true) : null;
    const effectiveType = template ? template.workoutType : workoutType;
    setActiveWorkout({
      name: name || template?.name || `${WORKOUT_TYPE_META[effectiveType].label} Session`,
      workoutType: effectiveType,
      startedAt: new Date().toISOString(),
      pausedAt: null,
      accumulatedPausedMs: 0,
      exercises: cloned?.exercises ?? [],
      cardio:
        effectiveType === "cardio"
          ? cloned?.cardio ?? { activity: "Run" }
          : undefined,
      stretches:
        effectiveType === "stretch"
          ? cloned?.stretches ?? []
          : undefined,
      sport:
        effectiveType === "sport"
          ? cloned?.sport ?? { sport: "Basketball", sessionType: "Pickup", intensity: 7 }
          : undefined,
    });
    setShowWorkoutOverlay(true);
    setModal(null);
  };

  const completeWorkout = () => {
    if (!activeWorkout) return;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");

    // Active Mode locks Date & Start Time to the live startedAt timestamp
    const startedDate = new Date(activeWorkout.startedAt);
    const dateStr = dKey(startedDate);
    const startTime = `${pad(startedDate.getHours())}:${pad(startedDate.getMinutes())}`;
    const endTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    const pausedOffset = activeWorkout.accumulatedPausedMs ?? 0;
    const effectiveEndMs = activeWorkout.pausedAt
      ? new Date(activeWorkout.pausedAt).getTime()
      : now.getTime();
    const activeDurationMin = Math.max(
      1,
      Math.round((effectiveEndMs - startedDate.getTime() - pausedOffset) / 60000)
    );

    const wType: WorkoutType = activeWorkout.workoutType ?? "lift";
    let finalCardio = activeWorkout.cardio;
    if (wType === "cardio" && finalCardio) {
      const calc = formatCardioMetrics({
        activity: finalCardio.activity,
        durationMin: activeDurationMin,
        distanceMiles: finalCardio.distanceMiles,
        floors: finalCardio.floors,
      });
      finalCardio = {
        ...finalCardio,
        avgPaceMinPerMile: calc.avgPaceMinPerMile,
        avgSpeedMph: calc.avgSpeedMph,
        floorsPerMin: calc.floorsPerMin,
      };
    }

    const caloriesManual = Boolean(activeWorkout.caloriesManual);
    const caloriesBurned =
      caloriesManual && activeWorkout.caloriesBurned !== undefined
        ? activeWorkout.caloriesBurned
        : estimateWorkoutCalories({
            workoutType: wType,
            durationMin: activeDurationMin,
            bodyWeightLbs: bodyWeightLbs ?? undefined,
            exercises: activeWorkout.exercises,
            cardio: finalCardio,
            sport: activeWorkout.sport,
          });

    setCalWorkouts(prev => [
      ...prev,
      {
        id: uid(),
        name: activeWorkout.name,
        workoutType: wType,
        date: dateStr,
        startTime,
        endTime,
        exercises: wType === "lift" ? activeWorkout.exercises : [],
        cardio: wType === "cardio" ? finalCardio : undefined,
        stretches: wType === "stretch" ? activeWorkout.stretches : undefined,
        sport: wType === "sport" ? activeWorkout.sport : undefined,
        caloriesBurned,
        caloriesManual,
      },
    ]);
    setActiveWorkout(null);
    setShowWorkoutOverlay(false);
    setIsWorkoutFocusMode(false);
    setScreen("fitness");
  };

  const handleSavePastWorkout = (workout: CalWorkout) => {
    setCalWorkouts(prev => [...prev, workout]);
    setScreen("fitness");
  };

  const handleUpdateWorkout = (workout: CalWorkout) => {
    setCalWorkouts(prev => prev.map(w => (w.id === workout.id ? workout : w)));
    setEditingWorkout(null);
  };

  const handleSaveWorkoutTemplate = (tpl: WorkoutTemplate) => {
    setWorkoutTemplates(prev => [tpl, ...prev]);
  };

  const handleUpdateWorkoutTemplate = (tpl: WorkoutTemplate) => {
    setWorkoutTemplates(prev => prev.map(t => (t.id === tpl.id ? tpl : t)));
  };

  const handleDeleteWorkoutTemplate = (id: string) => {
    setWorkoutTemplates(prev => prev.filter(t => t.id !== id));
  };

  const cancelWorkout = () => {
    setActiveWorkout(null);
    setShowWorkoutOverlay(false);
    setIsWorkoutFocusMode(false);
  };

  const toggleGoalLog = (goalId: string, date: Date) => {
    const dateStr = dKey(date);
    setGoalLogs(prev => {
      const exists = prev.find(l => l.goalId === goalId && l.date === dateStr);
      if (exists) return prev.filter(l => !(l.goalId === goalId && l.date === dateStr));
      return [...prev, { id: uid(), goalId, date: dateStr }];
    });
  };

  const openDetail = (kind: DetailKind, id: string) => setDetailItem({ kind, id });
  const closeDetail = () => setDetailItem(null);

  const updateEvent   = (e: CalEvent)   => {
    const next = isValidUuid(e.id) ? e : { ...e, id: generateUuid() };
    setCalEvents(p => p.map(x => x.id === e.id ? next : x));
    void syncEventRow(userId, next).then(({ error }) => {
      if (error) showToast(`Event sync failed: ${error}`);
    });
  };
  const updateTask    = (t: CalTask)    => {
    const next = isValidUuid(t.id) ? t : { ...t, id: generateUuid() };
    setCalTasks(p => p.map(x => x.id === t.id ? next : x));
    void syncTaskRow(userId, next).then(({ error }) => {
      if (error) showToast(`Task sync failed: ${error}`);
    });
  };
  const updateGoal    = (g: CalGoal)    => {
    const next = isValidUuid(g.id) ? g : { ...g, id: generateUuid() };
    setCalGoals(p => p.map(x => x.id === g.id ? next : x));
    void syncGoalRow(userId, next).then(({ error }) => {
      if (error) showToast(`Goal sync failed: ${error}`);
    });
  };
  const updateMeal    = (m: CalMeal)    => setCalMeals(p => p.map(x => x.id === m.id ? m : x));
  
  const updateTransaction = (t: BudgetTransaction) => setBudgetTransactions(p => p.map(x => x.id === t.id ? t : x));
  const updateAccounts = (accounts: Account[]) => setAccounts(accounts);

  const deleteEvent   = (id: string) => {
    setCalEvents(p => p.filter(x => x.id !== id));
    void deleteEventRow(id).then(({ error }) => {
      if (error) showToast(`Event delete sync failed: ${error}`);
    });
  };
  const deleteTask    = (id: string) => {
    setCalTasks(p => p.filter(x => x.id !== id));
    void deleteTaskRow(id).then(({ error }) => {
      if (error) showToast(`Task delete sync failed: ${error}`);
    });
  };
  const deleteGoal    = (id: string) => {
    setCalGoals(p => p.filter(x => x.id !== id));
    void deleteGoalRow(id).then(({ error }) => {
      if (error) showToast(`Goal delete sync failed: ${error}`);
    });
  };
  const deleteMeal    = (id: string) => setCalMeals(p => p.filter(x => x.id !== id));
  const deleteWorkout = (id: string) => setCalWorkouts(p => p.filter(x => x.id !== id));

  const handleAddEvent = (e: CalEvent) => {
    setCalEvents(p => [...p, e]);
    setScreen(prev => (prev === "calendar" ? "calendar" : "home"));
    setTodayTab("all");
    setSelectedDate(new Date(e.startDate + "T00:00:00"));
    void syncEventRow(userId, e).then(({ error }) => {
      if (error) showToast(`Event sync failed: ${error}`);
    });
  };
  const handleAddTask = (t: CalTask) => {
    setCalTasks(p => [...p, t]);
    setScreen(prev => (prev === "calendar" ? "calendar" : "home"));
    setTodayTab("all");
    setSelectedDate(new Date(t.dueDate + "T00:00:00"));
    void syncTaskRow(userId, t).then(({ error }) => {
      if (error) showToast(`Task sync failed: ${error}`);
    });
  };
  const upsertUserFood = (food: FoodItem) => {
    const norm = food.name.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    setUserFoods(prev => {
      const idx = prev.findIndex(f => f.name.trim().toLowerCase() === norm || f.id === food.id);
      if (idx >= 0) {
        const existing = prev[idx];
        const updated: FoodItem = {
          ...existing,
          lastUsedAt: nowIso,
          useCount: (existing.useCount ?? 1) + 1,
        };
        return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      }
      return [{ ...food, isCustom: true, lastUsedAt: nowIso, useCount: 1 }, ...prev];
    });
  };

  const upsertSavedMeal = (meal: SavedMeal) => {
    const norm = meal.name.trim().toLowerCase();
    setSavedMeals(prev => {
      const idx = prev.findIndex(m => m.name.trim().toLowerCase() === norm);
      if (idx >= 0) {
        const updated: SavedMeal = { ...meal, id: prev[idx].id };
        return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
      }
      return [meal, ...prev];
    });
  };

  const handleAddGoal = (g: CalGoal) => {
    setCalGoals(p => [...p, g]);
    setScreen("goals");
    void syncGoalRow(userId, g).then(({ error }) => {
      if (error) showToast(`Goal sync failed: ${error}`);
    });
  };

  const handleAddBudgetTransaction = (transaction: BudgetTransaction) => {
    setBudgetTransactions(p => [...p, transaction]);
  };

  const handleDeleteBudgetTransaction = (id: string) => {
    setBudgetTransactions(p => p.filter(t => t.id !== id));
  };

  const handleAddAccount = (account: Account) => {
    setAccounts(p => [...p, account]);
  };

  const handleDeleteAccount = (id: string) => {
    setAccounts(p => p.filter(a => a.id !== id));
  };

  const handleSaveCategoryGroupSet = (set: CategoryGroupSet) => {
    setCategoryGroupSets(p => [...p, set]);
  };

  const handleApplyCategoryGroupSet = (setId: string) => {
    const set = categoryGroupSets.find(s => s.id === setId);
    if (!set) return;
    
    const currentMonthKey = getMonthKey(new Date());
    const newCategories = set.categories.map(cat => ({
      ...cat,
      id: Date.now().toString() + Math.random().toString(36).slice(2, 9),
      monthKey: currentMonthKey,
      type: "expense" as const,
    }));
    
    setBudgetCategories(p => [...p, ...newCategories]);
  };

  const handleToggleTask = (rawId: string, occurrenceDate?: string) => {
    const hasComposite = rawId.includes("__");
    const taskId = hasComposite ? rawId.split("__")[0] : rawId;
    const parent = calTasks.find(t => t.id === taskId);
    if (!parent) return;
    const targetDate =
      occurrenceDate ||
      (hasComposite ? rawId.split("__")[1] : undefined) ||
      parent.dueDate ||
      dKey(selectedDate);

    const rule = normalizeTaskRepeatRule(parent);
    let updatedTask: CalTask;
    if (!rule) {
      const nextDone = !parent.done;
      // One-way cascade: marking the parent task done marks ALL subtasks done.
      const nextSubtasks = nextDone
        ? (parent.subtasks ?? []).map(st => ({ ...st, done: true }))
        : parent.subtasks ?? [];
      updatedTask = { ...parent, done: nextDone, subtasks: nextSubtasks };
    } else {
      // Google Calendar-style: immediately toggle ONLY this occurrenceDate in completedDates
      const existing = new Set(parent.completedDates ?? []);
      if (existing.has(targetDate)) existing.delete(targetDate);
      else existing.add(targetDate);
      updatedTask = {
        ...parent,
        done: false,
        completedDates: Array.from(existing).sort(),
      };
    }

    setCalTasks(prev => prev.map(t => (t.id === taskId ? updatedTask : t)));
    void syncTaskRow(userId, updatedTask);
  };

  const handleToggleSubtask = (taskId: string, subtaskId: string) => {
    const resolvedId = taskId.includes("__") ? taskId.split("__")[0] : taskId;
    const parent = calTasks.find(t => t.id === resolvedId);
    if (!parent) return;
    // One-way rule: toggling a subtask ONLY toggles that subtask, never the parent.
    const nextSubtasks = (parent.subtasks ?? []).map(st =>
      st.id === subtaskId ? { ...st, done: !st.done } : st
    );
    const updatedTask: CalTask = { ...parent, subtasks: nextSubtasks };
    setCalTasks(prev => prev.map(t => (t.id === resolvedId ? updatedTask : t)));
    void syncTaskRow(userId, updatedTask);
  };

  const applyTaskScopeChoice = (choice: "single" | "all") => {
    if (!taskScopePending) return;
    const { taskId, occurrenceDate, isCompleting } = taskScopePending;
    const parent = calTasks.find(t => t.id === taskId);
    setTaskScopePending(null);
    if (!parent) return;

    let updated: CalTask;
    if (choice === "single") {
      const existing = new Set(parent.completedDates ?? []);
      if (isCompleting) existing.add(occurrenceDate);
      else existing.delete(occurrenceDate);
      updated = {
        ...parent,
        done: false,
        completedDates: Array.from(existing).sort(),
      };
    } else {
      updated = {
        ...parent,
        done: isCompleting,
        completedDates: isCompleting ? parent.completedDates ?? [] : [],
      };
    }

    setCalTasks(prev => prev.map(t => (t.id === taskId ? updated : t)));
    void syncTaskRow(userId, updated);
  };

  const handleRolloverTasksToTomorrow = (taskIds: string[]) => {
    if (taskIds.length === 0) return;
    const tomorrowKey = dKey(addDays(todayDate(), 1));
    const idSet = new Set(taskIds);
    setCalTasks(prev =>
      prev.map(t => (idSet.has(t.id) ? { ...t, dueDate: tomorrowKey } : t))
    );
  };

  const handleMoveTasksToToday = (taskIds: string[], occurrenceDate?: string) => {
    if (taskIds.length === 0) return;
    const todayStr = dKey(todayDate());
    const idSet = new Set(taskIds);
    const toSync: CalTask[] = [];
    const newStandalone: CalTask[] = [];

    setCalTasks(prev => {
      const mapped = prev.map(t => {
        if (!idSet.has(t.id)) return t;
        const rule = normalizeTaskRepeatRule(t);
        if (rule) {
          // Recurring task: exclude original occurrenceDate & detach a standalone Today copy
          const exclDate = occurrenceDate || dKey(selectedDate);
          const nextExcluded = Array.from(new Set([...(t.excludedDates ?? []), exclDate])).sort();
          const updatedParent: CalTask = { ...t, excludedDates: nextExcluded };
          const detached: CalTask = {
            ...t,
            id: generateUuid(),
            dueDate: todayStr,
            dueTime: "",
            done: false,
            repeat: null,
            repeatDays: [],
            completedDates: [],
            excludedDates: [],
          };
          toSync.push(updatedParent);
          newStandalone.push(detached);
          return updatedParent;
        }
        const next: CalTask = { ...t, dueDate: todayStr, dueTime: "" };
        toSync.push(next);
        return next;
      });
      return [...mapped, ...newStandalone];
    });

    for (const ut of [...toSync, ...newStandalone]) {
      void syncTaskRow(userId, ut).then(({ error }) => {
        if (error) showToast(`Task sync failed: ${error}`);
      });
    }
    showToast(`Moved ${taskIds.length} task${taskIds.length === 1 ? "" : "s"} to today`);
  };

  const handleDismissInsight = (id: string) => {
    dismissInsight(id);
    setDismissedInsightIds(getActiveDismissedIds());
  };

  const handleResetDismissedInsights = () => {
    try {
      localStorage.removeItem("osp_dismissed_insights");
    } catch {
      /* ignore */
    }
    setDismissedInsightIds([]);
    showToast("Dismissed insights reset");
  };

  const fullBackupPayload: PlannerDataPayload = {
    calEvents, calTasks, calMeals, calWorkouts, calGoals, goalLogs, groups, activeWorkout,
    customExercises, customStretches, workoutTemplates, bodyWeightLbs,
    userFoods, savedMeals, nutritionGoals,
    sleepLogs, weightLogs, hydrationLogs,
    recurringTransactions, externalCalendarFeeds, dailyReflections,
    budgetCategories, budgetTransactions, accounts,
    categories, monthlyBudgetCategories, transactionItems, categoryGroupSets,
    outlookProjection, budgetMetadata, surplusCarryovers,
  };

  const sharedProps = { selectedDate, setSelectedDate, calEvents, calTasks, calWorkouts, calGoals, groups };

  const handleSaveSleepLog = (log: SleepLog) => {
    setSleepLogs(prev => {
      const idx = prev.findIndex(l => l.date === log.date);
      if (idx >= 0) return prev.map((item, i) => (i === idx ? log : item));
      return [log, ...prev];
    });
  };

  const handleSaveWeightLog = (log: WeightLog) => {
    setWeightLogs(prev => {
      const idx = prev.findIndex(l => l.date === log.date);
      if (idx >= 0) return prev.map((item, i) => (i === idx ? log : item));
      return [log, ...prev];
    });
    const asLbs = log.unit === "lbs" ? log.weight : Number((log.weight * 2.20462).toFixed(1));
    setBodyWeightLbs(asLbs);
  };

  const handleUpdateBodyProfile = (next: BodyProfile) => {
    setBodyProfile(next);
    try { localStorage.setItem("osp_body_profile", JSON.stringify(next)); } catch { /* ignore */ }
  };

  const handleSaveAlcoholLog = (log: AlcoholLog) => {
    const safeLog: AlcoholLog = {
      ...log,
      id: isValidUuid(log.id) ? log.id : generateUuid(),
    };
    setAlcoholLogs(prev => {
      const idx = prev.findIndex(a => a.id === safeLog.id);
      const next = idx >= 0 ? prev.map((x, i) => (i === idx ? safeLog : x)) : [safeLog, ...prev];
      try { localStorage.setItem("osp_alcohol_logs", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleDeleteAlcoholLog = (id: string) => {
    setAlcoholLogs(prev => {
      const next = prev.filter(a => a.id !== id);
      try { localStorage.setItem("osp_alcohol_logs", JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleUpdateHydration = (dateStr: string, cups: number, goalCups: number) => {
    setHydrationLogs(prev => {
      const idx = prev.findIndex(h => h.date === dateStr);
      const next: HydrationLog = { date: dateStr, cups: Math.max(0, cups), goalCups };
      if (idx >= 0) return prev.map((item, i) => (i === idx ? next : item));
      return [...prev, next];
    });
  };

  const handleSaveRecurring = (rec: RecurringTransaction) => {
    setRecurringTransactions(prev => {
      const idx = prev.findIndex(r => r.id === rec.id);
      if (idx >= 0) return prev.map((x, i) => (i === idx ? rec : x));
      return [rec, ...prev];
    });
  };

  const handleDeleteRecurring = (id: string) => {
    setRecurringTransactions(prev => prev.filter(r => r.id !== id));
  };

  const syncAllExternalFeeds = async (feedsToSync: ExternalCalendarFeed[] = externalCalendarFeeds) => {
    const urlFeeds = feedsToSync.filter(f => Boolean(f.url));
    if (urlFeeds.length === 0) return;
    setSyncingExternal(true);
    try {
      const fetchedGroups = await Promise.all(
        urlFeeds.map(async f => {
          try {
            return await fetchExternalCalendarFeed(f);
          } catch {
            return externalEvents.filter(ev => ev.externalFeedId === f.id);
          }
        })
      );
      const urlFeedIds = new Set(urlFeeds.map(f => f.id));
      const keptStatic = externalEvents.filter(ev => !ev.externalFeedId || !urlFeedIds.has(ev.externalFeedId));
      const nextAll = [...keptStatic, ...fetchedGroups.flat()];
      setExternalEvents(nextAll);
      writeCachedExternalEvents(nextAll);
      showToast("External calendars synced");
    } finally {
      setSyncingExternal(false);
    }
  };

  const handleAddExternalFeed = async (feed: ExternalCalendarFeed) => {
    const nextFeeds = [...externalCalendarFeeds, feed];
    setExternalCalendarFeeds(nextFeeds);
    await syncAllExternalFeeds(nextFeeds);
  };

  const handleDeleteExternalFeed = (feedId: string) => {
    setExternalCalendarFeeds(prev => prev.filter(f => f.id !== feedId));
    setExternalEvents(prev => {
      const next = prev.filter(ev => ev.externalFeedId !== feedId);
      writeCachedExternalEvents(next);
      return next;
    });
  };

  const handleUploadIcsFile = (label: string, color: string, rawText: string) => {
    const feed: ExternalCalendarFeed = {
      id: `ics-${uid()}`,
      label,
      color,
      lastSyncedAt: new Date().toISOString(),
    };
    const parsedEvents = parseIcsTextToEvents(rawText, feed);
    setExternalCalendarFeeds(prev => [...prev, feed]);
    setExternalEvents(prev => {
      const next = [...prev, ...parsedEvents];
      writeCachedExternalEvents(next);
      return next;
    });
    showToast(`Imported ${parsedEvents.length} event${parsedEvents.length === 1 ? "" : "s"} from ${label}`);
  };

  const handleQuickCaptureConfirm = (parsed: ParsedQuickCapture) => {
    if (parsed.intent === "expense" && parsed.amount !== undefined) {
      const primaryAcc = accounts.find(a => a.type === "checking") || accounts.find(a => a.type === "credit") || accounts[0];
      handleAddBudgetTransaction({
        id: `qc-tx-${uid()}`,
        categoryId: parsed.categoryId ?? null,
        amount: parsed.amount,
        description: parsed.description || "Expense",
        date: parsed.dateStr || dKey(todayDate()),
        type: "expense",
        accountId: primaryAcc?.id || "",
        paymentMethod: primaryAcc?.type === "credit" ? "credit" : "debit",
        isCreditPaid: primaryAcc?.type !== "credit",
        flowType: "spending",
      });
      showToast(`Logged $${parsed.amount.toFixed(2)} — ${parsed.description}`);
    } else if (parsed.intent === "event") {
      handleAddEvent({
        id: uid(),
        title: parsed.title || "Event",
        startDate: parsed.dateStr || dKey(todayDate()),
        endDate: parsed.dateStr || dKey(todayDate()),
        startTime: parsed.startTime || "12:00",
        endTime: parsed.endTime || "13:00",
        allDay: false,
        groupId: null,
        notes: "",
        repeatDays: [],
      });
      showToast(`Added event: ${parsed.title}`);
    } else if (parsed.intent === "task") {
      handleAddTask({
        id: uid(),
        title: parsed.title || "Task",
        dueDate: parsed.dateStr || dKey(todayDate()),
        dueTime: "",
        groupId: "",
        notes: "",
        done: false,
        repeatDays: [],
        subtasks: [],
      });
      showToast(`Added task: ${parsed.title}`);
    } else if (parsed.intent === "food") {
      setFoodModalInitialQuery(parsed.foodQuery || "");
      setModal("meal");
    }
  };

  const allCalEvents = [...calEvents, ...externalEvents];
  const detailEvents = showUSHolidays
    ? [
        ...allCalEvents,
        ...getUSHolidaysForYear(selectedDate.getFullYear() - 1, includeHolidayObservances),
        ...getUSHolidaysForYear(selectedDate.getFullYear(), includeHolidayObservances),
        ...getUSHolidaysForYear(selectedDate.getFullYear() + 1, includeHolidayObservances),
      ]
    : allCalEvents;

  const handleSaveReflection = (refl: DailyReflection) => {
    setDailyReflections(prev => {
      const idx = prev.findIndex(r => r.date === refl.date);
      if (idx >= 0) return prev.map((x, i) => (i === idx ? refl : x));
      return [refl, ...prev];
    });
  };

  const handleTimeBlockTask = (taskId: string, dueTime: string, durationMinutes: number) => {
    setCalTasks(prev =>
      prev.map(t => (t.id === taskId ? { ...t, dueTime, durationMinutes } : t))
    );
    showToast(`Time-blocked at ${dueTime} (${durationMinutes}m)`);
  };

  const handleFocusComplete = (target: FocusSessionTarget) => {
    if (target.kind === "task") {
      setCalTasks(prev => prev.map(t => (t.id === target.id ? { ...t, done: true } : t)));
      showToast(`Completed task: ${target.title}`);
    } else {
      const todayKey = dKey(todayDate());
      setGoalLogs(prev =>
        prev.some(l => l.goalId === target.id && l.date === todayKey)
          ? prev
          : [...prev, { id: uid(), goalId: target.id, date: todayKey }]
      );
      showToast(`Logged goal: ${target.title}`);
    }
  };

  const insightsDataset: InsightsDataset = {
    calEvents: allCalEvents,
    calTasks,
    calGoals,
    goalLogs,
    calWorkouts,
    calMeals,
    budgetTransactions,
    monthlyBudgetCategories,
    categories,
    budgetCategories,
    accounts,
    nutritionGoals,
    sleepLogs,
    weightLogs,
    dailyReflections,
    alcoholLogs,
    bodyProfile,
  };
  const activeInsights = detectCrossDomainTrends(insightsDataset).filter(
    t => !dismissedInsightIds.includes(t.id)
  );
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
  const hasNewInsights = activeInsights.length > 0;

  return (
    <div className="relative min-h-screen w-full flex flex-col md:flex-row bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {/* ── Desktop Sidebar ── */}
      <aside
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-[100dvh] bg-[#E5DDD0] dark:bg-[#151B23] border-r border-[var(--divider)] transition-[width] duration-200 ${
          sidebarCollapsed ? "w-16" : "w-60"
        }`}
      >
        <div className={`${sidebarCollapsed ? "px-2 pt-6 pb-4 flex flex-col items-center gap-3" : "px-4 pt-6 pb-4 flex items-center justify-between gap-2"}`}>
          <button
            type="button"
            onClick={() => setScreen("home")}
            title="One Stop Planner"
            className="flex items-center gap-3 text-left group active:scale-[0.97] transition-all duration-150 min-w-0"
          >
            <CompassStarLogo size={30} className="shrink-0 group-hover:scale-105 transition-transform duration-200" />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-lg leading-tight tracking-tight truncate">One Stop</h1>
                <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#5B6570] dark:text-[#9AA5B1]">Planner</p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors shrink-0"
          >
            {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        </div>

        <nav className={`flex-1 ${sidebarCollapsed ? "px-2" : "px-3"} space-y-1 overflow-y-auto`}>
          {SIDEBAR_ITEMS.map(item => {
            const active = screen === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setScreen(item.id)}
                title={item.label}
                className={[
                  `w-full flex items-center ${sidebarCollapsed ? "justify-center px-0 py-2.5" : "gap-3 px-4 py-2.5"} rounded-full text-sm font-semibold transition-all duration-200 active:scale-[0.97] relative`,
                  active
                    ? "bg-[#76ABAE]/18 text-[#76ABAE]"
                    : "text-[#5B6570] dark:text-[#9AA5B1] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                ].join(" ")}
              >
                <item.icon size={17} strokeWidth={1.8} className={active ? "text-[#76ABAE]" : "opacity-80"} />
                {!sidebarCollapsed && <span className="flex-1 text-left truncate">{item.label}</span>}
                {item.id === "insights" && hasNewInsights && (
                  <span
                    className={`w-2 h-2 rounded-full bg-[var(--accent-primary)] ${sidebarCollapsed ? "absolute top-1.5 right-1.5" : ""}`}
                    aria-label="New insights available"
                  />
                )}
                {!sidebarCollapsed && active && !(item.id === "insights" && hasNewInsights) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#76ABAE]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className={`${sidebarCollapsed ? "px-2" : "px-4"} pb-5`}>
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            title={`Quick Add (${getCommandShortcutLabel()})`}
            className={`w-full btn-primary flex items-center ${
              sidebarCollapsed ? "justify-center p-2.5" : "justify-between gap-2 px-3.5 py-2.5"
            } text-sm`}
          >
            {sidebarCollapsed ? (
              <Plus size={16} />
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <Plus size={15} /> Quick Add
                </span>
                <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-black/15 text-current font-normal">
                  {getCommandShortcutLabel()}
                </kbd>
              </>
            )}
          </button>
        </div>

        <div className="px-3 py-4 border-t border-[var(--divider)] space-y-2">
          {(!offlineSync.isOnline || offlineSync.isSyncing || offlineSync.justSynced) && (
            <div className="px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-2 bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
              <span
                className="w-2 h-2 rounded-full flex-shrink-0"
                style={{
                  backgroundColor: !offlineSync.isOnline
                    ? "#D99B43"
                    : "#76ABAE",
                }}
              />
              <span className="truncate text-[#303841] dark:text-[#EFE8DD]">
                {!offlineSync.isOnline
                  ? `Offline · ${offlineSync.pendingCount} pending`
                  : offlineSync.isSyncing
                  ? "Syncing..."
                  : "Synced"}
              </span>
            </div>
          )}
          <div
            onClick={() => setScreen("settings")}
            className={`flex items-center gap-3 px-3 py-2 rounded-full transition-all duration-200 active:scale-[0.97] cursor-pointer ${
              screen === "settings"
                ? "bg-[#76ABAE]/18 text-[#76ABAE]"
                : "hover:bg-black/5 dark:hover:bg-white/5"
            }`}
          >
            <div className={`w-9 h-9 rounded-full flex items-center justify-center border text-[11px] font-bold flex-shrink-0 ${
              screen === "settings"
                ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                : "bg-[#F7F3EC] dark:bg-[#26303D] text-[#76ABAE] border-[var(--divider)]"
            }`}>
              {username.slice(0, 2).toUpperCase()}
            </div>
            <span className={`flex-1 text-left text-sm font-semibold truncate capitalize ${
              screen === "settings" ? "text-[#76ABAE]" : "text-[#303841] dark:text-[#EFE8DD]"
            }`}>
              {username}
            </span>
            <button onClick={e => { e.stopPropagation(); setDarkMode(!darkMode); }}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] hover:scale-110 active:scale-[0.97] transition-all duration-150 flex-shrink-0"
              aria-label="Toggle theme">
              <Moon size={14} className="text-[#5B6570] dark:text-[#76ABAE]" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main Content Area ── */}
      <main className="flex-1 w-full min-w-0 overflow-x-hidden md:h-[100dvh] md:overflow-y-auto">
        {/* ── Minimal Mobile Header Bar (Section Title + Top-Right Insights & Settings) ── */}
        <header className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 bg-[var(--bg-primary)]/95 backdrop-blur-xl border-b border-[var(--divider)]">
          <button
            type="button"
            onClick={() => setScreen("home")}
            className="flex items-center gap-2.5 text-left active:scale-[0.97] transition-all duration-150 min-h-[44px]"
          >
            <CompassStarLogo size={24} className="shrink-0" />
            <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {screen === "home"
                ? "Home"
                : screen === "calendar" || screen === "goals"
                ? "Calendar"
                : screen === "nutrition" || screen === "fitness"
                ? "Health"
                : screen === "budget"
                ? "Budget"
                : screen === "insights"
                ? "Insights"
                : "Settings"}
            </span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setScreen("insights")}
              aria-label="Insights"
              title="Insights"
              className={`relative w-11 h-11 rounded-lg flex items-center justify-center transition-colors active:scale-95 ${
                screen === "insights"
                  ? "bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <CompassStarOutlineIcon size={20} strokeWidth={screen === "insights" ? 2.2 : 1.8} />
              {hasNewInsights && screen !== "insights" && (
                <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setScreen("settings")}
              aria-label="Settings"
              title="Settings"
              className={`w-11 h-11 rounded-lg flex items-center justify-center transition-colors active:scale-95 ${
                screen === "settings"
                  ? "bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Settings size={20} strokeWidth={screen === "settings" ? 2.2 : 1.8} />
            </button>
          </div>
        </header>

        <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-8 xl:px-12 py-4 lg:py-8 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-10">
          <div key={screen} className="animate-view-fade">
          {screen === "home"   && <ExecutiveCommandCenter {...sharedProps} calMeals={calMeals} alcoholLogs={alcoholLogs} activeWorkout={activeWorkout} setCalTasks={setCalTasks} goalLogs={goalLogs} toggleGoalLog={toggleGoalLog} onDetail={openDetail} onModal={openModal} onNavigate={setScreen} username={displayName} budgetCategories={budgetCategories} budgetTransactions={budgetTransactions} monthlyBudgetCategories={monthlyBudgetCategories} categories={categories} accounts={accounts} dismissedInsightIds={dismissedInsightIds} onDismissInsight={handleDismissInsight} onOpenInsights={(tab) => { if (tab) openReview(tab === "coach" ? "weekly" : tab); else setScreen("insights"); }} onOpenReview={openReview} onRolloverTasksToTomorrow={handleRolloverTasksToTomorrow} onMoveTasksToToday={handleMoveTasksToToday} onToggleTask={handleToggleTask} onToggleSubtask={handleToggleSubtask} onAddEvent={handleAddEvent} onDeleteEvent={deleteEvent} onAddMeals={entries => setCalMeals(p => [...p, ...entries])} onDeleteMeal={deleteMeal} workoutTemplates={workoutTemplates} onStartWorkoutFromTemplate={(tpl, name, wt) => startWorkout(name, wt || "lift", tpl ?? undefined)} nutritionGoals={nutritionGoals} sleepLogs={sleepLogs} onSaveSleepLog={handleSaveSleepLog} hydrationLogs={hydrationLogs} onUpdateHydration={handleUpdateHydration} dailyReflections={dailyReflections} onSaveReflection={handleSaveReflection} onTimeBlockTask={handleTimeBlockTask} onStartFocus={setFocusTarget} showUSHolidays={showUSHolidays} includeHolidayObservances={includeHolidayObservances} />}
          {(screen === "nutrition" || screen === "fitness") && (
            <HealthView
              initialTab={screen === "fitness" ? "workouts" : "overview"}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              calMeals={calMeals}
              nutritionGoals={nutritionGoals}
              onUpdateNutritionGoals={setNutritionGoals}
              userFoods={userFoods}
              onAddUserFood={upsertUserFood}
              onDeleteUserFood={id => setUserFoods(p => p.filter(f => f.id !== id))}
              savedMeals={savedMeals}
              onAddSavedMeal={upsertSavedMeal}
              onDeleteSavedMeal={id => setSavedMeals(p => p.filter(m => m.id !== id))}
              onAddMeals={entries => setCalMeals(p => [...p, ...entries])}
              onUpdateMeal={updateMeal}
              onDeleteMeal={deleteMeal}
              onDetail={openDetail}
              calWorkouts={calWorkouts}
              calEvents={calEvents}
              calTasks={calTasks}
              bodyWeightLbs={bodyWeightLbs ?? undefined}
              weightLogs={weightLogs}
              onSaveWeightLog={handleSaveWeightLog}
              hydrationLogs={hydrationLogs}
              onUpdateHydration={handleUpdateHydration}
              sleepLogs={sleepLogs}
              onSaveSleepLog={handleSaveSleepLog}
              dailyReflections={dailyReflections}
              onSaveReflection={handleSaveReflection}
              bodyProfile={bodyProfile}
              onChangeBodyProfile={handleUpdateBodyProfile}
              alcoholLogs={alcoholLogs}
              onSaveAlcoholLog={handleSaveAlcoholLog}
              onDeleteAlcoholLog={handleDeleteAlcoholLog}
              budgetCategories={budgetCategories}
              monthlyBudgetCategories={monthlyBudgetCategories}
              categories={categories}
              budgetTransactions={budgetTransactions}
              workoutsContent={
                <FitnessView
                  embedded
                  selectedDate={selectedDate}
                  setSelectedDate={setSelectedDate}
                  calMeals={calMeals}
                  calWorkouts={calWorkouts}
                  calEvents={calEvents}
                  calTasks={calTasks}
                  activeWorkout={activeWorkout}
                  onModal={openModal}
                  onResumeWorkout={() => setShowWorkoutOverlay(true)}
                  onDetail={openDetail}
                  onEditWorkout={w => setEditingWorkout(w)}
                  bodyWeightLbs={bodyWeightLbs ?? undefined}
                  nutritionGoals={nutritionGoals}
                  sleepLogs={sleepLogs}
                  onSaveSleepLog={handleSaveSleepLog}
                />
              }
            />
          )}
          {(screen === "calendar" || screen === "goals") && (
            <CalendarView
              initialSection={screen === "goals" ? "goals" : "schedule"}
              selectedDate={selectedDate}
              setSelectedDate={setSelectedDate}
              calEvents={allCalEvents}
              calTasks={calTasks}
              calWorkouts={calWorkouts}
              groups={groups}
              onToggleTask={handleToggleTask}
              onToggleSubtask={handleToggleSubtask}
              onOpenDetail={openDetail}
              onOpenReview={openReview}
              showReviewEvents={showReviewEvents}
              reviewEventTime={reviewEventTime}
              onModal={openModal}
              externalCalendarFeeds={externalCalendarFeeds}
              onAddExternalFeed={handleAddExternalFeed}
              onDeleteExternalFeed={handleDeleteExternalFeed}
              onSyncExternalFeeds={() => syncAllExternalFeeds()}
              onUploadIcsFile={handleUploadIcsFile}
              syncingExternal={syncingExternal}
              onTimeBlockTask={handleTimeBlockTask}
              onMoveTasksToToday={handleMoveTasksToToday}
              onStartFocus={setFocusTarget}
              showUSHolidays={showUSHolidays}
              onToggleUSHolidays={setShowUSHolidays}
              includeHolidayObservances={includeHolidayObservances}
              onToggleHolidayObservances={setIncludeHolidayObservances}
              calGoals={calGoals}
              goalLogs={goalLogs}
              onToggleGoalLog={toggleGoalLog}
              accounts={accounts}
              budgetTransactions={budgetTransactions}
              onOpenBudget={() => setScreen("budget")}
              calMeals={calMeals}
              alcoholLogs={alcoholLogs}
              onOpenHealth={() => setScreen("nutrition")}
              goalsContent={
                <GoalsView
                  embedded
                  calGoals={calGoals}
                  groups={groups}
                  goalLogs={goalLogs}
                  calEvents={calEvents}
                  onModal={openModal}
                  toggleGoalLog={toggleGoalLog}
                  habitAutoCtx={habitAutoCtx}
                  onUpdateGoal={updateGoal}
                  onDetail={openDetail}
                  accounts={accounts}
                  budgetTransactions={budgetTransactions}
                  onStartFocus={setFocusTarget}
                />
              }
            />
          )}
          {screen === "budget"  && <BudgetView 
            categories={categories} 
            monthlyBudgetCategories={monthlyBudgetCategories}
            transactions={budgetTransactions} 
            accounts={accounts} 
            categoryGroupSets={categoryGroupSets}
            transactionItems={transactionItems}
            budgetMetadata={budgetMetadata}
            surplusCarryovers={surplusCarryovers}
            onAddCategory={(cat) => setCategories(p => [...p, cat])} 
            onUpdateCategory={(cat) => setCategories(p => p.map(c => c.id === cat.id ? cat : c))}
            onAddMonthlyCategory={(mc) => setMonthlyBudgetCategories(p => [...p, mc])}
            onUpdateMonthlyCategory={(mc) => setMonthlyBudgetCategories(p => p.map(m => m.id === mc.id ? mc : m))}
            onRemoveMonthlyCategory={(id) => setMonthlyBudgetCategories(p => p.filter(m => m.id !== id))}
            onDeleteCategory={(id) => setCategories(p => p.filter(c => c.id !== id))}
            onAddTransaction={handleAddBudgetTransaction} 
            onUpdateTransaction={updateTransaction}
            onDeleteTransaction={handleDeleteBudgetTransaction}
            onAddTransactionItem={(item) => setTransactionItems(p => [...p, item])}
            onAddAccount={handleAddAccount}
            onDeleteAccount={handleDeleteAccount}
            onUpdateAccount={(account) => setAccounts(p => p.map(a => a.id === account.id ? account : a))}
            onUpdateAccounts={updateAccounts}
            onSaveCategoryGroupSet={handleSaveCategoryGroupSet} 
            onApplyCategoryGroupSet={handleApplyCategoryGroupSet}
            onUpdateBudgetMetadata={(meta) => setBudgetMetadata(meta)}
            onCreateSurplusCarryover={(carryover) => setSurplusCarryovers(p => [...p, carryover])}
            onMarkSurplusApplied={(id) => setSurplusCarryovers(p => p.map(sc => sc.id === id ? { ...sc, applied: true } : sc))}
            recurringTransactions={recurringTransactions}
            onSaveRecurring={handleSaveRecurring}
            onDeleteRecurring={handleDeleteRecurring}
          />}
          {screen === "insights" && (
            <InsightsView
              dataset={insightsDataset}
              dismissedIds={dismissedInsightIds}
              onDismissTrend={handleDismissInsight}
              initialTab={insightsInitialTab}
              targetDate={insightsTargetDate}
              showReviewEvents={showReviewEvents}
              reviewEventTime={reviewEventTime}
              onUpdateReviewCalendarPrefs={handleUpdateReviewCalendarPrefs}
              onReviewCompletionChange={() => setReviewStateTick(t => t + 1)}
            />
          )}
          {screen === "settings" && (
            <SettingsView
              username={displayName}
              userId={userId}
              syncStatus={syncStatus}
              darkMode={darkMode}
              onToggleDarkMode={() => {
                const nextMode = darkMode ? "light" : "dark";
                handleUpdateAppPreferences({ themeMode: nextMode });
              }}
              appPreferences={appPreferences}
              onUpdateAppPreferences={handleUpdateAppPreferences}
              onDisplayNameChange={setDisplayName}
              notificationSettings={notificationSettings}
              onSaveNotificationSettings={async (settings) => {
                await saveNotificationSettings(userId, settings);
                setNotificationSettings(settings);
              }}
              bodyWeightLbs={bodyWeightLbs}
              onChangeBodyWeightLbs={setBodyWeightLbs}
              nutritionGoals={nutritionGoals}
              onUpdateNutritionGoals={setNutritionGoals}
              bodyProfile={bodyProfile}
              onChangeBodyProfile={handleUpdateBodyProfile}
              weightLogs={weightLogs}
              fullBackupPayload={fullBackupPayload}
              budgetTransactions={budgetTransactions}
              categories={categories}
              accounts={accounts}
              calWorkouts={calWorkouts}
              calMeals={calMeals}
              externalFeedCount={externalCalendarFeeds.length}
              onResetDismissedInsights={handleResetDismissedInsights}
              showReviewEvents={showReviewEvents}
              reviewEventTime={reviewEventTime}
              onUpdateReviewCalendarPrefs={handleUpdateReviewCalendarPrefs}
              onReplayTutorial={() => setTutorialOpen(true)}
              onNavigate={setScreen}
              onSignOut={onSignOut}
            />
          )}
          </div>
        </div>
      </main>

      <BottomNav screen={screen} onChange={setScreen} onAccountClick={() => setScreen("settings")} onAddClick={() => setMobileQuickLogOpen(true)} username={displayName} hasInsightsDot={hasNewInsights} />

        {mobileQuickLogOpen && (
          <MobileQuickLogSheet
            categories={categories}
            onQuickCaptureConfirm={handleQuickCaptureConfirm}
            onLogMeal={() => openModal("meal")}
            onScanBarcode={() => openModal("meal")}
            onLogExpense={() => setScreen("budget")}
            onStartWorkout={() => openModal("startWorkout")}
            onAddEventOrTask={() => setAddOpen(true)}
            onQuickWater={() => {
              const dk = dKey(selectedDate);
              const existing = hydrationLogs.find(h => h.date === dk);
              handleUpdateHydration(dk, (existing?.cups ?? 0) + 1, existing?.goalCups ?? 8);
              showToast("+1 cup of water logged");
            }}
            onOpenHealth={() => setScreen("nutrition")}
            onClose={() => setMobileQuickLogOpen(false)}
          />
        )}

        {addOpen && <AddMenu onSelect={openModal} onClose={() => setAddOpen(false)} />}
        {showWorkoutOverlay && activeWorkout && (
          <ActiveWorkoutOverlay
            activeWorkout={activeWorkout}
            setActiveWorkout={setActiveWorkout}
            calWorkouts={calWorkouts}
            sleepLogs={sleepLogs}
            customExercises={customExercises}
            customStretches={customStretches}
            onCreateCustomExercise={entry => setCustomExercises(prev => [entry, ...prev])}
            onCreateCustomStretch={entry => setCustomStretches(prev => [entry, ...prev])}
            onSaveTemplate={handleSaveWorkoutTemplate}
            bodyWeightLbs={bodyWeightLbs ?? undefined}
            restNotificationsEnabled={appPreferences.restTimerNotifications ?? true}
            onToggleRestNotifications={next =>
              handleUpdateAppPreferences({ ...appPreferences, restTimerNotifications: next })
            }
            focusMode={isWorkoutFocusMode}
            onToggleFocusMode={() => setIsWorkoutFocusMode(f => !f)}
            onMinimize={() => setShowWorkoutOverlay(false)}
            onComplete={completeWorkout}
            onCancel={cancelWorkout}
          />
        )}

        {/* Persistent Active Workout Mini-Bar (when minimized) */}
        {activeWorkout && !showWorkoutOverlay && (
          <button
            type="button"
            onClick={() => setShowWorkoutOverlay(true)}
            className="fixed z-40 left-3 right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:left-auto md:right-6 md:bottom-6 md:w-80 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#16181D] text-[#F2F3F5] border border-[#2A2E37] shadow-xl active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent-primary)] flex-shrink-0" />
              <div className="min-w-0 text-left">
                <p className="text-xs font-semibold truncate">{activeWorkout.name}</p>
                <p className="text-[11px] text-[#949AA6] tabular-nums">
                  Active · Tap to resume
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-[var(--accent-primary)] text-white text-xs font-semibold flex-shrink-0">
              Resume
            </span>
          </button>
        )}

        {taskScopePending && (
          <RecurrenceScopeModal
            action="complete"
            itemLabel="task"
            occurrenceDate={taskScopePending.occurrenceDate}
            isCompleting={taskScopePending.isCompleting}
            onSelect={applyTaskScopeChoice}
            onCancel={() => setTaskScopePending(null)}
          />
        )}

        {detailItem && (
          <DetailModal
            kind={detailItem.kind} id={detailItem.id}
            groups={groups} selectedDate={selectedDate}
            goalLogs={goalLogs} toggleGoalLog={toggleGoalLog}
            calEvents={detailEvents} calTasks={calTasks} calGoals={calGoals} calMeals={calMeals} calWorkouts={calWorkouts}
            bodyWeightLbs={bodyWeightLbs ?? undefined}
            onClose={closeDetail}
            onUpdateEvent={updateEvent} onUpdateTask={updateTask} onUpdateGoal={updateGoal} onUpdateMeal={updateMeal}
            onDeleteEvent={deleteEvent} onDeleteTask={deleteTask} onDeleteGoal={deleteGoal} onDeleteMeal={deleteMeal} onDeleteWorkout={deleteWorkout}
            onTaskToggle={handleToggleTask}
            onEditWorkout={w => setEditingWorkout(w)}
            onSaveWorkoutTemplate={handleSaveWorkoutTemplate}
          />
        )}

        {modal === "event"        && <EventFormModal    groups={groups} selectedDate={selectedDate} onAdd={handleAddEvent}                         onClose={() => setModal(null)} defaultEventAlert={notificationSettings?.eventDefaultAlert} />}
        {modal === "task"         && <TaskModal         groups={groups} selectedDate={selectedDate} onAdd={handleAddTask}                          onClose={() => setModal(null)} defaultTaskAlert={notificationSettings?.taskDefaultAlert} />}
        {modal === "meal" && (
          <AddFoodModal
            selectedDate={selectedDate}
            calMeals={calMeals}
            userFoods={userFoods}
            savedMeals={savedMeals}
            initialOnlineQuery={foodModalInitialQuery}
            onAddUserFood={upsertUserFood}
            onAddMeals={entries => setCalMeals(p => [...p, ...entries])}
            onClose={() => {
              setFoodModalInitialQuery(undefined);
              setModal(null);
            }}
          />
        )}
        {quickCaptureOpen && (
          <QuickCaptureModal
            categories={categories}
            onConfirm={handleQuickCaptureConfirm}
            onClose={() => setQuickCaptureOpen(false)}
          />
        )}
        {tutorialOpen && (
          <AppTutorialModal
            onComplete={markTutorialCompleted}
            onClose={() => setTutorialOpen(false)}
          />
        )}
        {focusTarget && (
          <FocusTimerBar
            target={focusTarget}
            onMarkComplete={handleFocusComplete}
            onClose={() => setFocusTarget(null)}
          />
        )}
        {toastMsg && (
          <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[130] px-4 py-2 rounded-full bg-[#303841] dark:bg-[#EFE8DD] text-[#EFE8DD] dark:text-[#1B222C] text-xs font-bold shadow-lg animate-modal-pop">
            {toastMsg}
          </div>
        )}
        {modal === "goal"         && <GoalModal         groups={groups} accounts={accounts}           onAdd={handleAddGoal}                          onClose={() => setModal(null)} />}
        {modal === "startWorkout" && (
          <StartWorkoutModal
            workoutTemplates={workoutTemplates}
            onStart={startWorkout}
            onOpenPast={() => setModal("pastWorkout")}
            onClose={() => setModal(null)}
          />
        )}
        {(modal === "pastWorkout" || editingWorkout) && (
          <PastWorkoutModal
            selectedDate={selectedDate}
            calWorkouts={calWorkouts}
            customExercises={customExercises}
            customStretches={customStretches}
            onCreateCustomExercise={entry => setCustomExercises(prev => [entry, ...prev])}
            onCreateCustomStretch={entry => setCustomStretches(prev => [entry, ...prev])}
            editingWorkout={editingWorkout}
            workoutTemplates={workoutTemplates}
            onSaveTemplate={handleSaveWorkoutTemplate}
            onUpdateTemplate={handleUpdateWorkoutTemplate}
            onDeleteTemplate={handleDeleteWorkoutTemplate}
            bodyWeightLbs={bodyWeightLbs ?? undefined}
            onSave={handleSavePastWorkout}
            onUpdate={handleUpdateWorkout}
            onDelete={id => {
              deleteWorkout(id);
              setEditingWorkout(null);
            }}
            onClose={() => {
              setModal(null);
              setEditingWorkout(null);
            }}
          />
        )}
        {modal === "groups"       && <GroupsModal       groups={groups} setGroups={setGroups}                                                      onClose={() => setModal(null)} />}
    </div>
  );
}
