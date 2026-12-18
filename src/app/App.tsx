import { useState, useRef, useEffect } from "react";
import {
  Home, BarChart3, Utensils, Target,
  Plus, X, Check, ChevronLeft, ChevronRight,
  Dumbbell, Trash2,
  Play, Calendar, Wallet,
  ChevronDown, Moon, Sparkles,
} from "lucide-react";
import { AccountMenu } from "../components/AccountMenu";
import ExecutiveCommandCenter from "../components/ExecutiveCommandCenter";
import FitnessView from "../components/FitnessView";
import InsightsView from "../components/InsightsView";
import { CompassStarLogo } from "../components/CompassStarLogo";
import {
  detectCrossDomainTrends,
  getActiveDismissedIds,
  dismissInsight,
  isWeeklyReviewDue,
  type InsightsDataset,
} from "../lib/insightsEngine";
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
  BudgetCategory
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
} from "../lib/plannerStorage";
import type { EventAlertOption, TaskAlertOption } from "../lib/plannerStorage";

export interface AppProps {
  userId: string;
  username: string;
  onSignOut: () => void | Promise<void>;
}

// ─── Types ────────────────────────────────────────────────────────────────────
export type Screen     = "home" | "fitness" | "calendar" | "goals" | "budget" | "insights";
export type TodayTab   = "all" | "events" | "tasks" | "goals" | "active";
export type ModalKind  = "event" | "task" | "meal" | "goal" | "startWorkout" | "groups";
export type DetailKind = "event" | "task" | "goal" | "meal" | "workout";
export type MealType  = "breakfast" | "lunch" | "dinner" | "snack";
export type GoalUnit  = "minutes" | "times";

export interface Subtask    { id: string; title: string; dueDate: string; done: boolean; }
export interface Group      { id: string; name: string; color: string; }
export interface CalEvent   { id: string; title: string; startDate: string; endDate: string; startTime: string; endTime: string; groupId: string; notes: string; repeatDays: number[]; alertOption?: EventAlertOption; alertTimestamp?: string; }
export interface CalTask    { id: string; title: string; dueDate: string; dueTime: string; groupId: string; notes: string; done: boolean; repeatDays: number[]; subtasks: Subtask[]; alertOption?: TaskAlertOption; }
export interface CalMeal    { id: string; name: string; description: string; mealType: MealType; date: string; time: string; calories: number; protein: number; carbs: number; fat: number; }
export type WSetType = "normal" | "warmup" | "dropset" | "failure";
export interface WSet       { wt: number; reps: number; done: boolean; type?: WSetType; }
export interface WExercise  { id: string; name: string; sets: WSet[]; }
export interface CalWorkout { id: string; name: string; date: string; startTime: string; endTime: string; exercises: WExercise[]; }
export interface CalGoal    { id: string; title: string; days: number[]; amount: number; unit: GoalUnit; groupId: string; }
export interface GoalLog    { id: string; goalId: string; date: string; }
export interface ActiveWO   { name: string; startedAt: string; exercises: WExercise[]; customDate?: string; customStartTime?: string; }
export interface TLItem     { id: string; title: string; startMin: number; endMin: number; type: string; color: string; subtitle?: string; done?: boolean; subtaskDone?: number; subtaskTotal?: number; }
export interface LayItem extends TLItem { col: number; totalCols: number; }

// ─── Constants ────────────────────────────────────────────────────────────────
export const DS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
export const DF = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
export const MF = ["January","February","March","April","May","June","July","August","September","October","November","December"];
export const TL_START = 0 * 60, TL_END = 24 * 60, TL_H = TL_END - TL_START;
export const PCOLORS = ["#76ABAE","#4D6D82","#7B6D8D","#E67E5A","#D99B43","#FF5722","#5B6570","#303841"];
export const DEFAULT_GROUPS: Group[] = [
  { id:"g1", name:"School",   color:"#4D6D82" },
  { id:"g2", name:"Work",     color:"#76ABAE" },
  { id:"g3", name:"Personal", color:"#7B6D8D" },
  { id:"g4", name:"Fitness",  color:"#FF5722" },
  { id:"g5", name:"Food",     color:"#E67E5A" },
  { id:"g6", name:"Wellness", color:"#D99B43" },
];

// ─── Entity Palette ─────────────────────────────────────────────────────────────
export const ENTITY_COLORS = {
  event:   "#4D6D82", // Deep Slate-Blue
  task:    "#76ABAE", // Coastal Teal
  goal:    "#7B6D8D", // Muted Slate-Plum
  workout: "#FF5722", // Burnt Orange
  meal:    "#E67E5A", // Warm Coral
  budget:  "#76ABAE", // Coastal Teal
} as const;
export type EntityType = keyof typeof ENTITY_COLORS;

// ─── Sidebar Navigation ───────────────────────────────────────────────────────
const SIDEBAR_ITEMS: { id: Screen; icon: React.ElementType; label: string }[] = [
  { id: "home",     icon: Home,      label: "Home" },
  { id: "calendar", icon: BarChart3, label: "Calendar" },
  { id: "fitness",  icon: Dumbbell,  label: "Fitness" },
  { id: "goals",    icon: Target,    label: "Goals" },
  { id: "budget",   icon: Wallet,    label: "Budget" },
  { id: "insights", icon: Sparkles,  label: "Insights" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const todayDate  = () => { const n = new Date(); n.setHours(0,0,0,0); return n; };
export const dKey    = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
export const addDays = (d: Date, n: number) => { const r = new Date(d); r.setDate(d.getDate() + n); return r; };
export const isToday = (d: Date) => dKey(d) === dKey(todayDate());
export const t2m     = (t: string) => { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const m2d     = (m: number) => { const h = Math.floor(m/60), mn = m%60, ap = h>=12?"PM":"AM", hr = h>12?h-12:h===0?12:h; return `${hr}${mn?":"+String(mn).padStart(2,"0"):""} ${ap}`; };
export const fmtT    = (s: number) => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
export const uid     = () => Math.random().toString(36).slice(2, 9);
export const nowHHMM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };

export const eventApplies = (e: CalEvent, d: Date) => {
  const k = dKey(d), dow = d.getDay();
  if (e.repeatDays.length > 0) return k >= e.startDate && (!e.endDate || k <= e.endDate) && e.repeatDays.includes(dow);
  return k >= e.startDate && k <= e.endDate;
};
export const taskApplies = (t: CalTask, d: Date) => {
  const k = dKey(d), dow = d.getDay();
  if (t.repeatDays.length > 0) return k >= t.dueDate && t.repeatDays.includes(dow);
  return t.dueDate === k;
};
export const goalApplies = (g: CalGoal, d: Date) => g.days.includes(d.getDay());

export const gColor = (groups: Group[], id: string) => groups.find(g => g.id === id)?.color ?? "#6366F1";
export const gName  = (groups: Group[], id: string) => groups.find(g => g.id === id)?.name ?? "None";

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

// ─── Layout Algorithm ─────────────────────────────────────────────────────────
function computeLayout(items: TLItem[]): LayItem[] {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin);
  const res: LayItem[] = sorted.map(x => ({ ...x, col: 0, totalCols: 1 }));
  const colEnds: number[] = [];
  for (const r of res) {
    let placed = false;
    for (let c = 0; c < colEnds.length; c++) {
      if (colEnds[c] <= r.startMin) { r.col = c; colEnds[c] = r.endMin; placed = true; break; }
    }
    if (!placed) { r.col = colEnds.length; colEnds.push(r.endMin); }
  }
  for (const r of res) {
    const mx = res.reduce((m, q) => (q !== r && q.startMin < r.endMin && q.endMin > r.startMin) ? Math.max(m, q.col + 1) : m, r.col + 1);
    r.totalCols = mx;
  }
  return res;
}

// ─── Shared Small Components ──────────────────────────────────────────────────
export const inputCls = "w-full rounded-xl px-4 py-3 text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/65 dark:placeholder:text-[#9AA5B1]/65 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] transition-all duration-200 focus:border-[#76ABAE]";
export const inputSty = { caretColor: "#FF5722" } as React.CSSProperties;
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
  const stats = subtaskStats(task.subtasks);
  if (stats?.allDone) return { ...task, done: true };
  return task;
}

