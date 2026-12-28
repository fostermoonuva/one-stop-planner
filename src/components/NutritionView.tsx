import { useState, useMemo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus,
  Target,
  Trash2,
  Search,
  BookmarkPlus,
  BookmarkCheck,
  Utensils,
  BookOpen,
  Droplets,
  Scale,
  Minus,
  X,
} from "lucide-react";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { DEFAULT_HYDRATION_GOAL_CUPS, type HydrationLog, type WeightLog } from "../lib/healthTypes";
import { getDailyNutritionTotals, type AlcoholLog } from "../lib/nutritionEngine";
import { getDefaultMealTypeByTime } from "../lib/formatters";
import type { CalEvent, CalMeal, CalTask, CalWorkout, MealType } from "../app/App";
import { addDays, dKey, isToday, nowHHMM, uid, MF } from "../app/App";
import {
  type FoodItem,
  type FoodCategory,
  type NutritionGoals,
  type SavedMeal,
  type SavedMealItem,
  COMMON_FOODS,
  FOOD_CATEGORIES,
  scaleMacros,
} from "../data/commonFoods";
import { MacroGoalsModal } from "./MacroGoalsModal";
import { AddFoodModal } from "./AddFoodModal";
import { NutritionInsightsView } from "./NutritionInsightsView";
import { resolveWorkoutCalories } from "../lib/calorieEstimator";

type NutritionInternalTab = "daily_log" | "library" | "insights";
type LibrarySection = "common" | "my_foods" | "saved_meals";

export interface NutritionViewProps {
  selectedDate: Date;
  setSelectedDate: (d: Date) => void;
  calMeals: CalMeal[];
  nutritionGoals: NutritionGoals;
  onUpdateNutritionGoals: (g: NutritionGoals) => void;
  userFoods: FoodItem[];
  onAddUserFood: (f: FoodItem) => void;
  onDeleteUserFood: (id: string) => void;
  savedMeals: SavedMeal[];
  onAddSavedMeal: (m: SavedMeal) => void;
  onDeleteSavedMeal: (id: string) => void;
  onAddMeals: (entries: CalMeal[]) => void;
  onUpdateMeal: (m: CalMeal) => void;
  onDeleteMeal: (id: string) => void;
  onDetail: (kind: "meal", id: string) => void;
  calWorkouts: CalWorkout[];
  calEvents: CalEvent[];
  calTasks: CalTask[];
  bodyWeightLbs?: number;
  weightLogs?: WeightLog[];
  onSaveWeightLog?: (log: WeightLog) => void;
  hydrationLogs?: HydrationLog[];
  onUpdateHydration?: (dateStr: string, cups: number, goalCups: number) => void;
  alcoholLogs?: AlcoholLog[];
  onSaveAlcoholLog?: (log: AlcoholLog) => void;
  embedded?: boolean;
}

const MEAL_SECTIONS: { id: MealType; label: string; icon: string }[] = [
  { id: "breakfast", label: "Breakfast", icon: "🌅" },
  { id: "lunch",     label: "Lunch",     icon: "🌤" },
  { id: "dinner",    label: "Dinner",    icon: "🌙" },
  { id: "snack",     label: "Snacks",    icon: "🍎" },
];

