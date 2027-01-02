import { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Search, Plus, Clock, Utensils, BookmarkCheck, Globe, Loader2, Camera, Sparkles, Check, Wine } from "lucide-react";
import { BarcodeScannerModal } from "./BarcodeScannerModal";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { CustomTimePicker } from "./ui/CustomTimePicker";
import type { CalMeal, MealType } from "../app/App";
import { dKey, nowHHMM, uid } from "../app/App";
import { generateUuid } from "../lib/plannerStorage";
import { getDefaultMealTypeByTime } from "../lib/formatters";
import type { AlcoholLog } from "../lib/nutritionEngine";
import {
  type FoodItem,
  type FoodCategory,
  type SavedMeal,
  COMMON_FOODS,
  FOOD_CATEGORIES,
  scaleMacros,
} from "../data/commonFoods";
import {
  searchOnlineFoods,
  parseFoodQuery,
  computeServingMultiplierForUnit,
  type OnlineFoodResult,
  type ParsedFoodUnit,
} from "../lib/foodSearch";

type AddFoodTab = "quick_describe" | "common" | "online" | "recent" | "my_foods" | "saved_meals" | "custom";

interface QuickDescribeItem {
  id: string;
  name: string;
  servingLabel: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  checked: boolean;
  multiplier: number;
  isAlcohol?: boolean;
  standardDrinks?: number;
}

export interface AddFoodModalProps {
  selectedDate: Date;
  initialMealType?: MealType;
  calMeals: CalMeal[];
  userFoods: FoodItem[];
  savedMeals: SavedMeal[];
  nutritionGoals?: { calories: number; protein: number };
  onAddUserFood: (food: FoodItem) => void;
  onAddMeals: (entries: CalMeal[]) => void;
  onAddSavedMeal?: (meal: SavedMeal) => void;
  onSaveAlcoholLog?: (log: AlcoholLog) => void;
  onClose: () => void;
  initialOnlineQuery?: string;
}

const SERVING_PRESETS = [0.5, 1, 1.5, 2];

