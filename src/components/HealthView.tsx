import { useState, useMemo, useEffect } from "react";
import {
  Heart,
  Utensils,
  Moon,
  Dumbbell,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Scale,
  Plus,
  Minus,
  X,
  Smile,
  ArrowRight,
  Check,
  Wine,
  Wallet,
  Sparkles,
} from "lucide-react";
import { NutritionView, type NutritionViewProps } from "./NutritionView";
import { NutritionInsightsView } from "./NutritionInsightsView";
import { SleepSection } from "./SleepSection";
import { BodyProfilePanel } from "./BodyProfilePanel";
import { getWeightGoalETA } from "../lib/goalProjections";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { ModalPortal } from "./ModalPortal";
import type { BudgetCategory, BudgetTransaction, Category, MonthlyBudgetCategory } from "./BudgetView";
import {
  DEFAULT_BODY_PROFILE,
  DEFAULT_KCAL_PER_DRINK,
  computeAdaptiveAdjustment,
  computeFoodBudgetStatus,
  detectAlcoholKeyword,
  getDailyNutritionTotals,
  type AlcoholLog,
  type BodyProfile,
} from "../lib/nutritionEngine";
import { generateUuid } from "../lib/plannerStorage";
import { formatCurrencyWhole } from "../lib/formatters";
import {
  DEFAULT_HYDRATION_GOAL_CUPS,
  SLEEP_QUALITY_LABELS,
  computeWeightMovingAverage,
  type SleepLog,
} from "../lib/healthTypes";
import type { DailyReflection } from "../lib/insightsEngine";
import { detectCrossDomainTrends, type InsightsDataset } from "../lib/insightsEngine";
import { resolveWorkoutCalories } from "../lib/calorieEstimator";
import { addDays, dKey, isToday, uid, MF } from "../app/App";

export type HealthInternalTab = "overview" | "workouts" | "nutrition" | "sleep_mind" | "insights";

export interface HealthViewProps extends NutritionViewProps {
  sleepLogs: SleepLog[];
  onSaveSleepLog: (log: SleepLog) => void;
  dailyReflections: DailyReflection[];
  onSaveReflection: (refl: DailyReflection) => void;
  bodyProfile?: BodyProfile;
  onChangeBodyProfile?: (next: BodyProfile) => void;
  alcoholLogs?: AlcoholLog[];
  onSaveAlcoholLog?: (log: AlcoholLog) => void;
  onDeleteAlcoholLog?: (id: string) => void;
  budgetCategories?: BudgetCategory[];
  monthlyBudgetCategories?: MonthlyBudgetCategory[];
  categories?: Category[];
  budgetTransactions?: BudgetTransaction[];
  initialTab?: HealthInternalTab;
  workoutsContent?: React.ReactNode;
}

const MOOD_META: Record<1 | 2 | 3 | 4 | 5, { label: string; color: string; bg: string }> = {
  1: { label: "Low",     color: "#3B6FD8", bg: "rgba(59, 111, 216, 0.14)" },
  2: { label: "Drained", color: "#5B8DEF", bg: "rgba(91, 141, 239, 0.14)" },
  3: { label: "Steady",  color: "#D99B43", bg: "rgba(217, 155, 67, 0.14)" },
  4: { label: "Good",    color: "#76ABAE", bg: "rgba(118, 171, 174, 0.16)" },
  5: { label: "Great",   color: "#56888B", bg: "rgba(86, 136, 139, 0.18)" },
};

const MOOD_TAGS = ["Focused", "Stressed", "Calm", "Tired", "Grateful"] as const;
const TARGET_SLEEP_HOURS = 7.5;