function TaskSubtaskBadge({ subtasks, accentColor = "#6366F1" }: { subtasks: Subtask[] | undefined; accentColor?: string }) {
  const stats = subtaskStats(subtasks);
  if (!stats) return null;
  return (
    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
      style={{ backgroundColor: `${accentColor}20`, color: accentColor }}>
      {stats.done}/{stats.total}
    </span>
  );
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
          <input type="date" className={inputCls} style={{ ...inputSty, fontSize: 12 }} value={newDate}
            onChange={e => setNewDate(e.target.value)} />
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

// ─── Timeline Renderer ────────────────────────────────────────────────────────
function Timeline({ items, nowMin, onItemClick }: { items: TLItem[]; nowMin?: number; onItemClick?: (id: string, type: string) => void; }) {
  const laidOut = computeLayout(items);
  const HOURS = Array.from({ length: (TL_END - TL_START) / 60 }, (_, i) => i + TL_START / 60);

  return (
    <div className="relative" style={{ height: TL_H, minHeight: TL_H }}>
      {HOURS.map(h => (
        <div key={h} className="absolute left-0 right-0 flex items-start gap-2" style={{ top: (h - TL_START / 60) * 60 }}>
          <span className="w-11 text-right flex-shrink-0 leading-none" style={{ fontSize: 9, color: "#3A3A5A", fontWeight: 600, paddingTop: 1 }}>
            {h === 12 ? "12 PM" : h > 12 ? `${h-12} PM` : h === 0 ? "12 AM" : `${h} AM`}
          </span>
          <div className="flex-1 border-t" style={{ borderColor: "rgba(255,255,255,.04)", marginTop: 4 }} />
        </div>
      ))}
      {nowMin !== undefined && nowMin >= TL_START && nowMin < TL_END && (
        <div className="absolute left-0 right-0 flex items-center z-20" style={{ top: nowMin - TL_START }}>
          <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ marginLeft: 38, backgroundColor: "#6366F1" }} />
          <div className="flex-1 h-px" style={{ backgroundColor: "#6366F1" }} />
        </div>
      )}
      {laidOut.map(item => {
        const top = item.startMin - TL_START;
        const height = Math.max(item.endMin - item.startMin, 26);
        const isTask = item.type === "task";
        const isEvent = item.type === "event";
        const isWorkout = item.type === "workout";
        const isSolid = isEvent || isWorkout;
        return (
          <div key={item.id} onClick={onItemClick ? () => onItemClick(item.id, item.type) : undefined}
            className={isTask ? "entity-task-card" : isEvent ? "entity-event-block" : undefined}
            style={{
              position: "absolute", top, height,
              left: `calc(44px + ${item.col / item.totalCols} * (100% - 44px))`,
              width: `calc(${1 / item.totalCols} * (100% - 44px) - 3px)`,
              backgroundColor: isSolid ? `color-mix(in srgb, ${item.color} 14%, var(--card-bg))` : "var(--card-bg)",
              border: isTask ? `1px solid var(--card-border)` : isEvent ? `1px solid color-mix(in srgb, ${item.color} 30%, transparent)` : `1px solid color-mix(in srgb, ${item.color} 30%, transparent)`,
              borderLeft: isEvent ? `4px solid ${item.color}` : isTask ? `3px solid ${item.color}` : `3px solid ${item.color}`,
              borderRadius: 10,
              opacity: item.done ? 0.45 : 1,
              overflow: "hidden",
              cursor: onItemClick ? "pointer" : "default",
              boxShadow: isTask ? "0 2px 12px rgba(15,23,42,.08)" : "none",
            }}>
            <div className="flex items-center h-full px-2 py-1 gap-1.5">
              {isTask && (
                <div className="w-4 h-4 rounded-full border flex-shrink-0 flex items-center justify-center"
                  style={{ borderColor: item.color, backgroundColor: item.done ? item.color : "transparent" }}>
                  {item.done && <Check size={8} className="text-white" />}
                </div>
              )}
              <div className="flex flex-col justify-center flex-1 min-w-0">
                <p className="text-xs font-semibold leading-tight truncate text-slate-900 dark:text-slate-50"
                  style={{ color: item.done ? item.color : undefined, textDecoration: item.done ? "line-through" : "none" }}>
                  {item.title}
                </p>
                {height > 32 && item.subtitle && (
                  <p style={{ fontSize: 9, color: item.color, opacity: 0.72, lineHeight: 1.3 }}>{item.subtitle}</p>
                )}
                {/* Events always show explicit time ranges */}
                {isEvent && (
                  <p className="text-slate-500 dark:text-slate-400" style={{ fontSize: 9, fontWeight: 600 }}>
                    {m2d(item.startMin)} – {m2d(item.endMin)}
                  </p>
                )}
                {!isEvent && height > 44 && (
                  <p className="text-slate-500 dark:text-slate-400" style={{ fontSize: 9 }}>{m2d(item.startMin)} – {m2d(item.endMin)}</p>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Month View ───────────────────────────────────────────────────────────────
type UpcomingRow = {
  key: string;
  kind: "event" | "task";
  date: Date;
  title: string;
  timeLabel?: string;
  color: string;
  id: string;
};

function MonthView({
  selectedDate, setSelectedDate, calEvents, calTasks, groups,
  onDrillDown, onOpenDetail,
}: {
  selectedDate: Date; setSelectedDate: (d: Date) => void;
  calEvents: CalEvent[]; calTasks: CalTask[];
  groups: Group[];
  onDrillDown?: (d: Date) => void;
  onOpenDetail?: (kind: DetailKind, id: string) => void;
}) {
  const [viewDate, setViewDate] = useState(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const year = viewDate.getFullYear(), month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);

  function wlFor(day: number) {
    const d = new Date(year, month, day);
    const events = calEvents.filter(e => eventApplies(e, d));
    const tasks = calTasks.filter(t => taskApplies(t, d));

    const totalTasks = tasks.length;
    const totalEvents = events.length;

    // Calculate total scheduled hours from events and tasks
    let totalMinutes = 0;

    // Events have explicit start/end times
    events.forEach(e => {
      const startMin = t2m(e.startTime);
      const endMin = t2m(e.endTime);
      if (endMin > startMin) {
        totalMinutes += endMin - startMin;
      } else if (endMin === startMin) {
        // Default 1 hour for events with same start/end time
        totalMinutes += 60;
      }
    });

    // Tasks have dueTime but no duration - assume 30 minutes each
    tasks.forEach(t => {
      if (t.dueTime) {
        totalMinutes += 30; // Default task duration
      }
    });

    const totalHours = totalMinutes / 60;

    let level: "light" | "moderate" | "busy" | null = null;
    if (totalHours === 0) level = null;
    else if (totalHours <= 2) level = "light";
    else if (totalHours <= 6) level = "moderate";
    else level = "busy";

    const color = level === "light" ? "#76ABAE" : level === "moderate" ? "#D99B43" : level === "busy" ? "#FF5722" : null;
    return { level, color, totalTasks, totalEvents, totalHours };
  }

  // ── Upcoming Events & Tasks feed (next occurrence of each event/task) ──
  const from = todayDate();
  const upcoming: UpcomingRow[] = [];
  calEvents.forEach(e => {
    const d = nextOccurrenceDate(e.startDate, e.endDate, e.repeatDays, from);
    if (!d) return;
    upcoming.push({
      key: `e-${e.id}`, kind: "event", date: d, id: e.id,
      title: e.title,
      timeLabel: e.startTime ? m2d(t2m(e.startTime)) : undefined,
      color: gColor(groups, e.groupId),
    });
  });
  calTasks.forEach(t => {
    const d = nextOccurrenceDate(t.dueDate, undefined, t.repeatDays, from);
    if (!d) return;
    upcoming.push({
      key: `t-${t.id}`, kind: "task", date: d, id: t.id,
      title: t.title,
      timeLabel: t.dueTime ? m2d(t2m(t.dueTime)) : undefined,
      color: gColor(groups, t.groupId),
    });
  });
  upcoming.sort((a, b) => a.date.getTime() - b.date.getTime() || (a.timeLabel ?? "").localeCompare(b.timeLabel ?? ""));
  const visibleUpcoming = upcoming.slice(0, 30);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)]">
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {[{ Icon: ChevronLeft, delta: -1 }, { Icon: ChevronRight, delta: 1 }].map(({ Icon, delta }) => (
              <button key={delta} onClick={() => setViewDate(new Date(year, month + delta, 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.97] transition-all duration-150">
                <Icon size={14} />
              </button>
            ))}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Calendar</p>
            <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">{MF[month]} {year}</h1>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {[["Light","#76ABAE"],["Moderate","#D99B43"],["Busy","#FF5722"]].map(([l,c]) => (
            <div key={l} className="flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
              <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1]">{l}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6" style={{ scrollbarWidth: "none" }}>
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--divider)]">
          {/* Monthly grid — integrated hairline cells */}
          <div className="lg:col-span-8 py-5 lg:pr-7">
            <div className="grid grid-cols-7 pb-2 border-b border-[var(--divider)]">
              {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map((d, i) => (
                <div key={i} className="text-center text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 border-l border-[var(--divider)]">
              {cells.map((day, i) => {
                if (!day) return <div key={i} className="min-h-[64px] md:min-h-[76px] border-r border-b border-[var(--divider)]" />;
                const d = new Date(year, month, day);
                const isSel = dKey(d) === dKey(selectedDate);
                const isTod = isToday(d);
                const info = wlFor(day);
                const color = info?.color ?? null;
                const isPast = dKey(d) < dKey(todayDate());
                return (
                  <button key={i} onClick={() => { setSelectedDate(d); if (onDrillDown) onDrillDown(d); }}
                    className={[
                      "relative min-h-[64px] md:min-h-[76px] p-1.5 flex flex-col items-center justify-center border-r border-b border-[var(--divider)] transition-all duration-150 active:scale-[0.97] hover:bg-[#F7F3EC] dark:hover:bg-[#26303D]",
                      isTod ? "bg-[#76ABAE]/10" : "",
                      isSel ? "ring-1 ring-inset ring-[#FF5722]" : "",
                    ].join(" ")}>
                    {/* Day number — top-right corner */}
                    <span className={[
                      "absolute top-1.5 right-2 leading-none text-xs tabular-nums",
                      isTod ? "font-bold text-[#76ABAE]" : isSel ? "font-bold text-[#FF5722]" : isPast ? "text-[#5B6570]/50 dark:text-[#9AA5B1]/50" : "font-medium text-[#303841] dark:text-[#EFE8DD]",
                    ].join(" ")}>
                      {day}
                    </span>
                    {/* Centered event count badge + workload indicator */}
                    <div className="flex flex-col items-center justify-center gap-1 mt-2">
                      {info?.totalEvents > 0 ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full leading-tight bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                          {info.totalEvents} Event{info.totalEvents !== 1 ? "s" : ""}
                        </span>
                      ) : color ? (
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Upcoming Events & Tasks timeline panel ── */}
          <div className="lg:col-span-4 py-5 lg:pl-7">
            <p className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Upcoming Events & Tasks
            </p>
            {visibleUpcoming.length === 0 ? (
              <div className="py-6 text-sm text-[#5B6570] dark:text-[#9AA5B1]">
                Nothing upcoming
              </div>
            ) : (
              <div className="relative pl-5 space-y-4">
                <div className="absolute left-[5px] top-2 bottom-2 w-px bg-[var(--divider)]" />
                {visibleUpcoming.map(row => {
                  const accent = row.kind === "event" ? "#4D6D82" : "#76ABAE";
                  return (
                    <button key={row.key}
                      onClick={() => onOpenDetail && onOpenDetail(row.kind, row.id)}
                      className="relative w-full flex items-start justify-between gap-3 text-left group cursor-pointer">
                      <span
                        className="absolute -left-5 top-1.5 w-2.5 h-2.5 rounded-full ring-4 ring-[#EFE8DD] dark:ring-[#1B222C]"
                        style={{ backgroundColor: accent }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">{row.title}</p>
                        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                          {upcomingLabel(row.date)} · {MF[row.date.getMonth()].slice(0, 3)} {row.date.getDate()}{row.timeLabel ? ` · ${row.timeLabel}` : ""}
                        </p>
                      </div>
                      <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] flex-shrink-0"
                        style={{ color: accent }}>
                        {row.kind === "event" ? "Event" : "Task"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Day Drill-Down (Daily View) ──────────────────────────────────────────────
function DayDrillDown({ day, onClose, calEvents, calTasks, calWorkouts, groups, onOpenDetail }: {
  day: Date;
  onClose: () => void;
  calEvents: CalEvent[];
  calTasks: CalTask[];
  calWorkouts: CalWorkout[];
  groups: Group[];
  onOpenDetail: (kind: DetailKind, id: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = new Date();
  const NowMin = now.getHours() * 60 + now.getMinutes();

  const eventsOnDay = calEvents.filter(e => eventApplies(e, day));
  const workoutsOnDay = calWorkouts.filter(w => w.date === dKey(day));
  const dayTasks = calTasks.filter(t => taskApplies(t, day));
  const timedTasks = dayTasks.filter(t => t.dueTime);

  // Auto-scroll the timeline so 9:00 AM sits at the very top (9h × 60px/h = 540px).
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 9 * 60;
  }, [day]);

  const items: TLItem[] = [];
  eventsOnDay.forEach(e => {
    const sM = t2m(e.startTime), eM = t2m(e.endTime) || sM + 60;
    items.push({ id: e.id, title: e.title, startMin: sM, endMin: Math.max(eM, sM + 30), type: "event", color: gColor(groups, e.groupId), subtitle: e.notes ? e.notes.split("\n")[0] : gName(groups, e.groupId) || undefined });
  });
  timedTasks.forEach(t => {
    const sM = t2m(t.dueTime);
    const st = subtaskStats(t.subtasks);
    items.push({ id: t.id, title: t.title, startMin: sM, endMin: sM + 30, type: "task", color: gColor(groups, t.groupId), done: t.done, subtitle: st ? `${st.done}/${st.total} subtasks` : undefined });
  });
  workoutsOnDay.forEach(w => {
    const sM = t2m(w.startTime), eM = t2m(w.endTime) || sM + 60;
    items.push({ id: w.id, title: w.name, startMin: sM, endMin: Math.max(eM, sM + 30), type: "workout", color: "#F97316", subtitle: `${w.exercises.length} exercise${w.exercises.length !== 1 ? "s" : ""}` });
  });

  return (
    <ModalShell title={`${DF[day.getDay()]}, ${MF[day.getMonth()].slice(0,3)} ${day.getDate()}`} onClose={onClose}>
      {/* ── Full 24-hour timeline (auto-scrolls to 9:00 AM) ── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="mb-0" style={labelSty}>Schedule · 24h</p>
          <span style={{ fontSize: 10, color: "#6366F1", fontWeight: 600 }}>△ 9:00 AM</span>
        </div>
        <div
          ref={scrollRef}
          className="rounded-2xl border"
          style={{
            height: 440,
            overflowY: "auto",
            overflowX: "hidden",
            backgroundColor: "var(--card-bg)",
            borderColor: "var(--card-border)",
            scrollbarWidth: "none",
          }}
        >
          <div className="px-2.5 py-2.5">
            {items.length > 0 ? (
              <Timeline items={items} nowMin={isToday(day) ? NowMin : undefined}
                onItemClick={(id, type) => onOpenDetail(type === "event" ? "event" : type === "workout" ? "workout" : "task", id)} />
            ) : (
              <div className="p-6 text-center" style={{ color: "#3A3A5A", fontSize: 12 }}>
                No scheduled items for this day
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Day Tasks list ── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="mb-0" style={labelSty}>Day Tasks</p>
          <span className="text-[9px] font-bold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: "color-mix(in srgb, var(--color-task) 15%, transparent)", color: "var(--color-task)" }}>
            {dayTasks.length}
          </span>
        </div>
        {dayTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-4 text-center"
            style={{ borderColor: "var(--card-border)", color: "#3A3A5A", fontSize: 12 }}>
            No tasks for this day
          </div>
        ) : (
          <div className="space-y-2">
            {dayTasks.map(t => (
              <div key={t.id} className="entity-task-card rounded-xl p-3" style={{ cursor: "pointer" }}
                onClick={() => onOpenDetail("task", t.id)}>
                <div className="flex items-center gap-2.5">
                  <div className="w-4 h-4 rounded-full border flex-shrink-0 flex items-center justify-center"
                    style={{ borderColor: gColor(groups, t.groupId), backgroundColor: t.done ? gColor(groups, t.groupId) : "transparent" }}>
                    {t.done && <Check size={8} className="text-white" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-50 truncate"
                      style={{ textDecoration: t.done ? "line-through" : "none", color: t.done ? "#78716C" : undefined }}>
                      {t.title}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400" style={{ fontSize: 10, marginTop: 1 }}>
                      {t.dueTime ? `Due ${m2d(t2m(t.dueTime))}` : "Anytime"}
                      {t.groupId && ` · ${gName(groups, t.groupId)}`}
                    </p>
                  </div>
                  <TaskSubtaskBadge subtasks={t.subtasks} accentColor={gColor(groups, t.groupId)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

// ─── Goals View ───────────────────────────────────────────────────────────────
function GoalsView({ calGoals, groups, onModal, goalLogs, toggleGoalLog, onDetail }: {
  calGoals: CalGoal[]; groups: Group[]; onModal: (m: ModalKind) => void;
  goalLogs: GoalLog[]; toggleGoalLog: (goalId: string, date: Date) => void;
  onDetail: (kind: DetailKind, id: string) => void;
}) {
  const today = todayDate();
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 flex items-end justify-between border-b border-[var(--divider)]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Goals & Habits</p>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">Your Goals</h1>
        </div>
        <button onClick={() => onModal("goal")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white text-xs font-bold transition-all duration-150 active:scale-[0.97]">
          <Plus size={14} /> New Goal
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6" style={{ scrollbarWidth: "none" }}>
        {calGoals.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 gap-3 text-center">
            <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
              <Target size={24} className="text-[#7B6D8D]" />
            </div>
            <p className="text-[#5B6570] dark:text-[#9AA5B1] text-sm">No goals yet</p>
            <button onClick={() => onModal("goal")} className="px-5 py-2.5 rounded-full font-bold text-sm bg-[#FF5722] hover:bg-[#E64A19] text-white transition-all duration-200 active:scale-[0.98]">
              + Add Daily Goal
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--divider)]">
            {calGoals.map(g => {
              const c = gColor(groups, g.groupId);
              const todayLogged = goalLogs.some(l => l.goalId === g.id && l.date === dKey(today));
              return (
                <div key={g.id} onClick={() => onDetail("goal", g.id)} className="py-4 cursor-pointer group">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold text-sm group-hover:text-[#76ABAE] transition-colors">{g.title}</p>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] tabular-nums text-xs mt-0.5">{g.amount} {g.unit} · {g.days.map(d => DS[d]).join(", ")}</p>
                    </div>
                    <div className="flex items-center gap-2.5 flex-shrink-0">
                      {g.groupId && (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]" style={{ color: c }}>
                          {gName(groups, g.groupId)}
                        </span>
                      )}
                      {goalApplies(g, today) && (
                        <button onClick={e => { e.stopPropagation(); toggleGoalLog(g.id, today); }}
                          className="w-7 h-7 rounded-full border-2 flex items-center justify-center active:scale-[0.97] transition-all duration-150"
                          style={{ borderColor: "#76ABAE", backgroundColor: todayLogged ? "#76ABAE" : "transparent" }}>
                          {todayLogged ? <Check size={13} className="text-white animate-check-pop" /> : <span className="w-2 h-2 rounded-full bg-[#76ABAE]/40" />}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {last7.map(day => {
                      const applies = goalApplies(g, day);
                      const logged = applies && goalLogs.some(l => l.goalId === g.id && l.date === dKey(day));
                      const isT = dKey(day) === dKey(today);
                      return (
                        <div key={dKey(day)} className="flex-1 flex flex-col items-center gap-1">
                          <div className="w-full h-1.5 rounded-full" style={{
                            backgroundColor: logged ? "#76ABAE" : applies ? "rgba(123,109,141,0.28)" : "var(--divider)",
                            outline: isT && applies ? "1px solid #76ABAE" : "none",
                          }} />
                          <span className={isT ? "text-[#76ABAE] font-bold" : "text-[#5B6570] dark:text-[#9AA5B1]"} style={{ fontSize: 9 }}>{DS[day.getDay()]}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-6 pt-5 border-t border-[var(--divider)]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Groups</p>
            <button onClick={() => onModal("groups")} className="text-xs font-semibold text-[#76ABAE] hover:underline flex-shrink-0 active:scale-[0.98] transition-transform">Manage</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {groups.map(g => (
              <div key={g.id} className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
                <span className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">{g.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Active Workout Overlay ───────────────────────────────────────────────────
function WorkoutOverlay({ activeWorkout, setActiveWorkout, onComplete, onCancel }: {
  activeWorkout: ActiveWO; setActiveWorkout: (w: ActiveWO | null) => void;
  onComplete: () => void; onCancel: () => void;
}) {
  const [, tick] = useState(0);
  const [newExName, setNewExName] = useState("");
  const [showExInput, setShowExInput] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const exRef = useRef<HTMLInputElement>(null);

  useEffect(() => { const id = setInterval(() => tick(t => t + 1), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { if (showExInput) exRef.current?.focus(); }, [showExInput]);

  const elapsed = Math.floor((Date.now() - new Date(activeWorkout.startedAt).getTime()) / 1000);

  const addEx = () => {
    if (!newExName.trim()) return;
    setActiveWorkout({ ...activeWorkout, exercises: [...activeWorkout.exercises, { id: uid(), name: newExName.trim(), sets: [] }] });
    setNewExName(""); setShowExInput(false);
  };

  const addSet = (exId: string) =>
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.map(ex => {
        if (ex.id !== exId) return ex;
        const prev = ex.sets[ex.sets.length - 1];
        return { ...ex, sets: [...ex.sets, { wt: prev?.wt ?? 0, reps: prev?.reps ?? 0, done: false }] };
      }),
    });

  const updateSet = (exId: string, si: number, field: "wt" | "reps", val: number) =>
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.map(ex =>
        ex.id !== exId ? ex : { ...ex, sets: ex.sets.map((s, i) => i !== si ? s : { ...s, [field]: val }) }
      ),
    });

  const toggleSet = (exId: string, si: number) => {
    const isNowDone = !activeWorkout.exercises.find(e => e.id === exId)?.sets[si].done;
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.map(ex =>
        ex.id !== exId ? ex : { ...ex, sets: ex.sets.map((s, i) => i !== si ? s : { ...s, done: !s.done }) }
      ),
    });
    // Potential rest timer trigger here
    if (isNowDone) {
      console.log("Set completed - rest timer would trigger here");
    }
  };

  const deleteSet = (exId: string, si: number) =>
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.map(ex =>
        ex.id !== exId ? ex : { ...ex, sets: ex.sets.filter((_, i) => i !== si) }
      ),
    });

  const updateSetType = (exId: string, si: number) => {
    const types: WSetType[] = ["normal", "warmup", "dropset", "failure"];
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.map(ex =>
        ex.id !== exId ? ex : {
          ...ex,
          sets: ex.sets.map((s, i) => {
            if (i !== si) return s;
            const curIdx = types.indexOf(s.type || "normal");
            const nextType = types[(curIdx + 1) % types.length];
            return { ...s, type: nextType };
          })
        }
      ),
    });
  };

  const moveExercise = (idx: number, dir: number) => {
    const newExs = [...activeWorkout.exercises];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= newExs.length) return;
    [newExs[idx], newExs[targetIdx]] = [newExs[targetIdx], newExs[idx]];
    setActiveWorkout({ ...activeWorkout, exercises: newExs });
  };

  const removeExercise = (exId: string) => {
    setActiveWorkout({
      ...activeWorkout,
      exercises: activeWorkout.exercises.filter(ex => ex.id !== exId)
    });
  };

  const doneSets  = activeWorkout.exercises.reduce((a, e) => a + e.sets.filter(s => s.done).length, 0);
  const totalSets = activeWorkout.exercises.reduce((a, e) => a + e.sets.length, 0);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#151B23] text-[#EFE8DD]">
      <div className="px-5 pt-10 pb-4 flex-shrink-0 border-b border-[var(--divider)]">
        <div className="flex items-start justify-between mb-3 gap-3">
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#FF5722]">Active Workout</p>
            <input
              value={activeWorkout.name}
              onChange={e => setActiveWorkout({ ...activeWorkout, name: e.target.value })}
              className="bg-transparent text-[#EFE8DD] font-bold tracking-tight leading-tight outline-none w-full"
              style={{ fontSize: 20 }}
            />
            <div className="flex gap-2 mt-2">
              <input
                type="date"
                value={activeWorkout.customDate || dKey(new Date(activeWorkout.startedAt))}
                onChange={e => setActiveWorkout({ ...activeWorkout, customDate: e.target.value })}
                className="bg-[#26303D] text-xs text-[#9AA5B1] rounded-full px-3 py-1 outline-none border border-[var(--divider)] focus:border-[#76ABAE]"
              />
              <input
                type="time"
                value={activeWorkout.customStartTime || nowHHMM()}
                onChange={e => setActiveWorkout({ ...activeWorkout, customStartTime: e.target.value })}
                className="bg-[#26303D] text-xs text-[#9AA5B1] rounded-full px-3 py-1 outline-none border border-[var(--divider)] focus:border-[#76ABAE]"
              />
            </div>
          </div>
          <div className="rounded-2xl px-3.5 py-2.5 text-center bg-[#26303D] border border-[var(--divider)]">
            <p className="font-mono font-bold leading-none tabular-nums text-[#FF5722]" style={{ fontSize: 20 }}>{fmtT(Math.max(0, elapsed))}</p>
            <p className="text-[10px] font-semibold text-[#9AA5B1] mt-1">elapsed</p>
          </div>
        </div>
        {totalSets > 0 && (
          <div className="grid grid-cols-3 gap-4 pt-3 border-t border-[var(--divider)]">
            {[
              { l: "Sets", v: `${doneSets}/${totalSets}`, c: "#76ABAE" },
              { l: "Exercises", v: `${activeWorkout.exercises.length}`, c: "#7B6D8D" },
              { l: "Volume", v: `${activeWorkout.exercises.reduce((a, e) => a + e.sets.filter(s=>s.done).reduce((b,s)=>b+s.wt*s.reps,0),0)} lb`, c: "#E67E5A" },
            ].map(s => (
              <div key={s.l}>
                <p className="tabular-nums font-bold text-sm" style={{ color: s.c }}>{s.v}</p>
                <p className="text-xs text-[#9AA5B1]">{s.l}</p>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="flex-1 overflow-y-auto px-5 pb-36 divide-y divide-[var(--divider)]" style={{ scrollbarWidth: "none" }}>
        {activeWorkout.exercises.length === 0 && !showExInput && (
          <div className="flex flex-col items-center justify-center h-48 gap-3">
            <p className="text-sm text-[#9AA5B1]">Add your first exercise</p>
          </div>
        )}
        {activeWorkout.exercises.map((ex, exIdx) => (
          <div key={ex.id} className="py-5">
            <div className="flex items-center justify-between mb-3">
              <input
                value={ex.name}
                onChange={e => {
                  setActiveWorkout({
                    ...activeWorkout,
                    exercises: activeWorkout.exercises.map(exercise => exercise.id === ex.id ? { ...exercise, name: e.target.value } : exercise)
                  });
                }}
                className="bg-transparent text-[#EFE8DD] font-bold text-base outline-none flex-1"
              />
              <div className="flex items-center gap-2">
                <button onClick={() => moveExercise(exIdx, -1)} className="p-1 text-[#9AA5B1] hover:text-[#EFE8DD] disabled:opacity-20" disabled={exIdx === 0}>
                  <ChevronLeft size={16} className="rotate-90" />
                </button>
                <button onClick={() => moveExercise(exIdx, 1)} className="p-1 text-[#9AA5B1] hover:text-[#EFE8DD] disabled:opacity-20" disabled={exIdx === activeWorkout.exercises.length - 1}>
                  <ChevronRight size={16} className="rotate-90" />
                </button>
                <button onClick={() => removeExercise(ex.id)} className="p-1 text-[#FF5722]/70 hover:text-[#FF5722]">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
            {ex.sets.length > 0 && (
              <div className="grid grid-cols-[3.5rem_1fr_1fr_3.5rem] gap-2 mb-2 px-1">
                {["Type","lbs","Reps","✓"].map(h => (
                  <p key={h} className="text-[10px] text-[#9AA5B1] font-semibold uppercase tracking-wider text-center">{h}</p>
                ))}
              </div>
            )}
            <div className="space-y-2">
              {ex.sets.map((s, si) => {
                const typeLabels: Record<WSetType, string> = { normal: "N", warmup: "W", dropset: "D", failure: "F" };
                const typeColors: Record<WSetType, string> = { normal: "#9AA5B1", warmup: "#D99B43", dropset: "#76ABAE", failure: "#FF5722" };
                return (
                  <div key={si} className={`grid grid-cols-[3.5rem_1fr_1fr_3.5rem] gap-2 items-center py-2 px-2 rounded-xl group relative ${
                    s.done ? "bg-[#76ABAE]/15" : "bg-[#26303D]/60"
                  }`}>
                    <button
                      onClick={() => updateSetType(ex.id, si)}
                      className="w-8 h-6 rounded-full flex items-center justify-center mx-auto text-[10px] font-bold tabular-nums active:scale-[0.98] transition-transform"
                      style={{ backgroundColor: `${typeColors[s.type || "normal"]}20`, color: typeColors[s.type || "normal"], border: `1px solid ${typeColors[s.type || "normal"]}40` }}
                    >
                      {typeLabels[s.type || "normal"]}{si + 1}
                    </button>
                    <input type="number" value={s.wt || ""} onChange={e => updateSet(ex.id, si, "wt", Number(e.target.value))}
                      className="text-[#EFE8DD] font-bold text-sm text-center rounded-xl py-1.5 outline-none bg-[#1B222C] border border-[var(--divider)] tabular-nums w-full" placeholder="0" />
                    <input type="number" value={s.reps || ""} onChange={e => updateSet(ex.id, si, "reps", Number(e.target.value))}
                      className="text-[#EFE8DD] font-bold text-sm text-center rounded-xl py-1.5 outline-none bg-[#1B222C] border border-[var(--divider)] tabular-nums w-full" placeholder="0" />
                    <div className="flex items-center gap-1 justify-center">
                      <button onClick={() => toggleSet(ex.id, si)}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-all duration-150 active:scale-[0.97] ${
                          s.done ? "bg-[#76ABAE] text-white" : "bg-white/10"
                        }`}>
                        {s.done ? <Check size={12} className="animate-check-pop" /> : <span className="w-2 h-2 rounded-full border border-[#9AA5B1] block" />}
                      </button>
                      <button onClick={() => deleteSet(ex.id, si)} className="absolute -right-2 p-1 text-[#FF5722]/0 group-hover:text-[#FF5722]/75 transition-colors">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button onClick={() => addSet(ex.id)}
                className="w-full py-2 rounded-full border border-dashed border-[var(--divider)] text-xs font-semibold text-[#9AA5B1] hover:border-[#76ABAE] active:scale-[0.98] transition-all">
                + Add Set
              </button>
            </div>
          </div>
        ))}
        <div className="py-5">
          {showExInput ? (
            <div className="space-y-2">
              <input ref={exRef} value={newExName} onChange={e => setNewExName(e.target.value)}
                className="w-full rounded-xl px-4 py-3 text-[#EFE8DD] placeholder:text-[#9AA5B1] text-sm outline-none border border-[var(--divider)] bg-[#26303D] focus:border-[#76ABAE]" placeholder="Exercise name (e.g. Bench Press)"
                onKeyDown={e => { if (e.key === "Enter") addEx(); if (e.key === "Escape") setShowExInput(false); }} />
              <div className="flex gap-2">
                <button onClick={addEx} className="flex-1 py-2.5 rounded-full font-bold text-sm bg-[#76ABAE] text-[#151B23] active:scale-[0.98] transition-transform">Add</button>
                <button onClick={() => { setShowExInput(false); setNewExName(""); }}
                  className="flex-1 py-2.5 rounded-full font-semibold text-sm bg-[#26303D] text-[#9AA5B1] active:scale-[0.98] transition-transform">Cancel</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setShowExInput(true)}
              className="w-full py-3 rounded-full border border-dashed border-[var(--divider)] font-semibold text-sm text-[#9AA5B1] bg-[#26303D]/50 hover:border-[#76ABAE] active:scale-[0.98] transition-all">
              + Add Exercise
            </button>
          )}
        </div>
      </div>
      <div className="absolute bottom-0 left-0 right-0 px-5 pb-8 pt-4 space-y-2"
        style={{ background: "linear-gradient(to top, #151B23 65%, transparent)" }}>
        <button onClick={onComplete}
          className="w-full py-3.5 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-base transition-all duration-200 active:scale-[0.98]">
          Finish Workout
        </button>
        {confirmCancel ? (
          <div className="flex gap-2">
            <button onClick={onCancel} className="flex-1 py-3 rounded-full font-bold text-sm bg-[#FF5722]/20 text-[#FF5722] active:scale-[0.98] transition-transform">Cancel Workout</button>
            <button onClick={() => setConfirmCancel(false)} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#26303D] text-[#9AA5B1] active:scale-[0.98] transition-transform">Keep Going</button>
          </div>
        ) : (
          <button onClick={() => setConfirmCancel(true)} className="w-full py-2 text-sm font-semibold text-[#9AA5B1] hover:text-[#EFE8DD] transition-colors">
            Cancel workout
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Event Modal ──────────────────────────────────────────────────────────────
function EventModal({ groups, selectedDate, onAdd, onClose, defaultEventAlert }: { groups: Group[]; selectedDate: Date; onAdd: (e: CalEvent) => void; onClose: () => void; defaultEventAlert?: EventAlertOption; }) {
  const [title, setTitle] = useState("");
  const [startDate, setStartDate] = useState(dKey(selectedDate));
  const [endDate, setEndDate] = useState(dKey(selectedDate));
  const [startTime, setStartTime] = useState(nowHHMM());
  const [endTime, setEndTime] = useState(() => {
    const d = new Date(); d.setHours(d.getHours() + 1);
    return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  });
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [groupId, setGroupId] = useState("");
  const [notes, setNotes] = useState("");
  const [alertOption, setAlertOption] = useState<EventAlertOption>(defaultEventAlert || "15min");

  const submit = () => {
    if (!title.trim()) return;
    onAdd({ id: uid(), title: title.trim(), startDate, endDate, startTime, endTime, groupId, notes, repeatDays, alertOption, alertTimestamp: computeEventAlertTimestamp(alertOption, startDate, startTime) });
    onClose();
  };

  return (
    <ModalShell title="New Event" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="Event name" value={title} onChange={e => setTitle(e.target.value)} autoFocus />
      <div><p className="mb-1.5" style={labelSty}>Start Date</p>
        <input type="date" className={inputCls} style={inputSty} value={startDate} onChange={e => setStartDate(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        {[{ l:"Start Time", v:startTime, s:setStartTime }, { l:"End Time", v:endTime, s:setEndTime }].map(f => (
          <div key={f.l}><p className="mb-1.5" style={labelSty}>{f.l}</p>
            <input type="time" className={inputCls} style={inputSty} value={f.v} onChange={e => f.s(e.target.value)} /></div>
        ))}
      </div>
      <div><p className="mb-1.5" style={labelSty}>Remind Me</p>
        <select value={alertOption} onChange={e => setAlertOption(e.target.value as EventAlertOption)} className={inputCls} style={inputSty}>
          <option value="none">None</option>
          <option value="at_time">At time of event</option>
          <option value="5min">5 mins before</option>
          <option value="15min">15 mins before</option>
          <option value="30min">30 mins before</option>
          <option value="1hour">1 hour before</option>
          <option value="1day">1 day before</option>
        </select>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Repeat on</p>
        <DaySelector selected={repeatDays} onChange={days => {
          if (days.length > 0 && repeatDays.length === 0) setEndDate("");
          if (days.length === 0 && repeatDays.length > 0) setEndDate(startDate);
          setRepeatDays(days);
        }} />
      </div>
      {repeatDays.length > 0 ? (
        <div><p className="mb-1.5" style={labelSty}>Repeat Until (optional)</p>
          <input type="date" className={inputCls} style={inputSty} value={endDate} onChange={e => setEndDate(e.target.value)}
            placeholder="No end date" /></div>
      ) : (
        <div><p className="mb-1.5" style={labelSty}>End Date</p>
          <input type="date" className={inputCls} style={inputSty} value={endDate} onChange={e => setEndDate(e.target.value)} /></div>
      )}
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={3} placeholder="Additional notes..." value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <button onClick={submit} className="w-full py-3.5 rounded-full font-bold text-sm transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: title.trim() ? "#FF5722" : "rgba(255,87,34,.25)", color: title.trim() ? "#fff" : "#FF5722" }}>
        {title.trim() ? "Add Event" : "Enter a name to continue"}
      </button>
    </ModalShell>
  );
}

// ─── Task Modal ───────────────────────────────────────────────────────────────
function TaskModal({ groups, selectedDate, onAdd, onClose, defaultTaskAlert }: { groups: Group[]; selectedDate: Date; onAdd: (t: CalTask) => void; onClose: () => void; defaultTaskAlert?: TaskAlertOption; }) {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState(dKey(selectedDate));
  const [dueTime, setDueTime] = useState("");
  const [repeatDays, setRepeatDays] = useState<number[]>([]);
  const [groupId, setGroupId] = useState("");
  const [notes, setNotes] = useState("");
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [alertOption, setAlertOption] = useState<TaskAlertOption>(defaultTaskAlert || "15min");

  const submit = () => {
    if (!title.trim()) return;
    const task: CalTask = {
      id: uid(), title: title.trim(), dueDate, dueTime, groupId, notes, repeatDays,
      done: false, subtasks, alertOption,
    };
    onAdd(applySubtaskCompletion(task));
    onClose();
  };

  return (
    <ModalShell title="New Task" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="Main task name" value={title} onChange={e => setTitle(e.target.value)} autoFocus />
      <div><p className="mb-1.5" style={labelSty}>Due Date</p>
        <input type="date" className={inputCls} style={inputSty} value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>
      <div><p className="mb-1.5" style={labelSty}>Due Time (optional)</p>
        <input type="time" className={inputCls} style={inputSty} value={dueTime} onChange={e => setDueTime(e.target.value)} /></div>
      <div><p className="mb-1.5" style={labelSty}>Remind Me</p>
        <select value={alertOption} onChange={e => setAlertOption(e.target.value as TaskAlertOption)} className={inputCls} style={inputSty}>
          <option value="none">None</option>
          <option value="at_due">At due time</option>
          <option value="15min">15 mins before</option>
          <option value="1hour">1 hour before</option>
          <option value="9am_due_date">9:00 AM on due date</option>
        </select>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Repeat on</p><DaySelector selected={repeatDays} onChange={setRepeatDays} /></div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} placeholder="Additional notes..." value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} parentDueDate={dueDate} accentColor={groupId ? gColor(groups, groupId) : "#76ABAE"} />
      <button onClick={submit} className="w-full py-3.5 rounded-full font-bold text-sm transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: title.trim() ? "#FF5722" : "rgba(255,87,34,.25)", color: title.trim() ? "#fff" : "#FF5722" }}>
        {title.trim() ? "Add Task" : "Enter a name to continue"}
      </button>
    </ModalShell>
  );
}

// ─── Meal Modal ───────────────────────────────────────────────────────────────
function MealModal({ selectedDate, onAdd, onClose }: { selectedDate: Date; onAdd: (m: CalMeal) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mealType, setMealType] = useState<MealType>("breakfast");
  const [date, setDate] = useState(dKey(selectedDate));
  const [time, setTime] = useState(nowHHMM());
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");

  const submit = () => {
    if (!name.trim()) return;
    onAdd({ id: uid(), name: name.trim(), description, mealType, date, time, calories: Number(calories)||0, protein: Number(protein)||0, carbs: Number(carbs)||0, fat: Number(fat)||0 });
    onClose();
  };

  const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
  return (
    <ModalShell title="Log Meal" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="Meal name" value={name} onChange={e => setName(e.target.value)} autoFocus />
      <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} placeholder="Description (optional)" value={description} onChange={e => setDescription(e.target.value)} />
      <div><p className="mb-1.5" style={labelSty}>Meal Type</p>
        <div className="grid grid-cols-4 gap-2">
          {MEAL_TYPES.map(t => (
            <button key={t} onClick={() => setMealType(t)} className="py-2 rounded-full text-xs font-semibold capitalize border"
              style={{ backgroundColor: mealType === t ? "rgba(230,126,90,.20)" : "transparent", color: mealType === t ? "#E67E5A" : "var(--text-secondary)", borderColor: mealType === t ? "#E67E5A" : "var(--divider)" }}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Date</p><input type="date" className={inputCls} style={inputSty} value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><p className="mb-1.5" style={labelSty}>Time</p><input type="time" className={inputCls} style={inputSty} value={time} onChange={e => setTime(e.target.value)} /></div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Calories</p>
        <input type="number" className={inputCls} style={inputSty} placeholder="0" value={calories} onChange={e => setCalories(e.target.value)} /></div>
      <div className="grid grid-cols-3 gap-2">
        {[{ l:"Protein (g)", v:protein, s:setProtein, c:"#E67E5A" }, { l:"Carbs (g)", v:carbs, s:setCarbs, c:"#D99B43" }, { l:"Fat (g)", v:fat, s:setFat, c:"#76ABAE" }].map(f => (
          <div key={f.l}><p className="mb-1.5" style={{ ...labelSty, color: f.c }}>{f.l}</p>
            <input type="number" className={inputCls} style={{ ...inputSty, outline: `1px solid ${f.c}30` } as React.CSSProperties} placeholder="0" value={f.v} onChange={e => f.s(e.target.value)} /></div>
        ))}
      </div>
      <button onClick={submit} className="w-full py-3.5 rounded-full text-white font-bold text-sm bg-[#FF5722] hover:bg-[#E64A19] transition-all duration-200 active:scale-[0.98]">Log Meal</button>
    </ModalShell>
  );
}

// ─── Goal Modal ───────────────────────────────────────────────────────────────
function GoalModal({ groups, onAdd, onClose }: { groups: Group[]; onAdd: (g: CalGoal) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [days, setDays] = useState<number[]>([]);
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<GoalUnit>("times");
  const [groupId, setGroupId] = useState("");

  const submit = () => {
    if (!title.trim() || !days.length) return;
    onAdd({ id: uid(), title: title.trim(), days, amount: Number(amount) || 1, unit, groupId });
    onClose();
  };

  return (
    <ModalShell title="New Goal" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="What's your goal?" value={title} onChange={e => setTitle(e.target.value)} autoFocus />
      <div><p className="mb-1.5" style={labelSty}>Days</p><DaySelector selected={days} onChange={setDays} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Amount</p>
          <input type="number" className={inputCls} style={inputSty} placeholder="1" value={amount} onChange={e => setAmount(e.target.value)} min="1" /></div>
        <div><p className="mb-1.5" style={labelSty}>Unit</p>
          <div className="flex gap-2">
            {(["times","minutes"] as GoalUnit[]).map(u => (
              <button key={u} onClick={() => setUnit(u)} className="flex-1 py-3 rounded-full text-xs font-semibold capitalize border"
                style={{ backgroundColor: unit === u ? "rgba(118,171,174,.20)" : "transparent", borderColor: unit === u ? "#76ABAE" : "var(--divider)", color: unit === u ? "#76ABAE" : "var(--text-secondary)" }}>
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <button onClick={submit} className="w-full py-3.5 rounded-full font-bold text-sm transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: title.trim() && days.length ? "#FF5722" : "rgba(255,87,34,.25)", color: title.trim() && days.length ? "#fff" : "#FF5722" }}>
        {!title.trim() ? "Enter a goal name" : !days.length ? "Select at least one day" : "Create Goal"}
      </button>
    </ModalShell>
  );
}

// ─── Start Workout Modal ──────────────────────────────────────────────────────
function StartWorkoutModal({ onStart, onClose }: { onStart: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <ModalShell title="Start Workout" onClose={onClose}>
      <input className={inputCls} style={inputSty} placeholder="Workout name (e.g. Push Day)" value={name} onChange={e => setName(e.target.value)} autoFocus
        onKeyDown={e => { if (e.key === "Enter" && name.trim()) { onStart(name.trim()); onClose(); } }} />
      <button onClick={() => { if (name.trim()) { onStart(name.trim()); onClose(); } }}
        className="w-full py-3.5 rounded-full text-white font-bold text-base flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98]"
        style={{ backgroundColor: name.trim() ? "#FF5722" : "rgba(255,87,34,.25)", color: name.trim() ? "#fff" : "#FF5722" }}>
        <Play size={18} fill="currentColor" /> Start Workout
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
              className="w-7 h-7 rounded-full flex items-center justify-center bg-[#FF5722]/12 text-[#FF5722]">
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
function EventEditForm({ event, groups, onSave, onCancel }: { event: CalEvent; groups: Group[]; onSave: (e: CalEvent) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(event.title);
  const [startDate, setStartDate] = useState(event.startDate);
  const [endDate, setEndDate] = useState(event.endDate);
  const [startTime, setStartTime] = useState(event.startTime);
  const [endTime, setEndTime] = useState(event.endTime);
  const [repeatDays, setRepeatDays] = useState(event.repeatDays);
  const [groupId, setGroupId] = useState(event.groupId);
  const [notes, setNotes] = useState(event.notes);
  return (
    <div className="space-y-4 pt-2">
      <input className={inputCls} style={inputSty} value={title} onChange={e => setTitle(e.target.value)} />
      <div><p className="mb-1.5" style={labelSty}>Start Date</p>
        <input type="date" className={inputCls} style={inputSty} value={startDate} onChange={e => setStartDate(e.target.value)} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Start Time</p><input type="time" className={inputCls} style={inputSty} value={startTime} onChange={e => setStartTime(e.target.value)} /></div>
        <div><p className="mb-1.5" style={labelSty}>End Time</p><input type="time" className={inputCls} style={inputSty} value={endTime} onChange={e => setEndTime(e.target.value)} /></div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Repeat on</p>
        <DaySelector selected={repeatDays} onChange={days => {
          if (days.length > 0 && repeatDays.length === 0) setEndDate("");
          if (days.length === 0 && repeatDays.length > 0) setEndDate(startDate);
          setRepeatDays(days);
        }} />
      </div>
      {repeatDays.length > 0 ? (
        <div><p className="mb-1.5" style={labelSty}>Repeat Until (optional)</p>
          <input type="date" className={inputCls} style={inputSty} value={endDate} onChange={e => setEndDate(e.target.value)} /></div>
      ) : (
        <div><p className="mb-1.5" style={labelSty}>End Date</p>
          <input type="date" className={inputCls} style={inputSty} value={endDate} onChange={e => setEndDate(e.target.value)} /></div>
      )}
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={3} value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <div className="flex gap-2">
        <button onClick={() => onSave({ ...event, title, startDate, endDate, startTime, endTime, repeatDays, groupId, notes })}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
    </div>
  );
}

function TaskEditForm({ task, groups, onSave, onCancel }: { task: CalTask; groups: Group[]; onSave: (t: CalTask) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [dueDate, setDueDate] = useState(task.dueDate);
  const [dueTime, setDueTime] = useState(task.dueTime);
  const [repeatDays, setRepeatDays] = useState(task.repeatDays);
  const [groupId, setGroupId] = useState(task.groupId);
  const [notes, setNotes] = useState(task.notes);
  const [subtasks, setSubtasks] = useState<Subtask[]>(task.subtasks || []);

  return (
    <div className="space-y-4 pt-2">
      <input className={inputCls} style={inputSty} value={title} onChange={e => setTitle(e.target.value)} />
      <div><p className="mb-1.5" style={labelSty}>Due Date</p>
        <input type="date" className={inputCls} style={inputSty} value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>
      <div><p className="mb-1.5" style={labelSty}>Due Time (optional)</p>
        <input type="time" className={inputCls} style={inputSty} value={dueTime} onChange={e => setDueTime(e.target.value)} /></div>
      <div><p className="mb-1.5" style={labelSty}>Repeat on</p><DaySelector selected={repeatDays} onChange={setRepeatDays} /></div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div><p className="mb-1.5" style={labelSty}>Notes</p>
        <textarea className={inputCls} style={{ ...inputSty, resize: "none" } as React.CSSProperties} rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
      <SubtaskEditor subtasks={subtasks} onChange={setSubtasks} parentDueDate={dueDate} accentColor={groupId ? gColor(groups, groupId) : "#76ABAE"} />

      <div className="flex gap-2">
        <button onClick={() => onSave(applySubtaskCompletion({ ...task, title, dueDate, dueTime, repeatDays, groupId, notes, subtasks }))}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
    </div>
  );
}

function GoalEditForm({ goal, groups, onSave, onCancel }: { goal: CalGoal; groups: Group[]; onSave: (g: CalGoal) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(goal.title);
  const [days, setDays] = useState(goal.days);
  const [amount, setAmount] = useState(String(goal.amount));
  const [unit, setUnit] = useState<GoalUnit>(goal.unit);
  const [groupId, setGroupId] = useState(goal.groupId);
  return (
    <div className="space-y-4 pt-2">
      <input className={inputCls} style={inputSty} value={title} onChange={e => setTitle(e.target.value)} />
      <div><p className="mb-1.5" style={labelSty}>Days</p><DaySelector selected={days} onChange={setDays} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Amount</p>
          <input type="number" className={inputCls} style={inputSty} value={amount} onChange={e => setAmount(e.target.value)} min="1" /></div>
        <div><p className="mb-1.5" style={labelSty}>Unit</p>
          <div className="flex gap-2">
            {(["times","minutes"] as GoalUnit[]).map(u => (
              <button key={u} onClick={() => setUnit(u)} className="flex-1 py-3 rounded-full text-xs font-semibold capitalize border"
                style={{ backgroundColor: unit === u ? "rgba(118,171,174,.20)" : "transparent", borderColor: unit === u ? "#76ABAE" : "var(--divider)", color: unit === u ? "#76ABAE" : "var(--text-secondary)" }}>
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Group</p><GroupPicker groups={groups} selected={groupId} onChange={setGroupId} /></div>
      <div className="flex gap-2">
        <button onClick={() => onSave({ ...goal, title, days, amount: Number(amount) || 1, unit, groupId })}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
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
              style={{ backgroundColor: mealType === t ? "rgba(230,126,90,.20)" : "transparent", color: mealType === t ? "#E67E5A" : "var(--text-secondary)", borderColor: mealType === t ? "#E67E5A" : "var(--divider)" }}>
              {t}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div><p className="mb-1.5" style={labelSty}>Date</p><input type="date" className={inputCls} style={inputSty} value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><p className="mb-1.5" style={labelSty}>Time</p><input type="time" className={inputCls} style={inputSty} value={time} onChange={e => setTime(e.target.value)} /></div>
      </div>
      <div><p className="mb-1.5" style={labelSty}>Calories</p>
        <input type="number" className={inputCls} style={inputSty} value={calories} onChange={e => setCalories(e.target.value)} /></div>
      <div className="grid grid-cols-3 gap-2">
        {[{l:"Protein",v:meal.protein,s:setProtein,c:"#E67E5A"},{l:"Carbs",v:meal.carbs,s:setCarbs,c:"#D99B43"},{l:"Fat",v:meal.fat,s:setFat,c:"#76ABAE"}].map(f => (
          <div key={f.l}><p className="mb-1.5" style={{ ...labelSty, color: f.c }}>{f.l}</p>
            <input type="number" className={inputCls} style={{ ...inputSty, outline: `1px solid ${f.c}30` } as React.CSSProperties} value={f.v} onChange={e => f.s(e.target.value)} /></div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave({ ...meal, name, description, mealType, date, time, calories: Number(calories)||0, protein: Number(protein)||0, carbs: Number(carbs)||0, fat: Number(fat)||0 })}
          className="flex-1 py-3 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] transition-all duration-200 active:scale-[0.98]">Save</button>
        <button onClick={onCancel} className="flex-1 py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Cancel</button>
      </div>
    </div>
  );
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────
function DetailModal({
  kind, id, groups, selectedDate, goalLogs, toggleGoalLog,
  calEvents, calTasks, calGoals, calMeals, calWorkouts,
  onClose, onUpdateEvent, onUpdateTask, onUpdateGoal, onUpdateMeal,
  onDeleteEvent, onDeleteTask, onDeleteGoal, onDeleteMeal, onDeleteWorkout,
  onTaskToggle,
}: {
  kind: DetailKind; id: string;
  groups: Group[]; selectedDate: Date;
  goalLogs: GoalLog[]; toggleGoalLog: (goalId: string, date: Date) => void;
  calEvents: CalEvent[]; calTasks: CalTask[]; calGoals: CalGoal[]; calMeals: CalMeal[]; calWorkouts: CalWorkout[];
  onClose: () => void;
  onUpdateEvent: (e: CalEvent) => void; onUpdateTask: (t: CalTask) => void;
  onUpdateGoal: (g: CalGoal) => void;  onUpdateMeal: (m: CalMeal) => void;
  onDeleteEvent: (id: string) => void; onDeleteTask: (id: string) => void;
  onDeleteGoal: (id: string) => void;  onDeleteMeal: (id: string) => void; onDeleteWorkout: (id: string) => void;
  onTaskToggle: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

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
  const color = event ? gColor(groups, event.groupId) : task ? gColor(groups, task.groupId) : goal ? gColor(groups, goal.groupId) : meal ? "#FB923C" : "#F97316";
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
              {!confirmDelete ? (
                <button onClick={() => setConfirmDelete(true)} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#FF5722]/12 text-[#FF5722]">
                  <Trash2 size={13} />
                </button>
              ) : (
                <div className="flex gap-1.5">
                  <button onClick={handleDelete} className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#FF5722]/20 text-[#FF5722]">Delete</button>
                  <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]">Keep</button>
                </div>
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
              {event   && <EventEditForm event={event}   groups={groups} onSave={e => { onUpdateEvent(e); setEditing(false); }} onCancel={() => setEditing(false)} />}
              {task    && <TaskEditForm  task={task}     groups={groups} onSave={t => { onUpdateTask(t);  setEditing(false); }} onCancel={() => setEditing(false)} />}
              {goal    && <GoalEditForm  goal={goal}     groups={groups} onSave={g => { onUpdateGoal(g);  setEditing(false); }} onCancel={() => setEditing(false)} />}
              {meal    && <MealEditForm  meal={meal}                     onSave={m => { onUpdateMeal(m);  setEditing(false); }} onCancel={() => setEditing(false)} />}
            </>
          ) : (
            <>
              {event && (
                <>
                  {event.groupId && <div><span className="px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: `${color}20`, color }}>{gName(groups, event.groupId)}</span></div>}
                  <InfoRow icon="🗓" label="Date">
                    {event.repeatDays.length > 0
                      ? `Starts ${fmtDateStr(event.startDate)}${event.endDate ? ` · until ${fmtDateStr(event.endDate)}` : ""}`
                      : event.startDate === event.endDate ? fmtDateStr(event.startDate) : `${fmtDateStr(event.startDate)} → ${fmtDateStr(event.endDate)}`}
                  </InfoRow>
                  {event.startTime && <InfoRow icon="🕐" label="Time">{m2d(t2m(event.startTime))} – {m2d(t2m(event.endTime))}</InfoRow>}
                  {event.repeatDays.length > 0 && <InfoRow icon="🔁" label="Repeats">{event.repeatDays.map(d => DS[d]).join(", ")}{!event.endDate ? " (no end)" : ""}</InfoRow>}
                  {event.notes && <InfoRow icon="📝" label="Notes">{event.notes}</InfoRow>}
                </>
              )}

              {task && (
                <>
                  <button onClick={() => onTaskToggle(task.id)}
                    className="w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-all duration-150 active:scale-[0.97]"
                    style={{ backgroundColor: task.done ? `${gColor(groups, task.groupId)}15` : "rgba(255,255,255,.06)", outline: task.done ? `1px solid ${gColor(groups, task.groupId)}40` : "none" }}>
                    <div className="w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                      style={{ borderColor: gColor(groups, task.groupId), backgroundColor: task.done ? gColor(groups, task.groupId) : "transparent" }}>
                      {task.done && <Check size={12} className="text-white animate-check-pop" />}
                    </div>
                    <span className="text-sm font-semibold flex-1 text-left"
                      style={{ color: task.done ? "#78716C" : "#EEEEF8", textDecoration: task.done ? "line-through" : "none" }}>
                      {task.done ? "Done — tap to undo" : "Mark as done"}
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
              )}

              {goal && (
                <>
                  {goal.groupId && <div><span className="px-3 py-1.5 rounded-full text-xs font-bold" style={{ backgroundColor: `${color}20`, color }}>{gName(groups, goal.groupId)}</span></div>}
                  <InfoRow icon="📊" label="Target">{goal.amount} {goal.unit}</InfoRow>
                  <InfoRow icon="📅" label="Schedule">{goal.days.map(d => DF[d]).join(", ")}</InfoRow>
                  {goalApplies(goal, selectedDate) && (() => {
                    const logged = goalLogs.some(l => l.goalId === goal.id && l.date === dKey(selectedDate));
                    return (
                      <button onClick={() => toggleGoalLog(goal.id, selectedDate)}
                        className="w-full flex items-center gap-3 rounded-2xl px-4 py-3.5 transition-all duration-150 active:scale-[0.97]"
                        style={{ backgroundColor: logged ? `${color}15` : "rgba(255,255,255,.06)", outline: logged ? `1px solid ${color}40` : "none" }}>
                        <div className="w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                          style={{ borderColor: color, backgroundColor: logged ? color : "transparent" }}>
                          {logged && <Check size={12} className="text-white animate-check-pop" />}
                        </div>
                        <span className="text-sm font-semibold" style={{ color: logged ? "#7878A4" : "#EEEEF8" }}>
                          {logged ? `Logged for ${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()} — tap to undo` : `Log for ${MF[selectedDate.getMonth()].slice(0,3)} ${selectedDate.getDate()}`}
                        </span>
                      </button>
                    );
                  })()}
                </>
              )}

              {meal && (
                <>
                  <div><span className="px-3 py-1 rounded-full text-xs font-semibold capitalize bg-[#E67E5A]/15 text-[#E67E5A]">{meal.mealType}</span></div>
                  <InfoRow icon="🗓" label="Date">{fmtDateStr(meal.date)}{meal.time ? ` at ${m2d(t2m(meal.time))}` : ""}</InfoRow>
                  <InfoRow icon="🔥" label="Calories">{meal.calories} kcal</InfoRow>
                  <div className="grid grid-cols-3 gap-3 py-2 border-b border-[var(--divider)] tabular-nums">
                    {[{l:"Protein",v:meal.protein,c:"#E67E5A"},{l:"Carbs",v:meal.carbs,c:"#D99B43"},{l:"Fat",v:meal.fat,c:"#76ABAE"}].map(n => (
                      <div key={n.l} className="text-center">
                        <p className="font-bold text-base" style={{ color: n.c }}>{n.v}g</p>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">{n.l}</p>
                      </div>
                    ))}
                  </div>
                  {meal.description && <InfoRow icon="📝" label="Notes">{meal.description}</InfoRow>}
                </>
              )}

              {workout && (
                <>
                  <InfoRow icon="🗓" label="Date">{fmtDateStr(workout.date)}</InfoRow>
                  <InfoRow icon="🕐" label="Time">{m2d(t2m(workout.startTime))} – {m2d(t2m(workout.endTime))}</InfoRow>
                  <InfoRow icon="⏱" label="Duration">{t2m(workout.endTime) - t2m(workout.startTime)} min</InfoRow>
                  {workout.exercises.length > 0 && (
                    <div>
                      <p className="mb-2" style={labelSty}>Exercises</p>
                      <div className="divide-y divide-[var(--divider)]">
                        {workout.exercises.map(ex => (
                          <div key={ex.id} className="py-2.5 flex items-center justify-between">
                            <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{ex.name}</p>
                            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">{ex.sets.length} sets · {ex.sets.filter(s => s.done).length} done</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {kind !== "workout" && (
                <button onClick={() => setEditing(true)}
                  className="w-full py-3 rounded-full font-semibold text-sm bg-[#76ABAE]/18 text-[#76ABAE] transition-all duration-200 active:scale-[0.98]">
                  Edit
                </button>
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
    { icon: Utensils, label: "Meal",    m: "meal",         c: "#E67E5A" },
    { icon: Dumbbell, label: "Workout", m: "startWorkout", c: "#FF5722" },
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

// ─── Bottom Nav ───────────────────────────────────────────────────────────────
function BottomNav({ screen, onChange, onAccountClick, onAddClick, username, hasInsightsDot = false }: {
  screen: Screen; onChange: (s: Screen) => void; onAccountClick: () => void;
  onAddClick: () => void; username: string; hasInsightsDot?: boolean;
}) {
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const items: { id: Screen; icon: React.ElementType; label: string }[] = [
    { id: "home",     icon: Home,      label: "Home" },
    { id: "calendar", icon: BarChart3, label: "Calendar" },
    { id: "fitness",  icon: Dumbbell,  label: "Fitness" },
    { id: "goals",    icon: Target,    label: "Goals" },
    { id: "budget",   icon: Wallet,    label: "Budget" },
    { id: "insights", icon: Sparkles,  label: "Insights" },
  ];
  const current = items.find(i => i.id === screen) ?? items[0];
  const initials = username.slice(0, 2).toUpperCase();

  // Close page menu on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPageMenuOpen(false);
      }
    };
    if (pageMenuOpen) {
      document.addEventListener("mousedown", onDocClick);
      return () => document.removeEventListener("mousedown", onDocClick);
    }
  }, [pageMenuOpen]);

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-30 w-auto max-w-md px-4 md:hidden">
      <div className="relative flex items-center justify-between gap-4 px-4 py-2.5 rounded-full bg-[#F7F3EC]/85 dark:bg-[#222B36]/85 backdrop-blur-xl border border-[var(--divider)] shadow-xl">
        {/* Left: Account */}
        <button key="account" onClick={() => { setPageMenuOpen(false); onAccountClick(); }}
          className="w-10 h-10 rounded-full flex items-center justify-center bg-[#E5DDD0] dark:bg-[#151B23] text-[#76ABAE] border border-[var(--divider)] transition-all duration-200 active:scale-[0.98]"
          style={{ fontSize: 11, fontWeight: 700 }}>
          {initials}
        </button>

        {/* Middle: Current page + dropdown */}
        <div className="relative" ref={menuRef}>
          <button onClick={() => setPageMenuOpen(!pageMenuOpen)}
            className="flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] transition-all duration-200 active:scale-[0.98]">
            <current.icon size={16} className="text-[#76ABAE]" />
            <span className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">{current.label}</span>
            {hasInsightsDot && screen !== "insights" && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" aria-hidden="true" />
            )}
            <ChevronDown size={12} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
          {pageMenuOpen && (
            <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 z-40 flex flex-col gap-1 p-2 rounded-2xl bg-[#F7F3EC]/95 dark:bg-[#222B36]/95 backdrop-blur-xl border border-[var(--divider)] shadow-xl animate-modal-pop">
              {items.map(item => {
                const active = screen === item.id;
                return (
                  <button key={item.id} onClick={() => { onChange(item.id); setPageMenuOpen(false); }}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-full text-left transition-all duration-150 active:scale-[0.97] ${
                      active ? "bg-[#76ABAE]/18" : "hover:bg-black/5 dark:hover:bg-white/5"
                    }`}>
                    <item.icon size={16} className={active ? "text-[#76ABAE]" : "text-[#5B6570] dark:text-[#9AA5B1]"} />
                    <span className={`flex-1 text-xs font-semibold ${active ? "text-[#76ABAE]" : "text-[#303841] dark:text-[#EFE8DD]"}`}>{item.label}</span>
                    {item.id === "insights" && hasInsightsDot && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF5722]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: + */}
        <button key="add" onClick={() => { setPageMenuOpen(false); onAddClick(); }}
          className="w-10 h-10 rounded-full flex items-center justify-center bg-[#FF5722] hover:bg-[#E64A19] text-white transition-all duration-200 active:scale-[0.98]">
          <Plus size={18} />
        </button>
      </div>
    </div>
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
  const [screen, setScreen]       = useState<Screen>("home");
  const [, setTodayTab]   = useState<TodayTab>("all");
  const [modal, setModal]         = useState<ModalKind | null>(null);
  const [addOpen, setAddOpen]     = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(todayDate);
  const [drillDate, setDrillDate] = useState<Date | null>(null);
  const [showWorkoutOverlay, setShowWorkoutOverlay] = useState(false);
  const [detailItem, setDetailItem] = useState<{ kind: DetailKind; id: string } | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "saving" | "error">("idle");
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem("darkMode");
    return saved ? JSON.parse(saved) : false;
  });
  const [dismissedInsightIds, setDismissedInsightIds] = useState<string[]>(() => getActiveDismissedIds());

  const [calEvents,   setCalEvents]   = useState<CalEvent[]>([]);
  const [calTasks,    setCalTasks]    = useState<CalTask[]>([]);
  const [calMeals,    setCalMeals]    = useState<CalMeal[]>([]);
  const [calWorkouts, setCalWorkouts] = useState<CalWorkout[]>([]);
  const [calGoals,    setCalGoals]    = useState<CalGoal[]>([]);
  const [goalLogs,    setGoalLogs]    = useState<GoalLog[]>([]);
  const [groups,      setGroups]      = useState<Group[]>(DEFAULT_GROUPS);
  const [activeWorkout, setActiveWorkout] = useState<ActiveWO | null>(null);
  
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
        setGoalLogs, setGroups, setActiveWorkout, setShowWorkoutOverlay,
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

  // ── Apply dark mode to root element and persist ──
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
      budgetCategories, budgetTransactions, accounts,
      categories, monthlyBudgetCategories, transactionItems, categoryGroupSets,
      outlookProjection, budgetMetadata, surplusCarryovers,
    };
    writeLocalPlannerBackup(userId, payload);

    const timer = window.setTimeout(() => {
      setSyncStatus("saving");
      savePlannerData(userId, payload)
        .then(() => setSyncStatus("idle"))
        .catch(() => setSyncStatus("error"));
    }, 700);

    return () => window.clearTimeout(timer);
  }, [loaded, userId, calEvents, calTasks, calMeals, calWorkouts, calGoals, goalLogs, groups, activeWorkout,
      categories, monthlyBudgetCategories, budgetCategories, budgetTransactions, accounts,
      categoryGroupSets, transactionItems, outlookProjection, budgetMetadata, surplusCarryovers]);

  const openModal = (m: ModalKind) => { setModal(m); setAddOpen(false); };

  const startWorkout = (name: string) => {
    setActiveWorkout({ name, startedAt: new Date().toISOString(), exercises: [] });
    setShowWorkoutOverlay(true);
    setModal(null);
  };

  const completeWorkout = () => {
    if (!activeWorkout) return;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    
    // Check for custom date/time overrides
    const dateStr = activeWorkout.customDate || dKey(new Date(activeWorkout.startedAt));
    const startTime = activeWorkout.customStartTime || (() => {
      const d = new Date(activeWorkout.startedAt);
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    })();
    
    const endTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    
    setCalWorkouts(prev => [...prev, {
      id: uid(), name: activeWorkout.name,
      date: dateStr, startTime, endTime,
      exercises: activeWorkout.exercises,
    }]);
    setActiveWorkout(null);
    setShowWorkoutOverlay(false);
    setScreen("fitness");
  };

  const cancelWorkout = () => {
    setActiveWorkout(null);
    setShowWorkoutOverlay(false);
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

  const updateEvent   = (e: CalEvent)   => setCalEvents(p => p.map(x => x.id === e.id ? e : x));
  const updateTask    = (t: CalTask)    => setCalTasks(p => p.map(x => x.id === t.id ? t : x));
  const updateGoal    = (g: CalGoal)    => setCalGoals(p => p.map(x => x.id === g.id ? g : x));
  const updateMeal    = (m: CalMeal)    => setCalMeals(p => p.map(x => x.id === m.id ? m : x));
  
  const updateTransaction = (t: BudgetTransaction) => setBudgetTransactions(p => p.map(x => x.id === t.id ? t : x));
  const updateAccounts = (accounts: Account[]) => setAccounts(accounts);

  const deleteEvent   = (id: string) => setCalEvents(p => p.filter(x => x.id !== id));
  const deleteTask    = (id: string) => setCalTasks(p => p.filter(x => x.id !== id));
  const deleteGoal    = (id: string) => setCalGoals(p => p.filter(x => x.id !== id));
  const deleteMeal    = (id: string) => setCalMeals(p => p.filter(x => x.id !== id));
  const deleteWorkout = (id: string) => setCalWorkouts(p => p.filter(x => x.id !== id));

  const handleAddEvent = (e: CalEvent) => {
    setCalEvents(p => [...p, e]);
    setScreen("home");
    setTodayTab("all");
  };
  const handleAddTask = (t: CalTask) => {
    setCalTasks(p => [...p, t]);
    setScreen("home");
    setTodayTab("all");
    setSelectedDate(new Date(t.dueDate + "T00:00:00"));
  };
  const handleAddGoal = (g: CalGoal) => {
    setCalGoals(p => [...p, g]);
    setScreen("goals");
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

  const handleRolloverTasksToTomorrow = (taskIds: string[]) => {
    if (taskIds.length === 0) return;
    const tomorrowKey = dKey(addDays(todayDate(), 1));
    const idSet = new Set(taskIds);
    setCalTasks(prev =>
      prev.map(t => (idSet.has(t.id) ? { ...t, dueDate: tomorrowKey } : t))
    );
  };

  const handleDismissInsight = (id: string) => {
    dismissInsight(id);
    setDismissedInsightIds(getActiveDismissedIds());
  };

  const sharedProps = { selectedDate, setSelectedDate, calEvents, calTasks, calWorkouts, calGoals, groups };

  const insightsDataset: InsightsDataset = {
    calEvents,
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
  };
  const activeInsights = detectCrossDomainTrends(insightsDataset).filter(
    t => !dismissedInsightIds.includes(t.id)
  );
  const weeklyReviewReady = isWeeklyReviewDue();
  const hasNewInsights = activeInsights.length > 0;

  return (
    <div className="relative min-h-screen w-full flex flex-col md:flex-row bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]" style={{ fontFamily: "'Inter', sans-serif" }}>
      {/* ── Desktop Sidebar ── */}
      <aside className="hidden md:flex flex-col w-64 shrink-0 sticky top-0 h-[100dvh] bg-[#E5DDD0] dark:bg-[#151B23] border-r border-[var(--divider)]">
        <div className="px-5 pt-7 pb-5">
          <button
            type="button"
            onClick={() => setScreen("home")}
            className="flex items-center gap-3 text-left group active:scale-[0.97] transition-all duration-150"
          >
            <CompassStarLogo size={32} className="shrink-0 group-hover:scale-105 transition-transform duration-200" />
            <div className="min-w-0">
              <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-lg leading-tight tracking-tight">One Stop</h1>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#5B6570] dark:text-[#9AA5B1]">Planner</p>
            </div>
          </button>
        </div>

        <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
          {SIDEBAR_ITEMS.map(item => {
            const active = screen === item.id;
            return (
              <button key={item.id} onClick={() => setScreen(item.id)}
                className={[
                  "w-full flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-semibold transition-all duration-200 active:scale-[0.97]",
                  active
                    ? "bg-[#76ABAE]/18 text-[#76ABAE]"
                    : "text-[#5B6570] dark:text-[#9AA5B1] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#303841] dark:hover:text-[#EFE8DD]",
                ].join(" ")}>
                <item.icon size={17} className={active ? "text-[#76ABAE]" : "opacity-80"} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === "insights" && hasNewInsights && (
                  <span className="w-2 h-2 rounded-full bg-[#FF5722]" aria-label="New insights available" />
                )}
                {active && !(item.id === "insights" && hasNewInsights) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#76ABAE]" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-4 pb-5">
          <button onClick={() => setAddOpen(true)}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-[#FF5722] hover:bg-[#E64A19] text-white font-bold text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97]">
            <Plus size={16} /> Quick Add
          </button>
        </div>

        <div className="px-3 py-4 border-t border-[var(--divider)]">
          <div onClick={() => setAccountOpen(true)} className="flex items-center gap-3 px-3 py-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-all duration-200 active:scale-[0.97] cursor-pointer">
            <div className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] text-[#76ABAE] border border-[var(--divider)] text-[11px] font-bold flex-shrink-0">
              {username.slice(0, 2).toUpperCase()}
            </div>
            <span className="flex-1 text-left text-sm font-semibold text-[#303841] dark:text-[#EFE8DD] truncate capitalize">{username}</span>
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
        {/* ── Mobile Top-Left Brand Lockup ── */}
        <div className="md:hidden flex items-center justify-between px-4 pt-4 pb-3 border-b border-[var(--divider)]">
          <button
            type="button"
            onClick={() => setScreen("home")}
            className="flex items-center gap-2.5 text-left active:scale-[0.97] transition-all duration-150"
          >
            <CompassStarLogo size={26} className="shrink-0" />
            <div className="leading-none">
              <span className="block text-sm font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
                One Stop
              </span>
              <span className="block text-[9px] font-semibold uppercase tracking-[0.18em] text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                Planner
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setDarkMode(!darkMode)}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.97] transition-all duration-150"
            aria-label="Toggle theme"
          >
            <Moon size={14} className="text-[#5B6570] dark:text-[#76ABAE]" />
          </button>
        </div>

        <div className="max-w-6xl mx-auto px-0 md:px-6 lg:px-10 py-2 md:py-8 pb-28 md:pb-10">
          <div key={screen} className="animate-view-fade">
          {screen === "home"   && <ExecutiveCommandCenter {...sharedProps} calMeals={calMeals} activeWorkout={activeWorkout} setCalTasks={setCalTasks} goalLogs={goalLogs} toggleGoalLog={toggleGoalLog} onDetail={openDetail} onModal={openModal} onNavigate={setScreen} username={username} budgetCategories={budgetCategories} budgetTransactions={budgetTransactions} monthlyBudgetCategories={monthlyBudgetCategories} categories={categories} accounts={accounts} dismissedInsightIds={dismissedInsightIds} onDismissInsight={handleDismissInsight} onOpenInsights={() => setScreen("insights")} onRolloverTasksToTomorrow={handleRolloverTasksToTomorrow} />}
          {screen === "fitness" && <FitnessView selectedDate={selectedDate} setSelectedDate={setSelectedDate} calMeals={calMeals} calWorkouts={calWorkouts} activeWorkout={activeWorkout} onModal={openModal} onResumeWorkout={() => setShowWorkoutOverlay(true)} onDetail={openDetail} />}
          {screen === "calendar"   && <MonthView {...sharedProps} onDrillDown={(d: Date) => setDrillDate(d)} onOpenDetail={openDetail} />}
          {screen === "goals"   && <GoalsView calGoals={calGoals} groups={groups} onModal={openModal} goalLogs={goalLogs} toggleGoalLog={toggleGoalLog} onDetail={openDetail} />}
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
          />}
          {screen === "insights" && (
            <InsightsView
              dataset={insightsDataset}
              dismissedIds={dismissedInsightIds}
              onDismissTrend={handleDismissInsight}
              initialTab={weeklyReviewReady && activeInsights.length === 0 ? "weekly" : "trends"}
            />
          )}
          </div>

          {drillDate && (
            <DayDrillDown
              day={drillDate}
              onClose={() => setDrillDate(null)}
              calEvents={calEvents}
              calTasks={calTasks}
              calWorkouts={calWorkouts}
              groups={groups}
              onOpenDetail={(kind, id) => { setDrillDate(null); openDetail(kind, id); }}
            />
          )}
        </div>
      </main>

      <BottomNav screen={screen} onChange={setScreen} onAccountClick={() => setAccountOpen(true)} onAddClick={() => setAddOpen(true)} username={username} hasInsightsDot={hasNewInsights} />

        {addOpen && <AddMenu onSelect={openModal} onClose={() => setAddOpen(false)} />}
        {showWorkoutOverlay && activeWorkout && (
          <WorkoutOverlay activeWorkout={activeWorkout} setActiveWorkout={setActiveWorkout} onComplete={completeWorkout} onCancel={cancelWorkout} />
        )}

        {detailItem && (
          <DetailModal
            kind={detailItem.kind} id={detailItem.id}
            groups={groups} selectedDate={selectedDate}
            goalLogs={goalLogs} toggleGoalLog={toggleGoalLog}
            calEvents={calEvents} calTasks={calTasks} calGoals={calGoals} calMeals={calMeals} calWorkouts={calWorkouts}
            onClose={closeDetail}
            onUpdateEvent={updateEvent} onUpdateTask={updateTask} onUpdateGoal={updateGoal} onUpdateMeal={updateMeal}
            onDeleteEvent={deleteEvent} onDeleteTask={deleteTask} onDeleteGoal={deleteGoal} onDeleteMeal={deleteMeal} onDeleteWorkout={deleteWorkout}
            onTaskToggle={id => setCalTasks(p => p.map(t => t.id === id ? { ...t, done: !t.done } : t))}
          />
        )}

        {modal === "event"        && <EventModal        groups={groups} selectedDate={selectedDate} onAdd={handleAddEvent}                         onClose={() => setModal(null)} defaultEventAlert={notificationSettings?.eventDefaultAlert} />}
        {modal === "task"         && <TaskModal         groups={groups} selectedDate={selectedDate} onAdd={handleAddTask}                          onClose={() => setModal(null)} defaultTaskAlert={notificationSettings?.taskDefaultAlert} />}
        {modal === "meal"         && <MealModal         selectedDate={selectedDate}                 onAdd={m => setCalMeals(p => [...p, m])}       onClose={() => setModal(null)} />}
        {modal === "goal"         && <GoalModal         groups={groups}                             onAdd={handleAddGoal}                          onClose={() => setModal(null)} />}
        {modal === "startWorkout" && <StartWorkoutModal                                             onStart={startWorkout}                         onClose={() => setModal(null)} />}
        {modal === "groups"       && <GroupsModal       groups={groups} setGroups={setGroups}                                                      onClose={() => setModal(null)} />}

        {accountOpen && (
          <AccountMenu
            username={username}
            syncStatus={syncStatus}
            onSignOut={onSignOut}
            onClose={() => setAccountOpen(false)}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode(!darkMode)}
            notificationSettings={notificationSettings}
            onSaveNotificationSettings={async (settings) => {
              await saveNotificationSettings(userId, settings);
              setNotificationSettings(settings);
            }}
            userId={userId}
          />
        )}
    </div>
  );
}