export function AddFoodModal({
  selectedDate,
  initialMealType,
  calMeals,
  userFoods,
  savedMeals,
  nutritionGoals,
  onAddUserFood,
  onAddMeals,
  onAddSavedMeal,
  onSaveAlcoholLog,
  onClose,
  initialOnlineQuery,
}: AddFoodModalProps) {
  const [tab, setTab] = useState<AddFoodTab>(initialOnlineQuery ? "online" : "common");
  // Quick Describe state
  const [qdDesc, setQdDesc] = useState("");
  const [qdContext, setQdContext] = useState<"home" | "restaurant">("home");
  const [qdPortion, setQdPortion] = useState<"light" | "normal" | "hearty">("normal");
  const [qdLoading, setQdLoading] = useState(false);
  const [qdError, setQdError] = useState<string | null>(null);
  const [qdTitle, setQdTitle] = useState("");
  const [qdAssumptions, setQdAssumptions] = useState("");
  const [qdItems, setQdItems] = useState<QuickDescribeItem[]>([]);
  const [qdLogMode, setQdLogMode] = useState<"individual" | "combined">("individual");
  const [qdSaveMeal, setQdSaveMeal] = useState(true);
  const [qdLogAlcohol, setQdLogAlcohol] = useState(true);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [mealType, setMealType] = useState<MealType>(() => initialMealType ?? getDefaultMealTypeByTime());
  const [date, setDate] = useState(dKey(selectedDate));
  const [time, setTime] = useState(nowHHMM());

  const [search, setSearch] = useState("");
  const [categoryFilter] = useState<FoodCategory | "All">("All");
  const [fitsTodayOnly, setFitsTodayOnly] = useState(false);

  // Remaining macros for today (used by Fits Today filter & guardrail badges)
  const dayMacros = useMemo(() => {
    const todayMeals = calMeals.filter(m => m.date === date);
    const loggedCal = todayMeals.reduce((s, m) => s + (Number(m.calories) || 0), 0);
    const loggedPro = todayMeals.reduce((s, m) => s + (Number(m.protein) || 0), 0);
    const calTarget = nutritionGoals?.calories || 2200;
    const proTarget = nutritionGoals?.protein || 150;
    return {
      remainingCalories: Math.max(0, calTarget - loggedCal),
      remainingProtein: Math.max(0, proTarget - loggedPro),
    };
  }, [calMeals, date, nutritionGoals]);

  // Pending food staged for Servings Multiplier preview
  const [stagedFood, setStagedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState<number>(1);
  const [stagedOnlineSource, setStagedOnlineSource] = useState<OnlineFoodResult | null>(null);
  const [stagedUnit, setStagedUnit] = useState<ParsedFoodUnit>("serving");

  // Online food search state
  const [onlineQuery, setOnlineQuery] = useState(initialOnlineQuery ?? "");
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineResults, setOnlineResults] = useState<OnlineFoodResult[]>([]);
  const [onlineSource, setOnlineSource] = useState<"USDA" | "OpenFoodFacts" | "none">("none");
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineSearchedOnce, setOnlineSearchedOnce] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const parsedOnline = useMemo(() => parseFoodQuery(onlineQuery), [onlineQuery]);

  // Debounced (400ms) online lookup
  useEffect(() => {
    if (tab !== "online") return;
    const clean = parsedOnline.foodQuery.trim();
    if (clean.length < 2) {
      setOnlineResults([]);
      setOnlineSource("none");
      setOnlineError(null);
      setOnlineLoading(false);
      setOnlineSearchedOnce(false);
      return;
    }

    setOnlineLoading(true);
    setOnlineError(null);
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await searchOnlineFoods(onlineQuery, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setOnlineResults(res.results);
        setOnlineSource(res.sourceUsed);
        setOnlineError(res.error ?? null);
        setOnlineSearchedOnce(true);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setOnlineError("Could not reach online nutrition databases. Try Common Foods or Custom Entry.");
        setOnlineResults([]);
        setOnlineSearchedOnce(true);
      } finally {
        if (!ctrl.signal.aborted) setOnlineLoading(false);
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [tab, onlineQuery, parsedOnline.foodQuery]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const stageOnlineFood = (result: OnlineFoodResult) => {
    const unitLabel = `${result.servingSize} ${result.servingUnit}`;
    const asFoodItem: FoodItem = {
      id: `user-${result.id}`,
      name: result.brand ? `${result.name} (${result.brand})` : result.name,
      category: "Snacks & Drinks",
      servingUnit: unitLabel,
      calories: result.calories,
      protein: result.protein,
      carbs: result.carbs,
      fat: result.fat,
      isCustom: true,
    };
    const initialQty = parsedOnline.hasExplicitQuantity ? parsedOnline.quantity : 1;
    const initialUnit = parsedOnline.hasExplicitQuantity ? parsedOnline.unit : "serving";
    setStagedOnlineSource(result);
    setStagedUnit(initialUnit);
    setStagedFood(asFoodItem);
    setServings(initialQty);
  };

  // Custom entry form state
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<FoodCategory>("Proteins");
  const [customServingUnit, setCustomServingUnit] = useState("1 serving");
  const [customCal, setCustomCal] = useState("");
  const [customPro, setCustomPro] = useState("");
  const [customCarb, setCustomCarb] = useState("");
  const [customFat, setCustomFat] = useState("");
  const [customDesc, setCustomDesc] = useState("");

  const allFoods = useMemo(() => [...userFoods, ...COMMON_FOODS], [userFoods]);

  const filteredFoods = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allFoods.filter(item => {
      if (categoryFilter !== "All" && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allFoods, categoryFilter, search]);

  // Recent & Frequent foods derived from logged calMeals
  const recentFoods = useMemo(() => {
    const map = new Map<string, { item: FoodItem; count: number; lastDate: string }>();
    const sorted = [...calMeals].sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.time.localeCompare(a.time)));
    for (const m of sorted) {
      const key = m.foodId || `name:${m.name.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        continue;
      }
      const s = m.servings && m.servings > 0 ? m.servings : 1;
      const item: FoodItem = {
        id: m.foodId || `recent-${key}`,
        name: m.name,
        category: "Snacks & Drinks",
        servingUnit: m.servingUnit || "1 serving",
        calories: m.baseCalories ?? Math.round(m.calories / s),
        protein: m.baseProtein ?? Math.round(m.protein / s),
        carbs: m.baseCarbs ?? Math.round(m.carbs / s),
        fat: m.baseFat ?? Math.round(m.fat / s),
      };
      map.set(key, { item, count: 1, lastDate: m.date });
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate))
      .slice(0, 15);
  }, [calMeals]);

  const logFoodItem = (food: FoodItem, mult = 1, _saveToMyFoods = false) => {
    const isExactCommon = COMMON_FOODS.some(
      c =>
        c.id === food.id &&
        c.calories === food.calories &&
        c.protein === food.protein &&
        c.carbs === food.carbs &&
        c.fat === food.fat
    );
    const alreadyInUser = userFoods.some(
      f => f.id === food.id || f.name.trim().toLowerCase() === food.name.trim().toLowerCase()
    );
    if (!isExactCommon || alreadyInUser) {
      onAddUserFood({ ...food, isCustom: true });
    }
    const scaled = scaleMacros(food, mult);
    const entry: CalMeal = {
      id: uid(),
      foodId: food.id,
      name: food.name,
      description: mult !== 1 ? `${mult} × ${food.servingUnit}` : food.servingUnit,
      mealType,
      date,
      time,
      calories: scaled.calories,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      servings: mult,
      servingUnit: food.servingUnit,
      baseCalories: food.calories,
      baseProtein: food.protein,
      baseCarbs: food.carbs,
      baseFat: food.fat,
    };
    onAddMeals([entry]);
    onClose();
  };

  const logSavedMeal = (meal: SavedMeal) => {
    const entries: CalMeal[] = meal.items.map(it => {
      const scaled = scaleMacros(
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
        mealType,
        date,
        time,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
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
      onClose();
    }
  };

  const handleSaveCustom = () => {
    if (!customName.trim()) return;
    const newFood: FoodItem = {
      id: `user-food-${uid()}`,
      name: customName.trim(),
      category: customCategory,
      servingUnit: customServingUnit.trim() || "1 serving",
      calories: Math.max(0, Number(customCal) || 0),
      protein: Math.max(0, Number(customPro) || 0),
      carbs: Math.max(0, Number(customCarb) || 0),
      fat: Math.max(0, Number(customFat) || 0),
      isCustom: true,
    };
    onAddUserFood(newFood);
    const scaled = scaleMacros(newFood, servings);
    onAddMeals([
      {
        id: uid(),
        foodId: newFood.id,
        name: newFood.name,
        description: customDesc.trim() || `${servings} × ${newFood.servingUnit}`,
        mealType,
        date,
        time,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        servings,
        servingUnit: newFood.servingUnit,
        baseCalories: newFood.calories,
        baseProtein: newFood.protein,
        baseCarbs: newFood.carbs,
        baseFat: newFood.fat,
      },
    ]);
    onClose();
  };

  const inputCls =
    "w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]";

  const modalContent = (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/50 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl rounded-2xl glass-modal flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 pt-5 pb-3.5 border-b border-[var(--divider)] space-y-3 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#5B8DEF]/15">
                <Utensils size={15} className="text-[#5B8DEF]" />
              </span>
              <div>
                <h3 className="text-base font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD]">
                  Add Food
                </h3>
                <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                  Pick from staples, recent logs, saved meals, or create a custom food
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              aria-label="Close"
            >
              <X size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
            </button>
          </div>

          {/* Target Meal Slot + Date/Time */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-4 gap-1.5 flex-1 min-w-[230px]">
              {(["breakfast", "lunch", "dinner", "snack"] as MealType[]).map(slot => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setMealType(slot)}
                  className={`py-1.5 rounded-full text-xs font-semibold capitalize border transition-colors ${
                    mealType === slot
                      ? "bg-[#5B8DEF]/20 border-[#5B8DEF] text-[#5B8DEF]"
                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
            <CustomDatePicker value={date} onChange={setDate} compact />
            <CustomTimePicker value={time} onChange={setTime} compact />
          </div>

          {/* 2 Calm Modes: Search | Describe */}
          <div className="inline-flex w-full rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            <button
              type="button"
              onClick={() => {
                setTab("common");
                setStagedFood(null);
                setStagedOnlineSource(null);
                setServings(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                tab !== "quick_describe"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              }`}
            >
              <Search size={13} />
              Search
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("quick_describe");
                setStagedFood(null);
                setStagedOnlineSource(null);
                setServings(1);
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                tab === "quick_describe"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
              }`}
            >
              <Sparkles size={13} />
              Describe
            </button>
          </div>
        </div>

        {/* Staged Food Multiplier Panel */}
        {stagedFood && (
          <div className="bg-[#EFE8DD]/90 dark:bg-[#1B222C]/95 border-b border-[var(--divider)] flex-shrink-0 max-h-[45vh] flex flex-col">
            <div className="px-6 pt-4 pb-2 overflow-y-auto space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] whitespace-normal break-words leading-snug">
                  {stagedFood.name}
                </p>
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] whitespace-normal break-words mt-0.5">
                  Base: {stagedFood.servingUnit}
                  {stagedOnlineSource && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#76ABAE]/18 text-[#76ABAE]">
                      {stagedOnlineSource.source}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStagedFood(null);
                  setStagedOnlineSource(null);
                }}
                className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:underline flex-shrink-0"
              >
                Change
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                {stagedOnlineSource ? "Amount" : "Servings"}
              </span>
              {SERVING_PRESETS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setServings(p)}
                  className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums border ${
                    servings === p
                      ? "bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-tint-fg)]"
                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {p}{stagedOnlineSource ? "" : "×"}
                </button>
              ))}
              <input
                type="number"
                min={0.1}
                step="0.25"
                value={servings || ""}
                onChange={e => setServings(Math.max(0.1, Number(e.target.value) || 0.1))}
                className="w-20 px-2.5 py-1 rounded-full text-xs font-bold text-center tabular-nums border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] outline-none"
              />
              {stagedOnlineSource && (
                <select
                  value={stagedUnit}
                  onChange={e => setStagedUnit(e.target.value as ParsedFoodUnit)}
                  className="px-2.5 py-1 rounded-full text-xs font-semibold border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] outline-none"
                >
                  <option value="serving">serving ({stagedOnlineSource.servingSize} {stagedOnlineSource.servingUnit})</option>
                  <option value="g">g</option>
                  <option value="oz">oz</option>
                  <option value="cup">cup</option>
                  <option value="tbsp">tbsp</option>
                  <option value="tsp">tsp</option>
                  <option value="ml">ml</option>
                </select>
              )}
            </div>
            </div>

            {(() => {
              const effMult = stagedOnlineSource
                ? computeServingMultiplierForUnit(stagedOnlineSource, servings, stagedUnit)
                : servings;
              const s = scaleMacros(stagedFood, effMult);
              return (
                <div className="sticky bottom-0 px-6 py-3 border-t border-[var(--divider)] bg-[#EFE8DD]/95 dark:bg-[#1B222C]/95 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                    <span className="text-[var(--accent-tint-fg)]">{s.calories} kcal</span>
                    <span className="text-[#5B8DEF]">{s.protein}g P</span>
                    <span className="text-[#D99B43]">{s.carbs}g C</span>
                    <span className="text-[#76ABAE]">{s.fat}g F</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => logFoodItem(stagedFood, effMult, Boolean(stagedOnlineSource))}
                    className="px-5 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white active:scale-[0.97] transition-all"
                  >
                    + Add to {mealType}
                  </button>
                </div>
              );
            })()}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3" style={{ scrollbarWidth: "none" }}>
          {/* TAB 1: SEARCH / COMMON */}
          {tab === "quick_describe" && (() => {
            const handleEstimate = async () => {
              const trimmed = qdDesc.trim();
              if (trimmed.length < 2 || qdLoading) return;
              setQdLoading(true);
              setQdError(null);
              try {
                const resp = await fetch("/api/estimate-meal", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    description: trimmed,
                    context: qdContext,
                    portion: qdPortion,
                  }),
                });
                const data = (await resp.json().catch(() => ({}))) as {
                  error?: string;
                  mealTitle?: string;
                  assumptions?: string;
                  items?: Array<{
                    name: string;
                    servingLabel: string;
                    calories: number;
                    protein: number;
                    carbs: number;
                    fat: number;
                    isAlcohol?: boolean;
                    standardDrinks?: number;
                  }>;
                };
                if (!resp.ok) {
                  setQdError(data.error || `Failed to estimate meal (${resp.status}).`);
                  return;
                }
                const nextItems: QuickDescribeItem[] = (data.items ?? []).map(it => ({
                  id: uid(),
                  name: it.name,
                  servingLabel: it.servingLabel,
                  calories: it.calories,
                  protein: it.protein,
                  carbs: it.carbs,
                  fat: it.fat,
                  checked: true,
                  multiplier: 1,
                  isAlcohol: it.isAlcohol,
                  standardDrinks: it.standardDrinks,
                }));
                setQdTitle(data.mealTitle || trimmed.slice(0, 48));
                setQdAssumptions(data.assumptions || "");
                setQdItems(nextItems);
                setQdLogAlcohol(nextItems.some(i => i.isAlcohol && (i.standardDrinks ?? 0) > 0));
              } catch (err: unknown) {
                setQdError(
                  err instanceof Error ? err.message : "Could not reach /api/estimate-meal."
                );
              } finally {
                setQdLoading(false);
              }
            };

            const checkedItems = qdItems.filter(i => i.checked);
            const totals = checkedItems.reduce(
              (acc, it) => ({
                calories: acc.calories + Math.round(it.calories * it.multiplier),
                protein: acc.protein + Math.round(it.protein * it.multiplier),
                carbs: acc.carbs + Math.round(it.carbs * it.multiplier),
                fat: acc.fat + Math.round(it.fat * it.multiplier),
                drinks: acc.drinks + (it.isAlcohol ? (it.standardDrinks ?? 1) * it.multiplier : 0),
                alcKcal: acc.alcKcal + (it.isAlcohol ? Math.round(it.calories * it.multiplier) : 0),
              }),
              { calories: 0, protein: 0, carbs: 0, fat: 0, drinks: 0, alcKcal: 0 }
            );
            const slotLabel = mealType.charAt(0).toUpperCase() + mealType.slice(1);

            const handleLogEstimated = () => {
              if (checkedItems.length === 0) return;
              if (qdLogMode === "combined") {
                onAddMeals([
                  {
                    id: uid(),
                    name: qdTitle || qdDesc.trim().slice(0, 48) || "Estimated Meal",
                    description: checkedItems.map(i => `${i.multiplier !== 1 ? `${i.multiplier}× ` : ""}${i.name}`).join(", "),
                    mealType,
                    date,
                    time,
                    calories: totals.calories,
                    protein: totals.protein,
                    carbs: totals.carbs,
                    fat: totals.fat,
                    servings: 1,
                    servingUnit: "meal",
                  },
                ]);
              } else {
                const entries: CalMeal[] = checkedItems.map(it => ({
                  id: uid(),
                  name: it.name,
                  description: `${it.multiplier !== 1 ? `${it.multiplier}× ` : ""}${it.servingLabel}`,
                  mealType,
                  date,
                  time,
                  calories: Math.round(it.calories * it.multiplier),
                  protein: Math.round(it.protein * it.multiplier),
                  carbs: Math.round(it.carbs * it.multiplier),
                  fat: Math.round(it.fat * it.multiplier),
                  servings: it.multiplier,
                  servingUnit: it.servingLabel,
                  baseCalories: it.calories,
                  baseProtein: it.protein,
                  baseCarbs: it.carbs,
                  baseFat: it.fat,
                }));
                onAddMeals(entries);
              }

              // Auto-save every checked Quick Describe item into My Foods (deduplicated in upsertUserFood)
              for (const it of checkedItems) {
                onAddUserFood({
                  id: uid(),
                  name: it.name,
                  category: "Snacks & Drinks",
                  servingUnit: it.servingLabel || "1 serving",
                  calories: it.calories,
                  protein: it.protein,
                  carbs: it.carbs,
                  fat: it.fat,
                  isCustom: true,
                });
              }

              if (qdSaveMeal && checkedItems.length >= 2 && onAddSavedMeal) {
                onAddSavedMeal({
                  id: uid(),
                  name: qdTitle || qdDesc.trim().slice(0, 40) || "Quick Described Meal",
                  createdAt: new Date().toISOString(),
                  items: checkedItems.map(it => ({
                    foodId: uid(),
                    name: it.name,
                    servingUnit: it.servingLabel,
                    servings: it.multiplier,
                    baseCalories: it.calories,
                    baseProtein: it.protein,
                    baseCarbs: it.carbs,
                    baseFat: it.fat,
                  })),
                });
              }

              if (qdLogAlcohol && onSaveAlcoholLog && totals.drinks > 0) {
                const alcItem = checkedItems.find(i => i.isAlcohol);
                onSaveAlcoholLog({
                  id: generateUuid(),
                  date,
                  drinks: Math.round(totals.drinks * 2) / 2,
                  estimatedCalories: totals.alcKcal,
                  drinkType: alcItem?.name || "Estimated drink",
                  countedInMeal: true,
                });
              }

              onClose();
            };

            return (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <textarea
                    rows={3}
                    value={qdDesc}
                    onChange={e => setQdDesc(e.target.value)}
                    placeholder="e.g., Mom's beef taco bowl with rice, cheese, guac — or salmon, rice, broccoli"
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE] resize-none"
                    autoFocus
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Source Toggle */}
                      <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                        {(
                          [
                            ["home", "Home-Cooked"],
                            ["restaurant", "Restaurant"],
                          ] as const
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setQdContext(val)}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                              qdContext === val
                                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                                : "text-[#5B6570] dark:text-[#9AA5B1]"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      {/* Portion Toggle */}
                      <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                        {(["light", "normal", "hearty"] as const).map(p => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setQdPortion(p)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize transition-colors ${
                              qdPortion === p
                                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                                : "text-[#5B6570] dark:text-[#9AA5B1]"
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleEstimate()}
                      disabled={qdLoading || qdDesc.trim().length < 2}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white disabled:opacity-45 active:scale-[0.97] transition-all"
                    >
                      {qdLoading ? (
                        <>
                          <Loader2 size={13} className="animate-spin" /> Estimating…
                        </>
                      ) : (
                        <>
                          <Sparkles size={13} /> Estimate Macros
                        </>
                      )}
                    </button>
                  </div>

                  {qdError && (
                    <div className="rounded-xl p-3 bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30 text-xs text-[var(--accent-tint-fg)]">
                      {qdError}
                    </div>
                  )}
                </div>

                {/* Editable Results Preview */}
                {qdItems.length > 0 && (
                  <div className="space-y-3 pt-3 border-t border-[var(--divider)]">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD]">
                        {qdTitle}
                      </p>
                      {qdAssumptions && (
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] italic">
                          {qdAssumptions}
                        </p>
                      )}
                    </div>

                    <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                      {qdItems.map(item => (
                        <div
                          key={item.id}
                          className={`py-2.5 flex flex-wrap items-center justify-between gap-2 transition-opacity ${
                            item.checked ? "opacity-100" : "opacity-45"
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setQdItems(prev =>
                                  prev.map(x => (x.id === item.id ? { ...x, checked: !x.checked } : x))
                                )
                              }
                              className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border flex-shrink-0 transition-colors ${
                                item.checked
                                  ? "bg-[#76ABAE] border-[#76ABAE] text-white"
                                  : "border-[var(--divider)]"
                              }`}
                              aria-label={`Toggle ${item.name}`}
                            >
                              {item.checked && <Check size={10} />}
                            </button>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                                {item.name}
                                {item.isAlcohol && (
                                  <span className="ml-1.5 text-[10px] font-bold text-[#D99B43]">
                                    ({Math.round((item.standardDrinks ?? 1) * item.multiplier * 2) / 2} drink)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                                {item.servingLabel}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 flex-shrink-0">
                            <div className="inline-flex gap-0.5">
                              {SERVING_PRESETS.map(mult => (
                                <button
                                  key={mult}
                                  type="button"
                                  onClick={() =>
                                    setQdItems(prev =>
                                      prev.map(x => (x.id === item.id ? { ...x, multiplier: mult } : x))
                                    )
                                  }
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums border ${
                                    item.multiplier === mult
                                      ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                                  }`}
                                >
                                  {mult}×
                                </button>
                              ))}
                            </div>
                            <div className="text-right tabular-nums text-[11px] min-w-[110px]">
                              <p className="font-bold text-[#303841] dark:text-[#EFE8DD]">
                                {Math.round(item.calories * item.multiplier)} kcal
                              </p>
                              <p className="text-[#5B6570] dark:text-[#9AA5B1]">
                                P {Math.round(item.protein * item.multiplier)} · C{" "}
                                {Math.round(item.carbs * item.multiplier)} · F{" "}
                                {Math.round(item.fat * item.multiplier)}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Live Total Strip */}
                    <div className="grid grid-cols-4 gap-2 py-2.5 rounded-xl bg-[#EFE8DD]/70 dark:bg-[#1B222C]/70 px-3 tabular-nums text-center">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Calories</p>
                        <p className="text-sm font-bold text-[var(--accent-tint-fg)]">{totals.calories}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Protein</p>
                        <p className="text-sm font-bold text-[#5B8DEF]">{totals.protein}g</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Carbs</p>
                        <p className="text-sm font-bold text-[#D99B43]">{totals.carbs}g</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Fat</p>
                        <p className="text-sm font-bold text-[#76ABAE]">{totals.fat}g</p>
                      </div>
                    </div>

                    {/* Options Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                        {(
                          [
                            ["individual", "Individual items"],
                            ["combined", "Combined meal"],
                          ] as const
                        ).map(([mode, lbl]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setQdLogMode(mode)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                              qdLogMode === mode
                                ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                                : "text-[#5B6570] dark:text-[#9AA5B1]"
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>

                      {onAddSavedMeal && checkedItems.length >= 2 && (
                        <div className="space-y-1.5 w-full">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-[#303841] dark:text-[#EFE8DD]">
                            <input
                              type="checkbox"
                              checked={qdSaveMeal}
                              onChange={e => setQdSaveMeal(e.target.checked)}
                              className="accent-[#76ABAE]"
                            />
                            Save combo to Saved Meals
                          </label>
                          {qdSaveMeal && (
                            <input
                              type="text"
                              value={qdTitle}
                              onChange={e => setQdTitle(e.target.value)}
                              placeholder={qdDesc.trim().slice(0, 40) || "Saved meal name"}
                              className="w-full rounded-lg px-2.5 py-1.5 text-xs border border-[var(--divider)] bg-[var(--surface)] text-[var(--text-primary)] outline-none"
                            />
                          )}
                        </div>
                      )}
                    </div>

                    {onSaveAlcoholLog && totals.drinks > 0 && (
                      <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#D99B43]/12 border border-[#D99B43]/30 cursor-pointer text-xs font-medium text-[#303841] dark:text-[#EFE8DD]">
                        <input
                          type="checkbox"
                          checked={qdLogAlcohol}
                          onChange={e => setQdLogAlcohol(e.target.checked)}
                          className="accent-[#D99B43]"
                        />
                        <Wine size={13} className="text-[#D99B43]" />
                        Also log {Math.round(totals.drinks * 2) / 2} drink
                        {totals.drinks === 1 ? "" : "s"} to Alcohol tracker
                      </label>
                    )}

                    <button
                      type="button"
                      onClick={handleLogEstimated}
                      disabled={checkedItems.length === 0}
                      className="w-full py-2.5 rounded-full text-sm font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white disabled:opacity-45 active:scale-[0.98] transition-all"
                    >
                      Log to {slotLabel} ({checkedItems.length} item{checkedItems.length === 1 ? "" : "s"})
                    </button>
                  </div>
                )}
              </div>
            );
          })()}

          {tab === "common" && (
            <div className="space-y-4">
              {/* Single Prominent Search Bar with Barcode Scanner Tucked Inside Right Edge */}
              <div className="relative">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6570] dark:text-[#9AA5B1]" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search foods, brands, or recent meals..."
                  className="w-full rounded-xl pl-10 pr-12 py-2.5 text-base md:text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  title="Scan Barcode"
                  aria-label="Scan Barcode"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] active:scale-95 transition-all"
                >
                  <Camera size={16} />
                </button>
              </div>

              {/* Empty Search: Show Recent (top 6) + Saved Meals (1-tap combos) */}
              {!search.trim() ? (
                <div className="space-y-5">
                  <section className="space-y-1">
                    <p className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] pb-1">
                      Recent
                    </p>
                    {recentFoods.length === 0 ? (
                      <p className="py-3 text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                        Foods you log will appear here for 1-tap repeat entry.
                      </p>
                    ) : (
                      <div className="divide-y divide-[var(--divider)]">
                        {recentFoods.slice(0, 6).map(({ item }) => (
                          <div key={`r-${item.id}`} className="py-2.5 flex items-center justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setStagedFood(item);
                                setServings(1);
                              }}
                              className="flex-1 min-w-0 text-left group"
                            >
                              <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] whitespace-normal break-words leading-snug">
                                {item.name}
                              </p>
                              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                                {item.servingUnit} · {item.calories} kcal · {item.protein}g P
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => logFoodItem(item, 1)}
                              className="px-3 py-1 rounded-full text-xs font-semibold border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] active:scale-[0.96] flex-shrink-0"
                            >
                              + Add
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {savedMeals.length > 0 && (
                    <section className="space-y-1 pt-2 border-t border-[var(--divider)]">
                      <div className="flex items-center justify-between gap-2 pb-1">
                        <p className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                          Saved Meals
                        </p>
                        <button
                          type="button"
                          onClick={() => setFitsTodayOnly(f => !f)}
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border transition-colors ${
                            fitsTodayOnly
                              ? "border-[#76ABAE] bg-[#76ABAE]/18 text-[#76ABAE]"
                              : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                          }`}
                        >
                          Fits Today
                        </button>
                      </div>
                      <div className="divide-y divide-[var(--divider)]">
                        {savedMeals
                          .map(meal => {
                            const totals = meal.items.reduce(
                              (acc, it) => {
                                const s = scaleMacros(
                                  {
                                    calories: it.baseCalories,
                                    protein: it.baseProtein,
                                    carbs: it.baseCarbs,
                                    fat: it.baseFat,
                                  },
                                  it.servings
                                );
                                return { cal: acc.cal + s.calories, pro: acc.pro + s.protein };
                              },
                              { cal: 0, pro: 0 }
                            );
                            return { meal, totals };
                          })
                          .filter(({ totals }) => !fitsTodayOnly || totals.cal <= dayMacros.remainingCalories + 100)
                          .sort((a, b) => (fitsTodayOnly ? b.totals.pro - a.totals.pro : 0))
                          .map(({ meal, totals }) => {
                            const fitsProtein = totals.pro >= 20 && totals.pro <= dayMacros.remainingProtein + 10 && totals.cal <= dayMacros.remainingCalories + 100;
                            return (
                              <div key={`sm-${meal.id}`} className="py-2.5 flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] whitespace-normal break-words leading-snug">
                                    {meal.name}
                                    {fitsProtein && (
                                      <span className="ml-1.5 text-[10px] font-semibold text-[#76ABAE]">
                                        · Fits remaining protein
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] whitespace-normal break-words mt-0.5 tabular-nums">
                                    {totals.cal} kcal · {totals.pro}g P · {meal.items.map(i => `${i.servings}× ${i.name}`).join(", ")}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => logSavedMeal(meal)}
                                  className="px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent-primary)] text-white active:scale-[0.96] flex-shrink-0"
                                >
                                  + Add
                                </button>
                              </div>
                            );
                          })}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                <>
                  {/* Unified Filtered List: My Foods + Common Foods */}
                  <div className="divide-y divide-[var(--divider)]">
                    {filteredFoods.slice(0, 45).map(item => (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setStagedFood(item);
                            setServings(1);
                          }}
                          className="flex-1 min-w-0 text-left group"
                        >
                          <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] whitespace-normal break-words leading-snug">
                            {item.name}
                            {item.isCustom && (
                              <span className="ml-1.5 text-[11px] font-normal text-[#76ABAE]">· Saved</span>
                            )}
                          </p>
                          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5">
                            {item.servingUnit} · <span className="text-[var(--accent-tint-fg)] font-medium">{item.calories} kcal</span> · {item.protein}g P · {item.carbs}g C · {item.fat}g F
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => logFoodItem(item, 1)}
                          className="px-3 py-1 rounded-full text-xs font-semibold border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] active:scale-[0.96] flex-shrink-0"
                        >
                          + 1×
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Clean On-Demand Online Search Action */}
                  <button
                    type="button"
                    onClick={() => {
                      setOnlineQuery(search.trim());
                      setTab("online");
                    }}
                    className="w-full py-2.5 px-4 rounded-xl border border-[#76ABAE]/40 bg-[#76ABAE]/10 text-[#76ABAE] text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#76ABAE]/16 active:scale-[0.99] transition-all"
                  >
                    <Globe size={14} />
                    Search online for "{search.trim()}"
                  </button>
                </>
              )}

              {/* Subtle Secondary Custom Food Link */}
              <div className="pt-2 border-t border-[var(--divider)] text-center">
                <button
                  type="button"
                  onClick={() => {
                    if (search.trim()) setCustomName(search.trim());
                    setTab("custom");
                  }}
                  className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors"
                >
                  + Create Custom Food
                </button>
              </div>
            </div>
          )}

          {/* TAB 1B: SEARCH ONLINE (USDA + Open Food Facts) */}
          {tab === "online" && (
            <div className="space-y-3">
              <div className="flex gap-2 items-center">
                <div className="relative flex-1">
                  <Globe size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#76ABAE]" />
                  <input
                    value={onlineQuery}
                    onChange={e => setOnlineQuery(e.target.value)}
                    placeholder='Try "2 cups of honey nut cheerios" or "150g grilled chicken"...'
                    className="w-full rounded-xl pl-9 pr-9 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
                    autoFocus
                  />
                  {onlineLoading && (
                    <Loader2 size={14} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#76ABAE] animate-spin" />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  title="Scan Barcode"
                  aria-label="Scan Barcode"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[var(--accent-primary)] flex-shrink-0"
                >
                  <Camera size={15} className="text-[var(--accent-tint-fg)]" />
                  <span className="hidden sm:inline">Scan</span>
                </button>
              </div>

              {parsedOnline.hasExplicitQuantity && parsedOnline.foodQuery && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] px-3 py-1.5 rounded-xl bg-[#76ABAE]/12 border border-[#76ABAE]/30 text-[#76ABAE]">
                  <span className="font-bold">Parsed:</span>
                  <span className="tabular-nums font-semibold">
                    {parsedOnline.quantity} {parsedOnline.unit}
                  </span>
                  <span>· searching</span>
                  <strong className="text-[#303841] dark:text-[#EFE8DD]">
                    "{parsedOnline.foodQuery}"
                  </strong>
                </div>
              )}

              {onlineSource !== "none" && !onlineLoading && onlineResults.length > 0 && (
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Results from {onlineSource === "USDA" ? "USDA FoodData Central" : "Open Food Facts"} · auto-saves to My Foods on log
                </p>
              )}

              {onlineLoading && (
                <div className="divide-y divide-[var(--divider)]">
                  {[0, 1, 2, 3].map(i => (
                    <div key={i} className="py-3 space-y-2 animate-pulse">
                      <div className="h-3.5 w-2/3 rounded bg-[#303841]/10 dark:bg-[#EFE8DD]/10" />
                      <div className="h-2.5 w-1/2 rounded bg-[#303841]/10 dark:bg-[#EFE8DD]/10" />
                    </div>
                  ))}
                </div>
              )}

              {!onlineLoading && onlineError && (
                <div className="p-4 rounded-2xl border border-[var(--accent-primary)]/30 bg-[var(--accent-tint)] space-y-2 text-xs">
                  <p className="font-semibold text-[var(--accent-tint-fg)]">{onlineError}</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setTab("common")}
                      className="px-3 py-1.5 rounded-full font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                    >
                      Browse Common Foods
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomName(parsedOnline.foodQuery || onlineQuery.trim());
                        setTab("custom");
                      }}
                      className="px-3 py-1.5 rounded-full font-semibold bg-[#76ABAE] text-white"
                    >
                      + Custom Entry
                    </button>
                  </div>
                </div>
              )}

              {!onlineLoading && !onlineError && onlineResults.length > 0 && (
                <div className="divide-y divide-[var(--divider)]">
                  {onlineResults.map(item => {
                    const previewMult = parsedOnline.hasExplicitQuantity
                      ? computeServingMultiplierForUnit(item, parsedOnline.quantity, parsedOnline.unit)
                      : 1;
                    const pCal = Math.round(item.calories * previewMult);
                    const pPro = Math.round(item.protein * previewMult);
                    const pCarb = Math.round(item.carbs * previewMult);
                    const pFat = Math.round(item.fat * previewMult);
                    return (
                      <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => stageOnlineFood(item)}
                          className="flex-1 min-w-0 text-left group"
                        >
                          <p className="text-sm font-medium text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] whitespace-normal break-words leading-snug">
                            {item.name}
                            {item.brand && (
                              <span className="ml-1.5 text-xs font-normal text-[#5B6570] dark:text-[#9AA5B1]">
                                · {item.brand}
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                            {parsedOnline.hasExplicitQuantity
                              ? `${parsedOnline.quantity} ${parsedOnline.unit}`
                              : `${item.servingSize} ${item.servingUnit}`}{" "}
                            · <span className="text-[var(--accent-tint-fg)] font-semibold">{pCal} cal</span> · {pPro}P · {pCarb}C · {pFat}F
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => stageOnlineFood(item)}
                          className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] active:scale-[0.96] flex-shrink-0"
                        >
                          Select
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {!onlineLoading && !onlineError && onlineSearchedOnce && onlineResults.length === 0 && (
                <div className="py-6 text-center space-y-2">
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    No online matches for "{parsedOnline.foodQuery}".
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomName(parsedOnline.foodQuery || onlineQuery.trim());
                      setTab("custom");
                    }}
                    className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-bold bg-[#76ABAE] text-white"
                  >
                    <Plus size={12} /> Create Custom Entry
                  </button>
                </div>
              )}

              {!onlineLoading && !onlineSearchedOnce && (
                <p className="py-6 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  Type any branded or generic food with optional amount (e.g., <span className="font-semibold">1/2 cup oats</span>, <span className="font-semibold">2 cups of honey nut cheerios</span>, <span className="font-semibold">150g salmon</span>).
                </p>
              )}
            </div>
          )}

          {/* TAB 2: RECENT / FREQUENT */}
          {tab === "recent" && (
            <div className="divide-y divide-[var(--divider)]">
              {recentFoods.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  Foods you log will appear here for 1-tap repeat entry.
                </p>
              ) : (
                recentFoods.map(({ item, count }) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStagedFood(item);
                        setServings(1);
                      }}
                      className="flex-1 min-w-0 text-left group"
                    >
                      <div className="flex items-center gap-2">
                        <Clock size={12} className="text-[#76ABAE] flex-shrink-0" />
                        <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] truncate">
                          {item.name}
                        </p>
                        <span className="text-[10px] font-semibold text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                          {count}× logged
                        </span>
                      </div>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums pl-5">
                        {item.servingUnit} · {item.calories} cal · {item.protein}P · {item.carbs}C · {item.fat}F
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => logFoodItem(item, 1)}
                      className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[var(--accent-tint-fg)] hover:border-[var(--accent-primary)] active:scale-[0.96] flex-shrink-0"
                    >
                      + 1×
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: MY FOODS */}
          {tab === "my_foods" && (
            <div className="divide-y divide-[var(--divider)]">
              {userFoods.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    No custom foods saved yet. Create one in "+ Custom Entry" and it saves here automatically.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("custom")}
                    className="px-4 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white"
                  >
                    + Create Custom Food
                  </button>
                </div>
              ) : (
                userFoods.map(item => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStagedFood(item);
                        setServings(1);
                      }}
                      className="flex-1 min-w-0 text-left group"
                    >
                      <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD] group-hover:text-[#76ABAE] truncate">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {item.servingUnit} · {item.calories} cal · {item.protein}P · {item.carbs}C · {item.fat}F
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => logFoodItem(item, 1)}
                      className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE]"
                    >
                      + 1×
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: SAVED MEALS */}
          {tab === "saved_meals" && (
            <div className="divide-y divide-[var(--divider)]">
              {savedMeals.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                  No saved meals yet. Use "Save as Meal" on any logged meal section or create one in Food Library.
                </p>
              ) : (
                savedMeals.map(meal => {
                  const totals = meal.items.reduce(
                    (acc, it) => {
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
                        cal: acc.cal + s.calories,
                        pro: acc.pro + s.protein,
                        carb: acc.carb + s.carbs,
                        fat: acc.fat + s.fat,
                      };
                    },
                    { cal: 0, pro: 0, carb: 0, fat: 0 }
                  );
                  return (
                    <div key={meal.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <BookmarkCheck size={13} className="text-[#5B8DEF]" />
                          <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                            {meal.name}
                          </p>
                        </div>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] truncate mt-0.5">
                          {meal.items.map(i => `${i.servings}× ${i.name}`).join(" + ")}
                        </p>
                        <p className="text-[11px] font-semibold tabular-nums text-[var(--accent-tint-fg)] mt-0.5">
                          {totals.cal} kcal · {totals.pro}P · {totals.carb}C · {totals.fat}F
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => logSavedMeal(meal)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white active:scale-[0.97] flex-shrink-0"
                      >
                        + Add Meal
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 5: CUSTOM ENTRY */}
          {tab === "custom" && (
            <div className="space-y-3">
              <input
                value={customName}
                onChange={e => setCustomName(e.target.value)}
                placeholder="Food name (e.g. Homemade Protein Shake)"
                className={inputCls}
                autoFocus
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Category
                  </p>
                  <select
                    value={customCategory}
                    onChange={e => setCustomCategory(e.target.value as FoodCategory)}
                    className={inputCls}
                  >
                    {FOOD_CATEGORIES.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Serving Size
                  </p>
                  <input
                    value={customServingUnit}
                    onChange={e => setCustomServingUnit(e.target.value)}
                    placeholder="e.g. 1 bowl, 100g"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-tint-fg)]">Calories</p>
                  <input type="number" min={0} value={customCal} onChange={e => setCustomCal(e.target.value)} placeholder="0" className={inputCls} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#5B8DEF]">Protein</p>
                  <input type="number" min={0} value={customPro} onChange={e => setCustomPro(e.target.value)} placeholder="0" className={inputCls} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#D99B43]">Carbs</p>
                  <input type="number" min={0} value={customCarb} onChange={e => setCustomCarb(e.target.value)} placeholder="0" className={inputCls} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#76ABAE]">Fat</p>
                  <input type="number" min={0} value={customFat} onChange={e => setCustomFat(e.target.value)} placeholder="0" className={inputCls} />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                  Servings to log now:
                </span>
                {SERVING_PRESETS.map(p => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setServings(p)}
                    className={`px-2.5 py-1 rounded-full text-xs font-bold tabular-nums border ${
                      servings === p
                        ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {p}×
                  </button>
                ))}
              </div>

              <input
                value={customDesc}
                onChange={e => setCustomDesc(e.target.value)}
                placeholder="Notes (optional)"
                className={inputCls}
              />

              <button
                type="button"
                disabled={!customName.trim()}
                onClick={handleSaveCustom}
                className="w-full py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 transition-all active:scale-[0.98]"
              >
                Save to My Foods & Log to {mealType}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent}
      {scannerOpen && (
        <BarcodeScannerModal
          onProductFound={product => {
            setScannerOpen(false);
            stageOnlineFood(product);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </>
  );
}