export function NutritionView({
  selectedDate,
  setSelectedDate,
  calMeals,
  nutritionGoals,
  onUpdateNutritionGoals,
  userFoods,
  onAddUserFood,
  onDeleteUserFood,
  savedMeals,
  onAddSavedMeal,
  onDeleteSavedMeal,
  onAddMeals,
  onUpdateMeal,
  onDeleteMeal,
  onDetail,
  calWorkouts,
  calEvents,
  calTasks,
  bodyWeightLbs,
  weightLogs = [],
  onSaveWeightLog,
  hydrationLogs = [],
  onUpdateHydration,
  alcoholLogs = [],
  onSaveAlcoholLog,
  embedded = false,
}: NutritionViewProps) {
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [draftWeightDate, setDraftWeightDate] = useState(() => dKey(selectedDate));
  const [draftWeightVal, setDraftWeightVal] = useState("");
  const [draftWeightUnit, setDraftWeightUnit] = useState<"lbs" | "kg">("lbs");
  const [subTab, setSubTab] = useState<NutritionInternalTab>("daily_log");
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [addModalSlot, setAddModalSlot] = useState<MealType | null>(null);

  // Collapsible sections state
  const [collapsed, setCollapsed] = useState<Record<MealType, boolean>>({
    breakfast: false,
    lunch: false,
    dinner: false,
    snack: false,
  });

  // Save-as-Meal prompt per meal section
  const [savingSlot, setSavingSlot] = useState<MealType | null>(null);
  const [savingMealName, setSavingMealName] = useState("");

  // Food Library tab state
  const [librarySection, setLibrarySection] = useState<LibrarySection>("common");
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryCategory, setLibraryCategory] = useState<FoodCategory | "All">("All");

  // Saved Meal Builder inside Food Library
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderName, setBuilderName] = useState("");
  const [builderSearch, setBuilderSearch] = useState("");
  const [builderItems, setBuilderItems] = useState<SavedMealItem[]>([]);

  const dateKey = dKey(selectedDate);
  const todaysMeals = calMeals.filter(m => m.date === dateKey);
  const dayNutrition = getDailyNutritionTotals(dateKey, calMeals, alcoholLogs);
  const totCal  = dayNutrition.totalConsumedCalories;
  const alcoholCalToday = dayNutrition.alcoholCalories;
  const totPro  = dayNutrition.protein;
  const totCarb = dayNutrition.carbs;
  const totFat  = dayNutrition.fat;

  // Sum workout calories burned on selectedDate
  const todaysWorkouts = calWorkouts.filter(w => w.date === dateKey);
  const burnSummary = todaysWorkouts.reduce(
    (acc, w) => {
      const resolved = resolveWorkoutCalories(w, bodyWeightLbs);
      return {
        total: acc.total + resolved.calories,
        hasEstimated: acc.hasEstimated || !resolved.isManual,
      };
    },
    { total: 0, hasEstimated: false }
  );
  const burnedCal = burnSummary.total;
  const netCal = totCal - burnedCal;
  const countBurnTowardGoal = nutritionGoals.countWorkoutBurnTowardGoal !== false;
  const calRemaining = nutritionGoals.calories - (countBurnTowardGoal ? netCal : totCal);

  // Hydration & Body Weight state for selectedDate
  const hydrationGoal = nutritionGoals.hydrationGoalCups ?? DEFAULT_HYDRATION_GOAL_CUPS;
  const currentHydration = hydrationLogs.find(h => h.date === dateKey);
  const waterCups = currentHydration?.cups ?? 0;
  const waterPct = hydrationGoal > 0 ? Math.min(100, Math.round((waterCups / hydrationGoal) * 100)) : 0;

  const latestWeightLog = useMemo(() => {
    if (weightLogs.length === 0) return null;
    return [...weightLogs].sort((a, b) => b.date.localeCompare(a.date))[0];
  }, [weightLogs]);

  const openWeightModal = () => {
    setDraftWeightDate(dateKey);
    setDraftWeightVal(latestWeightLog ? String(latestWeightLog.weight) : bodyWeightLbs ? String(bodyWeightLbs) : "");
    setDraftWeightUnit(latestWeightLog?.unit ?? "lbs");
    setWeightModalOpen(true);
  };

  const submitWeightLog = () => {
    if (!onSaveWeightLog) return;
    const num = Number(draftWeightVal);
    if (!Number.isFinite(num) || num <= 0) return;
    const existing = weightLogs.find(w => w.date === draftWeightDate);
    onSaveWeightLog({
      id: existing?.id ?? `weight-${uid()}`,
      date: draftWeightDate,
      weight: Number(num.toFixed(1)),
      unit: draftWeightUnit,
    });
    setWeightModalOpen(false);
  };

  const allLibraryFoods = useMemo(() => [...userFoods, ...COMMON_FOODS], [userFoods]);
  const filteredLibraryFoods = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    const base = librarySection === "my_foods" ? userFoods : allLibraryFoods;
    return base.filter(item => {
      if (libraryCategory !== "All" && item.category !== libraryCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allLibraryFoods, userFoods, librarySection, libraryCategory, librarySearch]);

  const builderCandidates = useMemo(() => {
    const q = builderSearch.trim().toLowerCase();
    if (!q) return allLibraryFoods.slice(0, 8);
    return allLibraryFoods.filter(f => f.name.toLowerCase().includes(q)).slice(0, 10);
  }, [allLibraryFoods, builderSearch]);

  const adjustLoggedServings = (meal: CalMeal, nextServings: number) => {
    const safeServings = Math.max(0.25, Math.round(nextServings * 4) / 4);
    const oldServings = meal.servings && meal.servings > 0 ? meal.servings : 1;
    const baseCal = meal.baseCalories ?? Math.round(meal.calories / oldServings);
    const basePro = meal.baseProtein ?? Math.round(meal.protein / oldServings);
    const baseCarb = meal.baseCarbs ?? Math.round(meal.carbs / oldServings);
    const baseFat = meal.baseFat ?? Math.round(meal.fat / oldServings);

    const scaled = scaleMacros(
      { calories: baseCal, protein: basePro, carbs: baseCarb, fat: baseFat },
      safeServings
    );
    onUpdateMeal({
      ...meal,
      servings: safeServings,
      baseCalories: baseCal,
      baseProtein: basePro,
      baseCarbs: baseCarb,
      baseFat: baseFat,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      description: meal.servingUnit ? `${safeServings} × ${meal.servingUnit}` : meal.description,
    });
  };

  const handleSaveSlotAsMeal = (slot: MealType) => {
    const slotEntries = todaysMeals.filter(m => m.mealType === slot);
    if (slotEntries.length === 0) return;
    const finalName =
      savingMealName.trim() ||
      `Go-To ${slot.charAt(0).toUpperCase() + slot.slice(1)}`;
    const items: SavedMealItem[] = slotEntries.map(m => {
      const s = m.servings && m.servings > 0 ? m.servings : 1;
      return {
        foodId: m.foodId,
        name: m.name,
        servingUnit: m.servingUnit || "1 serving",
        servings: s,
        baseCalories: m.baseCalories ?? Math.round(m.calories / s),
        baseProtein: m.baseProtein ?? Math.round(m.protein / s),
        baseCarbs: m.baseCarbs ?? Math.round(m.carbs / s),
        baseFat: m.baseFat ?? Math.round(m.fat / s),
      };
    });
    onAddSavedMeal({
      id: `saved-meal-${uid()}`,
      name: finalName,
      items,
      createdAt: new Date().toISOString(),
    });
    setSavingSlot(null);
    setSavingMealName("");
  };

  const quickLogFoodToSelectedDate = (food: FoodItem, slot: MealType = "snack") => {
    onAddMeals([
      {
        id: uid(),
        foodId: food.id,
        name: food.name,
        description: food.servingUnit,
        mealType: slot,
        date: dateKey,
        time: nowHHMM(),
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        servings: 1,
        servingUnit: food.servingUnit,
        baseCalories: food.calories,
        baseProtein: food.protein,
        baseCarbs: food.carbs,
        baseFat: food.fat,
      },
    ]);
    setSubTab("daily_log");
  };

  const quickLogSavedMealToSelectedDate = (meal: SavedMeal, slot: MealType = "lunch") => {
    const entries: CalMeal[] = meal.items.map(it => {
      const s = scaleMacros(
        {
          calories: it.baseCalories,
          protein: it.baseProtein,
          carbs: it.baseCarbs,
          fat: it.baseFat,
        },
        it.servings
      );
      return {
        id: uid(),
        foodId: it.foodId,
        savedMealId: meal.id,
        name: it.name,
        description: `${it.servings} × ${it.servingUnit} (${meal.name})`,
        mealType: slot,
        date: dateKey,
        time: nowHHMM(),
        calories: s.calories,
        protein: s.protein,
        carbs: s.carbs,
        fat: s.fat,
        servings: it.servings,
        servingUnit: it.servingUnit,
        baseCalories: it.baseCalories,
        baseProtein: it.baseProtein,
        baseCarbs: it.baseCarbs,
        baseFat: it.baseFat,
      };
    });
    if (entries.length > 0) {
      onAddMeals(entries);
      setSubTab("daily_log");
    }
  };

  const handleSaveBuilderMeal = () => {
    if (!builderName.trim() || builderItems.length === 0) return;
    onAddSavedMeal({
      id: `saved-meal-${uid()}`,
      name: builderName.trim(),
      items: builderItems,
      createdAt: new Date().toISOString(),
    });
    setBuilderName("");
    setBuilderItems([]);
    setBuilderOpen(false);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Nutrition Header ── */}
      <div className={`px-4 md:px-2 ${embedded ? "pt-1 pb-3" : "pt-6 md:pt-2 pb-4"} flex-shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)]`}>
        {!embedded && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Nutrition</p>
            <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">Your Nutrition</h1>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            {(
              [
                { id: "daily_log", label: "Daily Log",    icon: Utensils },
                { id: "library",   label: "Food Library", icon: BookOpen },
              ] as { id: NutritionInternalTab; label: string; icon: React.ElementType }[]
            ).map(tab => {
              const active = subTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-150 active:scale-[0.97] ${
                    active
                      ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                      : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                  }`}
                >
                  <Icon size={14} strokeWidth={1.8} className={active ? "text-[#5B8DEF]" : ""} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGoalsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all"
            >
              <Target size={13} className="text-[#76ABAE]" /> Macro Goals
            </button>
            <button
              type="button"
              onClick={() => setAddModalSlot(getDefaultMealTypeByTime())}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-bold active:scale-[0.97] transition-all"
            >
              <Plus size={13} /> Add Food
            </button>
          </div>
        </div>
      </div>

      {/* ═══ SUB-TAB 1: DAILY LOG ═══ */}
      {subTab === "daily_log" && (
        <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-8 space-y-5" style={{ scrollbarWidth: "none" }}>
          {/* Date Selector */}
          <div className="pt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, -1))}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.96] transition-transform"
                aria-label="Previous day"
              >
                <ChevronLeft size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
                  {isToday(selectedDate)
                    ? "Today"
                    : `${MF[selectedDate.getMonth()].slice(0, 3)} ${selectedDate.getDate()}, ${selectedDate.getFullYear()}`}
                </h2>
                {!isToday(selectedDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = new Date();
                      t.setHours(0, 0, 0, 0);
                      setSelectedDate(t);
                    }}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#76ABAE]/18 text-[#76ABAE]"
                  >
                    Back to Today
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(addDays(selectedDate, 1))}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.96] transition-transform"
                aria-label="Next day"
              >
                <ChevronRight size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            <span className="sr-only" />
          </div>

          {/* Daily Calorie Equation Strip + Comparison Bar */}
          <div className="py-4 border-y border-[var(--divider)] space-y-4">
            <div className="grid grid-cols-3 gap-3 sm:gap-5">
              <div className="space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Consumed
                </p>
                <p className="text-lg sm:text-xl font-bold tabular-nums text-[var(--accent-tint-fg)]">
                  {totCal.toLocaleString()}
                  <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] ml-1">kcal</span>
                </p>
                {alcoholCalToday > 0 && (
                  <p className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                    incl. {alcoholCalToday.toLocaleString()} kcal from alcohol
                  </p>
                )}
              </div>
              <div className="space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Burned
                </p>
                <p className="text-lg sm:text-xl font-bold tabular-nums text-[#76ABAE]">
                  {burnedCal > 0 && burnSummary.hasEstimated ? "~" : ""}
                  {burnedCal.toLocaleString()}
                  <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] ml-1">kcal</span>
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Net Calories
                </p>
                <p className="text-lg sm:text-xl font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                  {netCal.toLocaleString()}
                  <span className="text-[11px] font-medium text-[#5B6570] dark:text-[#9AA5B1] ml-1">net</span>
                </p>
              </div>
            </div>

            {/* Dual-segment Consumed vs. Burned Visual Comparison Bar */}
            {(() => {
              const scaleMax = Math.max(nutritionGoals.calories, totCal, burnedCal, 1);
              const consumedW = Math.min(100, Math.round((totCal / scaleMax) * 100));
              const burnedW = Math.min(100, Math.round((burnedCal / scaleMax) * 100));
              return (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                      Goal: <strong className="text-[#303841] dark:text-[#EFE8DD]">{nutritionGoals.calories.toLocaleString()} kcal</strong>
                      {countBurnTowardGoal ? " (net)" : " (gross)"}
                    </span>
                    <span className="font-semibold" style={{ color: calRemaining >= 0 ? "#76ABAE" : "#3B6FD8" }}>
                      {calRemaining >= 0
                        ? `${calRemaining.toLocaleString()} remaining`
                        : `${Math.abs(calRemaining).toLocaleString()} over`}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${consumedW}%`, backgroundColor: "#3B6FD8" }}
                        title={`Consumed: ${totCal} kcal`}
                      />
                    </div>
                    <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${burnedW}%`, backgroundColor: "#76ABAE" }}
                        title={`Burned: ${burnedCal} kcal`}
                      />
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Macro Progress Bars */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--divider)]">
              {[
                { label: "Protein", val: totPro,  target: nutritionGoals.protein, unit: "g", color: "#5B8DEF" },
                { label: "Carbs",   val: totCarb, target: nutritionGoals.carbs,   unit: "g", color: "#D99B43" },
                { label: "Fat",     val: totFat,  target: nutritionGoals.fat,     unit: "g", color: "#76ABAE" },
              ].map(m => {
                const pct = m.target > 0 ? Math.min(100, Math.round((m.val / m.target) * 100)) : 0;
                return (
                  <div key={m.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs whitespace-nowrap">
                      <span className="font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                        {m.label}
                      </span>
                      <span className="font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                        <span style={{ color: m.color }}>{m.val}</span> / {m.target} {m.unit}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: m.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Hydration Quick-Tap + Body Weight Pill */}
            <div className="pt-3 border-t border-[var(--divider)] flex flex-wrap items-center justify-between gap-3">
              {/* Water Quick-Tap */}
              <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                <Droplets size={15} className="text-[#76ABAE] flex-shrink-0" />
                <div className="flex-1 space-y-1 min-w-[100px]">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      Water: {waterCups} / {hydrationGoal} cups
                    </span>
                    <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                      {waterCups * 8} oz
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#76ABAE] transition-all duration-300"
                      style={{ width: `${waterPct}%` }}
                    />
                  </div>
                </div>
                {onUpdateHydration && (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateHydration(dateKey, Math.max(0, waterCups - 1), hydrationGoal)}
                      aria-label="Remove 1 cup water"
                      className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] active:scale-[0.94]"
                    >
                      <Minus size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateHydration(dateKey, waterCups + 1, hydrationGoal)}
                      aria-label="Add 1 cup water"
                      className="px-2.5 h-7 rounded-full text-[11px] font-bold bg-[#76ABAE]/18 border border-[#76ABAE]/40 text-[#76ABAE] active:scale-[0.94]"
                    >
                      +1 cup
                    </button>
                  </div>
                )}
              </div>

              {/* Body Weight Pill */}
              {onSaveWeightLog && (
                <button
                  type="button"
                  onClick={openWeightModal}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all tabular-nums"
                >
                  <Scale size={13} className="text-[#7B6D8D]" />
                  {latestWeightLog
                    ? `${latestWeightLog.weight} ${latestWeightLog.unit}`
                    : bodyWeightLbs
                    ? `${bodyWeightLbs} lbs`
                    : "Log Weight"}
                  <span className="text-[10px] font-bold text-[#76ABAE]">+ Log</span>
                </button>
              )}
            </div>
          </div>

          {/* 4 Collapsible Meal Sections */}
          <div className="divide-y divide-[var(--divider)]">
            {MEAL_SECTIONS.map(sec => {
              const items = todaysMeals.filter(m => m.mealType === sec.id);
              const subCal = items.reduce((a, m) => a + m.calories, 0);
              const subPro = items.reduce((a, m) => a + m.protein, 0);
              const isCollapsed = collapsed[sec.id];

              return (
                <div key={sec.id} className="py-4 first:pt-1 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed(prev => ({ ...prev, [sec.id]: !prev[sec.id] }))
                      }
                      className="flex items-center gap-2 text-left group"
                    >
                      <ChevronDown
                        size={14}
                        className={`text-[#5B6570] dark:text-[#9AA5B1] transition-transform ${
                          isCollapsed ? "-rotate-90" : ""
                        }`}
                      />
                      <span>{sec.icon}</span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE]">
                        {sec.label}
                      </span>
                      {items.length > 0 && (
                        <span className="text-xs font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                          · <span className="text-[var(--accent-tint-fg)]">{subCal} kcal</span> ·{" "}
                          <span className="text-[#5B8DEF]">{subPro}g P</span>
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-2">
                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSavingSlot(savingSlot === sec.id ? null : sec.id);
                            setSavingMealName(`Go-To ${sec.label}`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] hover:border-[#76ABAE]"
                        >
                          <BookmarkPlus size={11} /> Save as Meal
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setAddModalSlot(sec.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[var(--accent-primary)]"
                      >
                        <Plus size={11} className="text-[var(--accent-tint-fg)]" /> Add
                      </button>
                    </div>
                  </div>

                  {/* Inline Save-as-Meal Prompt */}
                  {savingSlot === sec.id && (
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-[#EFE8DD]/80 dark:bg-[#1B222C] border border-[var(--divider)]">
                      <input
                        value={savingMealName}
                        onChange={e => setSavingMealName(e.target.value)}
                        placeholder="Saved meal name (e.g. Go-To Breakfast)"
                        className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg text-xs border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveSlotAsMeal(sec.id)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#76ABAE] text-[#151B23]"
                      >
                        Save Combo ({items.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavingSlot(null)}
                        className="px-2.5 py-1.5 text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Logged Food Rows */}
                  {!isCollapsed && (
                    <>
                      {items.length > 0 ? (
                        <div className="divide-y divide-[var(--divider)] pl-5">
                          {items.map(m => {
                            const curServings = m.servings && m.servings > 0 ? m.servings : 1;
                            return (
                              <div
                                key={m.id}
                                className="py-2.5 flex flex-wrap items-center justify-between gap-3 group"
                              >
                                <button
                                  type="button"
                                  onClick={() => onDetail("meal", m.id)}
                                  className="flex-1 min-w-[160px] text-left"
                                >
                                  <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] transition-colors truncate">
                                    {m.name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2.5 mt-0.5 text-[11px] tabular-nums">
                                    {m.description && (
                                      <span className="text-[#5B6570] dark:text-[#9AA5B1]">{m.description}</span>
                                    )}
                                    <span className="font-semibold text-[#5B8DEF]">{m.protein}P</span>
                                    <span className="font-semibold text-[#D99B43]">{m.carbs}C</span>
                                    <span className="font-semibold text-[#76ABAE]">{m.fat}F</span>
                                  </div>
                                </button>

                                {/* Servings Multiplier Stepper + Calories + Delete */}
                                <div className="flex items-center gap-2.5 flex-shrink-0">
                                  <div className="inline-flex items-center rounded-full border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[11px] font-semibold tabular-nums">
                                    <button
                                      type="button"
                                      onClick={() => adjustLoggedServings(m, curServings - 0.5)}
                                      className="px-2 py-0.5 text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                                      aria-label="Decrease servings"
                                    >
                                      −
                                    </button>
                                    <span className="px-1.5 text-[#303841] dark:text-[#EFE8DD]">
                                      {curServings}×
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => adjustLoggedServings(m, curServings + 0.5)}
                                      className="px-2 py-0.5 text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                                      aria-label="Increase servings"
                                    >
                                      +
                                    </button>
                                  </div>

                                  <span className="font-bold tabular-nums text-[var(--accent-tint-fg)] text-sm w-12 text-right">
                                    {m.calories}
                                  </span>

                                  <button
                                    type="button"
                                    onClick={() => onDeleteMeal(m.id)}
                                    className="p-1 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)] transition-colors"
                                    aria-label={`Delete ${m.name}`}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="pl-5 text-xs text-[#5B6570]/80 dark:text-[#9AA5B1]/80">
                          Nothing logged yet for {sec.label.toLowerCase()}.
                        </p>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══ SUB-TAB 2: FOOD LIBRARY ═══ */}
      {subTab === "library" && (
        <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-8 space-y-5" style={{ scrollbarWidth: "none" }}>
          <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
              {(
                [
                  { id: "common", label: `Common (${COMMON_FOODS.length})` },
                  { id: "my_foods", label: `My Foods (${userFoods.length})` },
                  { id: "saved_meals", label: `Saved Meals (${savedMeals.length})` },
                ] as { id: LibrarySection; label: string }[]
              ).map(s => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLibrarySection(s.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    librarySection === s.id
                      ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                      : "text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {librarySection === "saved_meals" && (
              <button
                type="button"
                onClick={() => setBuilderOpen(!builderOpen)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#76ABAE] text-[#151B23]"
              >
                <Plus size={13} /> {builderOpen ? "Close Builder" : "New Saved Meal"}
              </button>
            )}
          </div>

          {/* Saved Meals Management & Combo Builder */}
          {librarySection === "saved_meals" ? (
            <div className="space-y-4">
              {builderOpen && (
                <div className="p-4 rounded-2xl border border-[var(--divider)] bg-[#EFE8DD]/70 dark:bg-[#1B222C] space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#76ABAE]">
                    Build Reusable Saved Meal
                  </p>
                  <input
                    value={builderName}
                    onChange={e => setBuilderName(e.target.value)}
                    placeholder="Meal combo name (e.g. Go-To Breakfast)"
                    className="w-full rounded-xl px-3.5 py-2 text-sm border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] outline-none"
                  />

                  {builderItems.length > 0 && (
                    <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                      {builderItems.map((bi, idx) => (
                        <div key={`${bi.name}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">
                            {bi.servings}× {bi.name} ({bi.servingUnit})
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-[var(--accent-tint-fg)]">
                              {Math.round(bi.baseCalories * bi.servings)} cal
                            </span>
                            <button
                              type="button"
                              onClick={() => setBuilderItems(prev => prev.filter((_, i) => i !== idx))}
                              className="text-[var(--accent-tint-fg)]"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <input
                    value={builderSearch}
                    onChange={e => setBuilderSearch(e.target.value)}
                    placeholder="Search foods to include in this meal..."
                    className="w-full rounded-xl px-3.5 py-2 text-xs border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] outline-none"
                  />
                  <div className="max-h-36 overflow-y-auto divide-y divide-[var(--divider)]">
                    {builderCandidates.map(f => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setBuilderItems(prev => [
                            ...prev,
                            {
                              foodId: f.id,
                              name: f.name,
                              servingUnit: f.servingUnit,
                              servings: 1,
                              baseCalories: f.calories,
                              baseProtein: f.protein,
                              baseCarbs: f.carbs,
                              baseFat: f.fat,
                            },
                          ])
                        }
                        className="w-full py-2 flex items-center justify-between text-left text-xs hover:text-[#76ABAE]"
                      >
                        <span className="font-medium text-[#303841] dark:text-[#EFE8DD]">
                          {f.name} ({f.servingUnit})
                        </span>
                        <span className="text-[#76ABAE] font-bold">+ Add</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={!builderName.trim() || builderItems.length === 0}
                    onClick={handleSaveBuilderMeal}
                    className="w-full py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white disabled:opacity-40"
                  >
                    Save Meal Combo ({builderItems.length} items)
                  </button>
                </div>
              )}

              {savedMeals.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  No saved meals yet. Create one above or click "Save as Meal" inside Daily Log.
                </p>
              ) : (
                <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                  {savedMeals.map(meal => {
                    const tot = meal.items.reduce(
                      (a, it) => ({
                        cal: a.cal + Math.round(it.baseCalories * it.servings),
                        pro: a.pro + Math.round(it.baseProtein * it.servings),
                      }),
                      { cal: 0, pro: 0 }
                    );
                    return (
                      <div key={meal.id} className="py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <BookmarkCheck size={14} className="text-[#5B8DEF]" />
                            <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                              {meal.name}
                            </p>
                          </div>
                          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] truncate mt-0.5">
                            {meal.items.map(i => `${i.servings}× ${i.name}`).join(" + ")}
                          </p>
                          <p className="text-xs font-semibold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">
                            {tot.cal} kcal · {tot.pro}g protein
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => quickLogSavedMealToSelectedDate(meal)}
                            className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE]"
                          >
                            + Log
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSavedMeal(meal.id)}
                            className="p-1.5 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                            aria-label={`Delete ${meal.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6570] dark:text-[#9AA5B1]" />
                <input
                  value={librarySearch}
                  onChange={e => setLibrarySearch(e.target.value)}
                  placeholder="Search foods in library..."
                  className="w-full rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD]"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["All", ...FOOD_CATEGORIES] as (FoodCategory | "All")[]).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLibraryCategory(cat)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      libraryCategory === cat
                        ? "bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-tint-fg)]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                {filteredLibraryFoods.map(item => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                        {item.name}
                        {item.isCustom && (
                          <span className="ml-2 text-[10px] font-semibold text-[#76ABAE]">My Food</span>
                        )}
                      </p>
                      <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {item.category} · {item.servingUnit} · <span className="text-[var(--accent-tint-fg)] font-semibold">{item.calories} cal</span> · {item.protein}P · {item.carbs}C · {item.fat}F
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => quickLogFoodToSelectedDate(item)}
                        className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE]"
                      >
                        + Log
                      </button>
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => onDeleteUserFood(item.id)}
                          className="p-1 text-[var(--accent-tint-fg)] hover:text-[var(--accent-tint-fg)]"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {filteredLibraryFoods.length === 0 && (
                  <p className="py-8 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    No foods found.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ SUB-TAB 3: NUTRITION INSIGHTS ═══ */}
      {subTab === "insights" && (
        <NutritionInsightsView
          calMeals={calMeals}
          goals={nutritionGoals}
          calWorkouts={calWorkouts}
          calEvents={calEvents}
          calTasks={calTasks}
          bodyWeightLbs={bodyWeightLbs}
          weightLogs={weightLogs}
          alcoholLogs={alcoholLogs}
        />
      )}

      {/* Body Weight Log Modal */}
      {weightModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center bg-black/50 dark:bg-black/60 backdrop-blur-sm"
          onClick={() => setWeightModalOpen(false)}
        >
          <div
            className="w-full md:max-w-sm rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#303841] dark:text-[#EFE8DD]">
                Log Body Weight
              </h3>
              <button
                type="button"
                onClick={() => setWeightModalOpen(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              >
                <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            <CustomDatePicker label="Date" value={draftWeightDate} onChange={setDraftWeightDate} />

            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Weight
                </p>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 165.4"
                  value={draftWeightVal}
                  onChange={e => setDraftWeightVal(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
                  autoFocus
                />
              </div>
              <div className="flex gap-1 pb-0.5">
                {(["lbs", "kg"] as const).map(u => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setDraftWeightUnit(u)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border ${
                      draftWeightUnit === u
                        ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={submitWeightLog}
              className="w-full py-3 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white font-bold text-sm"
            >
              Save Weight
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {goalsOpen && (
        <MacroGoalsModal
          goals={nutritionGoals}
          onSave={onUpdateNutritionGoals}
          onClose={() => setGoalsOpen(false)}
        />
      )}
      {addModalSlot && (
        <AddFoodModal
          selectedDate={selectedDate}
          initialMealType={addModalSlot}
          calMeals={calMeals}
          userFoods={userFoods}
          savedMeals={savedMeals}
          onAddUserFood={onAddUserFood}
          onAddMeals={onAddMeals}
          onAddSavedMeal={onAddSavedMeal}
          onSaveAlcoholLog={onSaveAlcoholLog}
          onClose={() => setAddModalSlot(null)}
        />
      )}
    </div>
  );
}