export function HealthView(props: HealthViewProps) {
  const {
    selectedDate,
    setSelectedDate,
    calMeals,
    nutritionGoals,
    calWorkouts,
    calEvents,
    calTasks,
    bodyWeightLbs,
    weightLogs = [],
    onSaveWeightLog,
    hydrationLogs = [],
    onUpdateHydration,
    sleepLogs,
    onSaveSleepLog,
    dailyReflections,
    onSaveReflection,
    bodyProfile = DEFAULT_BODY_PROFILE,
    onChangeBodyProfile,
    alcoholLogs = [],
    onSaveAlcoholLog,
    onDeleteAlcoholLog,
    budgetCategories = [],
    monthlyBudgetCategories = [],
    categories = [],
    budgetTransactions = [],
    initialTab = "overview",
    workoutsContent,
  } = props;

  const [tab, setTab] = useState<HealthInternalTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Quick weight log modal (from Overview)
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [draftWeightDate, setDraftWeightDate] = useState(dKey(selectedDate));
  const [draftWeightVal, setDraftWeightVal] = useState<string>(
    bodyWeightLbs ? String(bodyWeightLbs) : ""
  );

  // Reflection editor state (synced with selectedDate)
  const dateStr = dKey(selectedDate);
  const existingRefl = useMemo(
    () => dailyReflections.find(r => r.date === dateStr) ?? null,
    [dailyReflections, dateStr]
  );
  const [reflMood, setReflMood] = useState<1 | 2 | 3 | 4 | 5>(existingRefl?.mood ?? 4);
  const [reflTags, setReflTags] = useState<string[]>(existingRefl?.tags ?? []);
  const [reflText, setReflText] = useState(existingRefl?.highlight ?? "");
  const [reflSaved, setReflSaved] = useState(false);

  // Mood insights range
  const [mindRange, setMindRange] = useState<"7d" | "30d">("7d");
  const [adaptiveDismissed, setAdaptiveDismissed] = useState(false);
  const [alcoholModalOpen, setAlcoholModalOpen] = useState(false);
  const [draftDrinks, setDraftDrinks] = useState(1);
  const [draftDrinkKcal, setDraftDrinkKcal] = useState(DEFAULT_KCAL_PER_DRINK);
  const [draftDrinkType, setDraftDrinkType] = useState("");
  const [editingAlcoholId, setEditingAlcoholId] = useState<string | null>(null);
  const [dismissedMealAlcIds, setDismissedMealAlcIds] = useState<string[]>([]);

  useEffect(() => {
    setReflMood(existingRefl?.mood ?? 4);
    setReflTags(existingRefl?.tags ?? []);
    setReflText(existingRefl?.highlight ?? "");
    setReflSaved(false);
  }, [dateStr, existingRefl?.id]);

  // ── Selected date summaries (incl. standalone alcohol calories) ─────────────
  const dayMeals = useMemo(
    () => calMeals.filter(m => m.date === dateStr),
    [calMeals, dateStr]
  );
  const dayNutrition = useMemo(
    () => getDailyNutritionTotals(dateStr, calMeals, alcoholLogs),
    [dateStr, calMeals, alcoholLogs]
  );
  const totCal = dayNutrition.totalConsumedCalories;
  const alcoholCalToday = dayNutrition.alcoholCalories;
  const totPro = dayNutrition.protein;
  const totCarb = dayNutrition.carbs;
  const totFat = dayNutrition.fat;

  const dayWorkouts = useMemo(
    () => calWorkouts.filter(w => w.date === dateStr),
    [calWorkouts, dateStr]
  );
  const burnedCal = useMemo(() => {
    let total = 0;
    for (const w of dayWorkouts) {
      total += resolveWorkoutCalories(w, bodyWeightLbs).calories;
    }
    return Math.round(total);
  }, [dayWorkouts, bodyWeightLbs]);
  const netCal = totCal - burnedCal;

  const hydrationGoal = nutritionGoals.hydrationGoalCups ?? DEFAULT_HYDRATION_GOAL_CUPS;
  const hydrationToday = hydrationLogs.find(h => h.date === dateStr)?.cups ?? 0;

  const sleepOnDate = useMemo(
    () => sleepLogs.find(l => l.date === dateStr) ?? null,
    [sleepLogs, dateStr]
  );
  const latestSleep = useMemo(() => {
    if (sleepOnDate) return sleepOnDate;
    if (sleepLogs.length === 0) return null;
    return [...sleepLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [sleepOnDate, sleepLogs]);

  const weightSeries = useMemo(() => computeWeightMovingAverage(weightLogs, "lbs"), [weightLogs]);
  const weightPoints = weightSeries.points;
  const latestWeight = weightPoints.length > 0 ? weightPoints[weightPoints.length - 1] : null;
  const prevWeightMA =
    weightPoints.length >= 2 ? weightPoints[Math.max(0, weightPoints.length - 7)].ma7 : null;
  const weightDelta =
    latestWeight && prevWeightMA !== null
      ? Number((latestWeight.ma7 - prevWeightMA).toFixed(1))
      : null;

  // ── 14-day mood trend ───────────────────────────────────────────────────────
  const last14Days = useMemo(() => {
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    return Array.from({ length: 14 }, (_, i) => addDays(end, i - 13));
  }, []);

  const reflByDate = useMemo(() => {
    const m = new Map<string, DailyReflection>();
    for (const r of dailyReflections) m.set(r.date, r);
    return m;
  }, [dailyReflections]);

  const recentReflections = useMemo(
    () => [...dailyReflections].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14),
    [dailyReflections]
  );

  // ── Sleep & Mood Insights metrics ───────────────────────────────────────────
  const mindDays = mindRange === "7d" ? 7 : 30;
  const sleepInsights = useMemo(() => {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (mindDays - 1));
    const cutoffKey = dKey(cutoff);
    const rows = sleepLogs.filter(l => l.date >= cutoffKey);
    const avgHours =
      rows.length > 0 ? Number((rows.reduce((s, r) => s + r.hours, 0) / rows.length).toFixed(1)) : null;
    const hitCount = rows.filter(r => r.hours >= TARGET_SLEEP_HOURS).length;
    const hitPct = rows.length > 0 ? Math.round((hitCount / rows.length) * 100) : 0;
    return { count: rows.length, avgHours, hitCount, hitPct };
  }, [sleepLogs, mindDays]);

  const moodInsights = useMemo(() => {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (mindDays - 1));
    const cutoffKey = dKey(cutoff);
    const rows = dailyReflections.filter(r => r.date >= cutoffKey);
    const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of rows) dist[r.mood] = (dist[r.mood] ?? 0) + 1;
    const avg =
      rows.length > 0
        ? Number((rows.reduce((s, r) => s + r.mood, 0) / rows.length).toFixed(1))
        : null;
    return { count: rows.length, dist, avg };
  }, [dailyReflections, mindDays]);

  const healthTrends = useMemo(() => {
    const ds: InsightsDataset = {
      calEvents,
      calTasks,
      calGoals: [],
      goalLogs: [],
      calWorkouts,
      calMeals,
      budgetTransactions,
      monthlyBudgetCategories,
      categories,
      budgetCategories,
      nutritionGoals,
      sleepLogs,
      dailyReflections,
      alcoholLogs,
      bodyProfile,
    };
    return detectCrossDomainTrends(ds, new Date()).filter(
      t =>
        t.id.includes("sleep") ||
        t.id.includes("mood") ||
        t.id.includes("protein") ||
        t.id.includes("calorie") ||
        t.id.includes("workout") ||
        t.id.includes("alcohol") ||
        t.id.includes("food-budget")
    );
  }, [
    calEvents,
    calTasks,
    calWorkouts,
    calMeals,
    budgetTransactions,
    monthlyBudgetCategories,
    categories,
    budgetCategories,
    nutritionGoals,
    sleepLogs,
    dailyReflections,
    alcoholLogs,
    bodyProfile,
  ]);

  // ── Phase 1: Adaptive Loop, Alcohol & Food Budget ───────────────────────────
  const adaptive = useMemo(
    () => computeAdaptiveAdjustment(bodyProfile, weightLogs, calMeals, new Date(), alcoholLogs),
    [bodyProfile, weightLogs, calMeals, alcoholLogs]
  );

  const foodBudget = useMemo(
    () =>
      computeFoodBudgetStatus(
        budgetCategories,
        monthlyBudgetCategories,
        categories,
        budgetTransactions
      ),
    [budgetCategories, monthlyBudgetCategories, categories, budgetTransactions]
  );

  const todayAlcLogs = useMemo(
    () => alcoholLogs.filter(a => a.date === dateStr),
    [alcoholLogs, dateStr]
  );
  const todayDrinks = todayAlcLogs.reduce((s, a) => s + (Number(a.drinks) || 0), 0);
  const weekAlcStats = useMemo(() => {
    const start = dKey(addDays(selectedDate, -6));
    const rows = alcoholLogs.filter(a => a.date >= start && a.date <= dateStr);
    const drinks = rows.reduce((s, a) => s + (Number(a.drinks) || 0), 0);
    const kcal = rows.reduce((s, a) => s + (Number(a.estimatedCalories) || 0), 0);
    const weeklyDeficit = Math.max(500, Math.abs(bodyProfile.weeklyPaceLbs || 0.5) * 3500);
    const pctDeficit = Math.round((kcal / weeklyDeficit) * 100);
    return { drinks, kcal, pctDeficit };
  }, [alcoholLogs, selectedDate, dateStr, bodyProfile.weeklyPaceLbs]);

  const unloggedAlcoholMeal = useMemo(() => {
    if (!onSaveAlcoholLog) return null;
    for (const m of dayMeals) {
      if (dismissedMealAlcIds.includes(m.id)) continue;
      const kw = detectAlcoholKeyword(`${m.name} ${m.description}`);
      if (kw) return { meal: m, keyword: kw };
    }
    return null;
  }, [dayMeals, dismissedMealAlcIds, onSaveAlcoholLog]);

  const handleQuickAddDrink = () => {
    if (!onSaveAlcoholLog) return;
    onSaveAlcoholLog({
      id: generateUuid(),
      date: dateStr,
      drinks: 1,
      estimatedCalories: DEFAULT_KCAL_PER_DRINK,
      drinkType: "Standard drink",
      countedInMeal: false,
    });
  };

  const openAlcoholEditor = (existing?: AlcoholLog) => {
    if (existing) {
      setEditingAlcoholId(existing.id);
      setDraftDrinks(existing.drinks);
      setDraftDrinkKcal(existing.estimatedCalories);
      setDraftDrinkType(existing.drinkType ?? "");
    } else {
      setEditingAlcoholId(null);
      setDraftDrinks(1);
      setDraftDrinkKcal(DEFAULT_KCAL_PER_DRINK);
      setDraftDrinkType("");
    }
    setAlcoholModalOpen(true);
  };

  const handleSaveAlcoholDraft = () => {
    if (!onSaveAlcoholLog) return;
    const safeDrinks = Math.max(0.5, Math.round(draftDrinks * 2) / 2);
    const estKcal = Math.round(Number(draftDrinkKcal));
    const safeKcal = Number.isFinite(estKcal) && estKcal > 0
      ? estKcal
      : Math.round(safeDrinks * DEFAULT_KCAL_PER_DRINK);
    onSaveAlcoholLog({
      id: editingAlcoholId ?? generateUuid(),
      date: dateStr,
      drinks: safeDrinks,
      estimatedCalories: safeKcal,
      drinkType: draftDrinkType.trim() || undefined,
      countedInMeal: false,
    });
    setAlcoholModalOpen(false);
  };

  const renderAdaptiveBanner = () => {
    if (
      adaptiveDismissed ||
      !adaptive.hasEnoughData ||
      Math.abs(adaptive.suggestedAdjustmentKcal) < 75
    ) {
      return null;
    }
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl bg-[#76ABAE]/12 border border-[#76ABAE]/30">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles size={14} className="text-[#76ABAE] flex-shrink-0" />
          <p className="text-xs font-medium text-[#303841] dark:text-[#EFE8DD]">
            {adaptive.message}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => {
              props.onUpdateNutritionGoals({
                ...nutritionGoals,
                calories: Math.max(1200, nutritionGoals.calories + adaptive.suggestedAdjustmentKcal),
              });
              setAdaptiveDismissed(true);
            }}
            className="px-3 py-1 rounded-full text-[11px] font-bold bg-[#76ABAE] text-white active:scale-[0.96]"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => setAdaptiveDismissed(true)}
            className="text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
            aria-label="Dismiss adaptive suggestion"
          >
            <X size={13} />
          </button>
        </div>
      </div>
    );
  };

  const renderFoodBudgetStrip = () => {
    if (!foodBudget.hasBudget) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-y border-[var(--divider)] text-xs tabular-nums">
        <div className="flex items-center gap-2">
          <Wallet
            size={13}
            style={{ color: foodBudget.isOverPace ? "#5B8DEF" : "#76ABAE" }}
          />
          <span className="font-semibold text-[#5B6570] dark:text-[#9AA5B1] uppercase tracking-wider text-[10px]">
            Food Budget Remaining
          </span>
        </div>
        <span
          className="font-bold"
          style={{ color: foodBudget.isOverPace ? "#5B8DEF" : "#76ABAE" }}
        >
          {formatCurrencyWhole(foodBudget.remaining)} left · {formatCurrencyWhole(Math.max(0, foodBudget.dailyRemainingPace))}/day
        </span>
      </div>
    );
  };

  const renderAlcoholRow = (showImpact: boolean) => {
    if (!onSaveAlcoholLog) return null;
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Wine size={14} className="text-[#D99B43]" />
            <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
              {todayDrinks.toFixed(1).replace(/\.0$/, "")} drinks today ·{" "}
              {weekAlcStats.drinks.toFixed(1).replace(/\.0$/, "")} this week
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openAlcoholEditor(todayAlcLogs[0])}
              className="px-2.5 h-7 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
            >
              {todayAlcLogs.length > 0 ? "Edit" : "Custom"}
            </button>
            <button
              type="button"
              onClick={handleQuickAddDrink}
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full bg-[#D99B43]/16 text-[#D99B43] text-xs font-semibold border border-[#D99B43]/35 active:scale-[0.95]"
            >
              <Plus size={11} /> 1 Drink
            </button>
          </div>
        </div>
        {showImpact && weekAlcStats.drinks > 0 && (
          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
            Alcohol: {Math.round(weekAlcStats.kcal)} kcal ({weekAlcStats.drinks.toFixed(1).replace(/\.0$/, "")}{" "}
            drinks) — {weekAlcStats.pctDeficit}% of weekly deficit
          </p>
        )}
        {unloggedAlcoholMeal && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#D99B43]/12 border border-[#D99B43]/30 text-[11px]">
            <span className="text-[#303841] dark:text-[#EFE8DD]">
              Logged “{unloggedAlcoholMeal.meal.name}” — also track as a standard drink?
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onSaveAlcoholLog({
                    id: generateUuid(),
                    date: dateStr,
                    drinks: 1,
                    estimatedCalories: DEFAULT_KCAL_PER_DRINK,
                    drinkType: unloggedAlcoholMeal.meal.name,
                    countedInMeal: true,
                  });
                  setDismissedMealAlcIds(p => [...p, unloggedAlcoholMeal.meal.id]);
                }}
                className="px-2.5 py-0.5 rounded-full font-bold bg-[#D99B43] text-white"
              >
                Log 1 Drink
              </button>
              <button
                type="button"
                onClick={() => setDismissedMealAlcIds(p => [...p, unloggedAlcoholMeal.meal.id])}
                className="text-[#5B6570] dark:text-[#9AA5B1]"
                aria-label="Dismiss"
              >
                <X size={11} />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const toggleTag = (tag: string) => {
    setReflTags(prev => (prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]));
  };

  const handleSaveRefl = () => {
    onSaveReflection({
      id: existingRefl?.id ?? `refl-${uid()}`,
      date: dateStr,
      mood: reflMood,
      highlight: reflText.trim(),
      tags: reflTags.length > 0 ? reflTags : undefined,
    });
    setReflSaved(true);
    window.setTimeout(() => setReflSaved(false), 1800);
  };

  const handleSaveQuickWeight = () => {
    if (!onSaveWeightLog) return;
    const num = parseFloat(draftWeightVal);
    if (!Number.isFinite(num) || num <= 0) return;
    onSaveWeightLog({
      id: `wt-${uid()}`,
      date: draftWeightDate,
      weight: Number(num.toFixed(1)),
      unit: "lbs",
    });
    setWeightModalOpen(false);
  };

  const dateLabel = isToday(selectedDate)
    ? "Today"
    : `${MF[selectedDate.getMonth()]} ${selectedDate.getDate()}`;

  const SUB_TABS: { id: HealthInternalTab; label: string; icon: React.ElementType; color: string }[] = [
    { id: "overview",   label: "Overview",     icon: Heart,    color: "#3B6FD8" },
    { id: "workouts",   label: "Workouts",     icon: Dumbbell, color: "#3B6FD8" },
    { id: "nutrition",  label: "Nutrition",    icon: Utensils, color: "#5B8DEF" },
    { id: "sleep_mind", label: "Sleep & Mind", icon: Moon,     color: "#7B6D8D" },
  ];

  const macroRow = (label: string, val: number, target: number, color: string) => {
    const pct = target > 0 ? Math.min(100, Math.round((val / target) * 100)) : 0;
    return (
      <div key={label} className="space-y-1">
        <div className="flex items-center justify-between text-xs tabular-nums">
          <span className="font-semibold uppercase tracking-wider text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">
            {label}
          </span>
          <span className="text-[#303841] dark:text-[#EFE8DD] font-medium">
            {Math.round(val)}g <span className="text-[#5B6570] dark:text-[#9AA5B1]">/ {target}g</span>
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${pct}%`, backgroundColor: color, minWidth: pct > 0 ? 4 : 0 }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header + Sub-tab Switcher */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-3 flex-shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Health
          </p>
          <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
            Your Health
          </h1>
        </div>

        <div className="inline-flex max-w-full overflow-x-auto rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)] gap-0.5" style={{ scrollbarWidth: "none" }}>
          {SUB_TABS.map(st => {
            const Icon = st.icon;
            const active = tab === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setTab(st.id)}
                className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full font-semibold text-xs transition-all duration-150 active:scale-[0.97] whitespace-nowrap flex-shrink-0 ${
                  active
                    ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                    : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                }`}
              >
                <Icon
                  size={13}
                  strokeWidth={1.8}
                  style={active ? { color: st.color } : undefined}
                />
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Date Bar (shown on Overview and Sleep & Mind) */}
      {(tab === "overview" || tab === "sleep_mind") && (
        <div className="px-4 md:px-2 pb-3 flex-shrink-0 flex items-center justify-between border-b border-[var(--divider)]">
          <div className="inline-flex items-center gap-1 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] px-1 py-0.5">
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, -1))}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              aria-label="Previous day"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="text-xs font-semibold px-2.5 text-[#303841] dark:text-[#EFE8DD] tabular-nums min-w-[78px] text-center">
              {dateLabel}
            </span>
            <button
              type="button"
              onClick={() => setSelectedDate(addDays(selectedDate, 1))}
              className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              aria-label="Next day"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {!isToday(selectedDate) && (
            <button
              type="button"
              onClick={() => {
                const t = new Date();
                t.setHours(0, 0, 0, 0);
                setSelectedDate(t);
              }}
              className="text-xs font-semibold text-[#76ABAE] hover:underline"
            >
              Jump to Today
            </button>
          )}
        </div>
      )}

      {/* Content */}
      <div key={tab} className="flex-1 overflow-hidden animate-view-fade flex flex-col">
        {tab === "overview" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-2 py-5 space-y-4" style={{ scrollbarWidth: "none" }}>
            {renderAdaptiveBanner()}
            {renderFoodBudgetStrip()}
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--divider)] border-b border-[var(--divider)]">
              {/* Nutrition & Energy */}
              <div className="pb-5 md:pb-6 md:pr-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Utensils size={14} className="text-[var(--accent-tint-fg)]" />
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      Nutrition &amp; Energy
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab("nutrition")}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#76ABAE] hover:underline"
                  >
                    Open Log <ArrowRight size={12} />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[var(--divider)] tabular-nums">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Consumed</p>
                    <p className="text-lg font-bold text-[var(--accent-tint-fg)]">{Math.round(totCal)}</p>
                    {alcoholCalToday > 0 && (
                      <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">
                        incl. {alcoholCalToday} kcal alc
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Burned</p>
                    <p className="text-lg font-bold text-[#76ABAE]">{burnedCal > 0 ? `-${burnedCal}` : "0"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Net</p>
                    <p className="text-lg font-bold text-[#303841] dark:text-[#EFE8DD]">{Math.round(netCal)}</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {macroRow("Protein", totPro, nutritionGoals.protein, "#5B8DEF")}
                  {macroRow("Carbs", totCarb, nutritionGoals.carbs, "#D99B43")}
                  {macroRow("Fat", totFat, nutritionGoals.fat, "#76ABAE")}
                </div>

                {onUpdateHydration && (
                  <div className="pt-3 border-t border-[var(--divider)] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <Droplets size={14} className="text-[#76ABAE]" />
                        <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                          {hydrationToday} / {hydrationGoal} cups
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateHydration(dateStr, Math.max(0, hydrationToday - 1), hydrationGoal)
                          }
                          className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-[0.95]"
                          aria-label="Remove water cup"
                        >
                          <Minus size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateHydration(dateStr, hydrationToday + 1, hydrationGoal)
                          }
                          className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full bg-[#76ABAE]/15 text-[#76ABAE] text-xs font-semibold border border-[#76ABAE]/30 active:scale-[0.95]"
                        >
                          <Plus size={11} /> 1 cup
                        </button>
                      </div>
                    </div>
                    {renderAlcoholRow(false)}
                  </div>
                )}
              </div>

              {/* Sleep, Mood & Body Weight */}
              <div className="pt-5 md:pt-0 md:pl-6 divide-y divide-[var(--divider)]">
                {/* Sleep & Recovery */}
                <div className="pb-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Moon size={14} className="text-[#7B6D8D]" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                        Sleep &amp; Recovery
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab("sleep_mind")}
                      className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#7B6D8D]"
                    >
                      {sleepOnDate ? "Edit Sleep" : "Log Sleep"}
                    </button>
                  </div>
                  {latestSleep ? (
                    <div className="flex items-baseline gap-3">
                      <span className="text-2xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                        {latestSleep.hours}h
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#7B6D8D]/15 text-[#7B6D8D]">
                        {SLEEP_QUALITY_LABELS[latestSleep.quality]} ({latestSleep.quality}/5)
                      </span>
                      {!sleepOnDate && (
                        <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                          Last logged {latestSleep.date}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      No sleep logged yet. Track hours and quality to see recovery correlations.
                    </p>
                  )}
                </div>

                {/* Mental Health & Mood */}
                <div className="py-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Smile size={14} className="text-[#76ABAE]" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                        Mental Health &amp; Mood
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab("sleep_mind")}
                      className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
                    >
                      {existingRefl ? "Edit Check-In" : "Check In"}
                    </button>
                  </div>
                  {existingRefl ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="text-xs font-bold px-2.5 py-0.5 rounded-full"
                          style={{
                            color: MOOD_META[existingRefl.mood].color,
                            backgroundColor: MOOD_META[existingRefl.mood].bg,
                          }}
                        >
                          {MOOD_META[existingRefl.mood].label} ({existingRefl.mood}/5)
                        </span>
                        {existingRefl.tags?.map(tag => (
                          <span
                            key={tag}
                            className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      {existingRefl.highlight && (
                        <p className="text-xs text-[#303841] dark:text-[#EFE8DD] line-clamp-2">
                          “{existingRefl.highlight}”
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      Take 15 seconds to rate your mood and jot down one highlight for {dateLabel.toLowerCase()}.
                    </p>
                  )}
                </div>

                {/* Body Weight */}
                <div className="pt-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Scale size={14} className="text-[#D99B43]" />
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                        Body Weight
                      </p>
                    </div>
                    {onSaveWeightLog && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftWeightDate(dateStr);
                          setDraftWeightVal(
                            latestWeight ? String(latestWeight.weight) : bodyWeightLbs ? String(bodyWeightLbs) : ""
                          );
                          setWeightModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#D99B43]"
                      >
                        <Plus size={11} /> Log Weight
                      </button>
                    )}
                  </div>
                  {latestWeight ? (
                    <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
                      <span className="text-2xl font-bold text-[#303841] dark:text-[#EFE8DD]">
                        {latestWeight.weight} <span className="text-sm font-medium text-[#5B6570] dark:text-[#9AA5B1]">lbs</span>
                      </span>
                      <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                        7-day avg {latestWeight.ma7.toFixed(1)} lbs
                      </span>
                      {weightDelta !== null && weightDelta !== 0 && (
                        <span
                          className="text-xs font-semibold"
                          style={{ color: weightDelta < 0 ? "#76ABAE" : "#5B8DEF" }}
                        >
                          {weightDelta > 0 ? `+${weightDelta}` : weightDelta} lbs vs 7d ago
                        </span>
                      )}
                      {(() => {
                        const eta = getWeightGoalETA(weightLogs, bodyProfile);
                        if (!eta) return null;
                        return (
                          <span
                            className={`text-xs w-full ${
                              eta.status === "reached"
                                ? "font-semibold text-[#76ABAE]"
                                : eta.status === "off_pace"
                                ? "text-[#D99B43]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {eta.label}
                          </span>
                        );
                      })()}
                    </div>
                  ) : (
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      No weigh-ins logged yet. Track body weight to unlock moving average trends.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "workouts" && (
          <div className="flex-1 overflow-hidden">
            {workoutsContent}
          </div>
        )}

        {tab === "nutrition" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-2 py-4 space-y-4" style={{ scrollbarWidth: "none" }}>
            {renderAdaptiveBanner()}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Main Column: Meal Logs & Food Library */}
              <div className="lg:col-span-8 min-w-0">
                <NutritionView {...props} embedded />
              </div>

              {/* Right Sticky Summary Column */}
              <aside className="lg:col-span-4 lg:sticky lg:top-6 self-start space-y-5 lg:border-l lg:border-[var(--divider)] lg:pl-7">
                {/* Net Calories Summary */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Daily Summary · {dateLabel}
                  </p>
                  <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[var(--divider)] tabular-nums">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Consumed</p>
                      <p className="text-lg font-bold text-[var(--accent-tint-fg)]">{Math.round(totCal)}</p>
                      {alcoholCalToday > 0 && (
                        <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">
                          incl. {alcoholCalToday} kcal alc
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Burned</p>
                      <p className="text-lg font-bold text-[#76ABAE]">{burnedCal > 0 ? `-${burnedCal}` : "0"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Net</p>
                      <p className="text-lg font-bold text-[#303841] dark:text-[#EFE8DD]">{Math.round(netCal)}</p>
                    </div>
                  </div>
                  <div className="space-y-2.5">
                    {macroRow("Protein", totPro, nutritionGoals.protein, "#5B8DEF")}
                    {macroRow("Carbs", totCarb, nutritionGoals.carbs, "#D99B43")}
                    {macroRow("Fat", totFat, nutritionGoals.fat, "#76ABAE")}
                  </div>
                </div>

                {/* Water Quick-Tap */}
                {onUpdateHydration && (
                  <div className="pt-4 border-t border-[var(--divider)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <Droplets size={14} className="text-[#76ABAE]" />
                      <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                        {hydrationToday} / {hydrationGoal} cups
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateHydration(dateStr, Math.max(0, hydrationToday - 1), hydrationGoal)
                        }
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-[0.95]"
                        aria-label="Remove water cup"
                      >
                        <Minus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateHydration(dateStr, hydrationToday + 1, hydrationGoal)
                        }
                        className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full bg-[#76ABAE]/15 text-[#76ABAE] text-xs font-semibold border border-[#76ABAE]/30 active:scale-[0.95]"
                      >
                        <Plus size={11} /> 1 cup
                      </button>
                    </div>
                  </div>
                )}

                {/* Alcohol Quick-Tap & Weekly Impact */}
                <div className="pt-4 border-t border-[var(--divider)]">
                  {renderAlcoholRow(true)}
                </div>

                {/* Body Weight Quick Log */}
                {onSaveWeightLog && (
                  <div className="pt-4 border-t border-[var(--divider)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs tabular-nums">
                      <Scale size={14} className="text-[#D99B43]" />
                      <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                        {latestWeight ? `${latestWeight.weight} lbs` : "No weigh-in"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftWeightDate(dateStr);
                        setDraftWeightVal(
                          latestWeight ? String(latestWeight.weight) : bodyWeightLbs ? String(bodyWeightLbs) : ""
                        );
                        setWeightModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#D99B43]"
                    >
                      <Plus size={11} /> Log Weight
                    </button>
                  </div>
                )}

                {/* Food Budget Remaining */}
                {renderFoodBudgetStrip()}

                {/* Collapsible Body Profile & TDEE Engine */}
                {onChangeBodyProfile && (
                  <BodyProfilePanel
                    profile={bodyProfile}
                    onChangeProfile={onChangeBodyProfile}
                    weightLogs={weightLogs}
                    fallbackWeightLbs={bodyWeightLbs}
                    nutritionGoals={nutritionGoals}
                    onApplyToMacroGoals={props.onUpdateNutritionGoals}
                  />
                )}
              </aside>
            </div>
          </div>
        )}

        {tab === "sleep_mind" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-2 py-4 space-y-6" style={{ scrollbarWidth: "none" }}>
            {/* Sleep Section */}
            <div className="-mt-4">
              <SleepSection sleepLogs={sleepLogs} onSaveSleepLog={onSaveSleepLog} />
            </div>

            {/* Mental Health & Daily Reflection */}
            <section className="pt-5 border-t border-[var(--divider)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Smile size={15} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Mental Health &amp; Daily Reflection · {dateLabel}
                  </p>
                </div>
              </div>

              {/* 1–5 Mood Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                  How are you feeling today?
                </p>
                <div className="flex flex-wrap gap-2">
                  {([1, 2, 3, 4, 5] as const).map(m => {
                    const meta = MOOD_META[m];
                    const active = reflMood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setReflMood(m)}
                        className={`px-3.5 py-2 rounded-full text-xs font-semibold border transition-all duration-150 active:scale-[0.97] ${
                          active
                            ? "border-transparent"
                            : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                        }`}
                        style={active ? { backgroundColor: meta.bg, color: meta.color, borderColor: meta.color } : undefined}
                      >
                        {m} · {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Tags */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Tags (optional)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_TAGS.map(tag => {
                    const selected = reflTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleTag(tag)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                          selected
                            ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                            : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reflection Text Input + Save */}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="One highlight, win, or takeaway from today..."
                  value={reflText}
                  onChange={e => setReflText(e.target.value)}
                  className="flex-1 rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60"
                />
                <button
                  type="button"
                  onClick={handleSaveRefl}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white transition-all active:scale-[0.97]"
                >
                  {reflSaved ? <><Check size={13} /> Saved</> : "Save Check-In"}
                </button>
              </div>

              {/* 14-Day Mood Trend Strip */}
              <div className="pt-4 border-t border-[var(--divider)] space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  14-Day Mood Trend
                </p>
                <div className="grid grid-cols-14 gap-1 sm:gap-1.5 items-end">
                  {last14Days.map(day => {
                    const key = dKey(day);
                    const entry = reflByDate.get(key);
                    const heightPct = entry ? (entry.mood / 5) * 100 : 12;
                    const color = entry ? MOOD_META[entry.mood].color : "rgba(120,120,120,0.18)";
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setSelectedDate(day)}
                        title={entry ? `${key}: ${MOOD_META[entry.mood].label} (${entry.mood}/5)` : `${key}: No check-in`}
                        className="flex flex-col items-center gap-1 group"
                      >
                        <div className="w-full h-12 flex items-end justify-center">
                          <div
                            className="w-full max-w-[18px] rounded-t-md transition-all duration-300"
                            style={{ height: `${heightPct}%`, backgroundColor: color }}
                          />
                        </div>
                        <span
                          className={`text-[9px] tabular-nums ${
                            key === dateStr
                              ? "font-bold text-[#303841] dark:text-[#EFE8DD]"
                              : "text-[#5B6570] dark:text-[#9AA5B1]"
                          }`}
                        >
                          {day.getDate()}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent Reflections List */}
              {recentReflections.length > 0 && (
                <div className="pt-4 border-t border-[var(--divider)] space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Recent Reflections &amp; Mood Log
                  </p>
                  <div className="divide-y divide-[var(--divider)]">
                    {recentReflections.map(r => (
                      <div key={r.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                              {r.date}
                            </span>
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                              style={{
                                color: MOOD_META[r.mood].color,
                                backgroundColor: MOOD_META[r.mood].bg,
                              }}
                            >
                              {MOOD_META[r.mood].label} ({r.mood}/5)
                            </span>
                            {r.tags?.map(tag => (
                              <span
                                key={tag}
                                className="text-[10px] px-1.5 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                          {r.highlight && (
                            <p className="text-xs text-[#303841] dark:text-[#EFE8DD]">
                              {r.highlight}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "insights" && (
          <div className="flex-1 overflow-y-auto px-4 md:px-2 py-4 space-y-6" style={{ scrollbarWidth: "none" }}>
            {renderAdaptiveBanner()}
            {/* Sleep & Mood Summary Section */}
            <section className="space-y-4 pb-6 border-b border-[var(--divider)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Moon size={15} className="text-[#7B6D8D]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Sleep &amp; Mood Summary
                  </p>
                </div>
                <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                  {(["7d", "30d"] as const).map(r => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setMindRange(r)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                        mindRange === r
                          ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                          : "text-[#5B6570] dark:text-[#9AA5B1]"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-[var(--divider)] tabular-nums">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Avg Sleep
                  </p>
                  <p className="text-xl font-bold text-[#7B6D8D]">
                    {sleepInsights.avgHours !== null ? `${sleepInsights.avgHours}h` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Hit {TARGET_SLEEP_HOURS}h Target
                  </p>
                  <p className="text-xl font-bold text-[#303841] dark:text-[#EFE8DD]">
                    {sleepInsights.count > 0 ? `${sleepInsights.hitPct}%` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Avg Mood
                  </p>
                  <p className="text-xl font-bold text-[#76ABAE]">
                    {moodInsights.avg !== null ? `${moodInsights.avg}/5` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Check-Ins
                  </p>
                  <p className="text-xl font-bold text-[#303841] dark:text-[#EFE8DD]">
                    {moodInsights.count}
                  </p>
                </div>
              </div>

              {/* Mood Distribution */}
              {moodInsights.count > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Mood Distribution ({mindRange})
                  </p>
                  <div className="space-y-1.5">
                    {([5, 4, 3, 2, 1] as const).map(m => {
                      const count = moodInsights.dist[m];
                      const pct = Math.round((count / moodInsights.count) * 100);
                      return (
                        <div key={m} className="flex items-center gap-2.5 text-xs tabular-nums">
                          <span className="w-16 text-[#5B6570] dark:text-[#9AA5B1] font-medium">
                            {MOOD_META[m].label}
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, backgroundColor: MOOD_META[m].color }}
                            />
                          </div>
                          <span className="w-10 text-right font-semibold text-[#303841] dark:text-[#EFE8DD]">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cross-domain Health Correlations */}
              {healthTrends.length > 0 && (
                <div className="pt-3 border-t border-[var(--divider)] space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Health Correlations
                  </p>
                  <div className="divide-y divide-[var(--divider)]">
                    {healthTrends.map(t => (
                      <div key={t.id} className="py-2 space-y-0.5">
                        <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                          {t.title}
                        </p>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                          {t.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Full Nutrition & Body Weight Insights */}
            <NutritionInsightsView
              calMeals={calMeals}
              calWorkouts={calWorkouts}
              calEvents={calEvents}
              calTasks={calTasks}
              goals={nutritionGoals}
              bodyWeightLbs={bodyWeightLbs}
              weightLogs={weightLogs}
              alcoholLogs={alcoholLogs}
            />
          </div>
        )}
      </div>

      {/* Alcohol Log Edit Modal */}
      {alcoholModalOpen && (
        <ModalPortal onClose={() => setAlcoholModalOpen(false)}>
          <div
            className="w-full max-w-sm rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] p-5 space-y-4 shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">
                {editingAlcoholId ? "Edit Drink Log" : "Log Drinks"}
              </h3>
              <button
                type="button"
                onClick={() => setAlcoholModalOpen(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
                  Standard Drinks (0.5 steps)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.max(0.5, Number((draftDrinks - 0.5).toFixed(1)));
                      setDraftDrinks(next);
                      setDraftDrinkKcal(Math.round(next * DEFAULT_KCAL_PER_DRINK));
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="flex-1 text-center text-xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                    {draftDrinks}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = Number((draftDrinks + 0.5).toFixed(1));
                      setDraftDrinks(next);
                      setDraftDrinkKcal(Math.round(next * DEFAULT_KCAL_PER_DRINK));
                    }}
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
                  Estimated Calories
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={draftDrinkKcal}
                  onChange={e => setDraftDrinkKcal(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl px-3.5 py-2 text-sm tabular-nums outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
                  Drink Type (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. IPA, Wine, Seltzer"
                  value={draftDrinkType}
                  onChange={e => setDraftDrinkType(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2 text-sm outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {editingAlcoholId && onDeleteAlcoholLog ? (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteAlcoholLog(editingAlcoholId);
                    setAlcoholModalOpen(false);
                  }}
                  className="px-3 py-2 rounded-full text-xs font-semibold text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)]"
                >
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAlcoholModalOpen(false)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveAlcoholDraft}
                  className="px-5 py-2 rounded-full text-xs font-bold bg-[#D99B43] text-white"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* Quick Log Weight Modal */}
      {weightModalOpen && (
        <ModalPortal onClose={() => setWeightModalOpen(false)}>
          <div
            className="w-full max-w-sm rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] p-5 space-y-4 shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">
                Log Body Weight
              </h3>
              <button
                type="button"
                onClick={() => setWeightModalOpen(false)}
                className="w-7 h-7 rounded-full flex items-center justify-center text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
                  Date
                </label>
                <CustomDatePicker value={draftWeightDate} onChange={setDraftWeightDate} />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block mb-1">
                  Weight (lbs)
                </label>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 175.4"
                  value={draftWeightVal}
                  onChange={e => setDraftWeightVal(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  autoFocus
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWeightModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveQuickWeight}
                className="px-5 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white"
              >
                Save Weight
              </button>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
