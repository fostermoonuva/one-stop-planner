import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { X, Search, Plus, Clock, Utensils, BookmarkCheck } from "lucide-react";
import type { CalMeal, MealType } from "../app/App";
import { dKey, nowHHMM, uid } from "../app/App";
import {
  type FoodItem,
  type FoodCategory,
  type SavedMeal,
  COMMON_FOODS,
  FOOD_CATEGORIES,
  scaleMacros,
} from "../data/commonFoods";

type AddFoodTab = "common" | "recent" | "my_foods" | "saved_meals" | "custom";

export interface AddFoodModalProps {
  selectedDate: Date;
  initialMealType?: MealType;
  calMeals: CalMeal[];
  userFoods: FoodItem[];
  savedMeals: SavedMeal[];
  onAddUserFood: (food: FoodItem) => void;
  onAddMeals: (entries: CalMeal[]) => void;
  onClose: () => void;
}

const SERVING_PRESETS = [0.5, 1, 1.5, 2];

export function AddFoodModal({
  selectedDate,
  initialMealType = "breakfast",
  calMeals,
  userFoods,
  savedMeals,
  onAddUserFood,
  onAddMeals,
  onClose,
}: AddFoodModalProps) {
  const [tab, setTab] = useState<AddFoodTab>("common");
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [date, setDate] = useState(dKey(selectedDate));
  const [time, setTime] = useState(nowHHMM());

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<FoodCategory | "All">("All");

  // Pending food staged for Servings Multiplier preview
  const [stagedFood, setStagedFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState<number>(1);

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

  const logFoodItem = (food: FoodItem, mult = 1) => {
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
              <span className="w-8 h-8 rounded-full flex items-center justify-center bg-[#E67E5A]/15">
                <Utensils size={15} className="text-[#E67E5A]" />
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
                      ? "bg-[#E67E5A]/20 border-[#E67E5A] text-[#E67E5A]"
                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] outline-none"
            />
            <input
              type="time"
              value={time}
              onChange={e => setTime(e.target.value)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] outline-none"
            />
          </div>

          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "common", label: "Search / Common" },
                { id: "recent", label: "Recent" },
                { id: "my_foods", label: `My Foods (${userFoods.length})` },
                { id: "saved_meals", label: `Saved Meals (${savedMeals.length})` },
                { id: "custom", label: "+ Custom Entry" },
              ] as { id: AddFoodTab; label: string }[]
            ).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setStagedFood(null);
                  setServings(1);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                  tab === t.id
                    ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                    : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Staged Food Multiplier Panel */}
        {stagedFood && (
          <div className="px-6 py-4 bg-[#EFE8DD]/80 dark:bg-[#1B222C]/90 border-b border-[var(--divider)] space-y-3 flex-shrink-0">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD]">{stagedFood.name}</p>
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">{stagedFood.servingUnit}</p>
              </div>
              <button
                type="button"
                onClick={() => setStagedFood(null)}
                className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1] hover:underline"
              >
                Change
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Servings
              </span>
              {SERVING_PRESETS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setServings(p)}
                  className={`px-3 py-1 rounded-full text-xs font-bold tabular-nums border ${
                    servings === p
                      ? "bg-[#FF5722]/20 border-[#FF5722] text-[#FF5722]"
                      : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  }`}
                >
                  {p}×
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
            </div>

            {(() => {
              const s = scaleMacros(stagedFood, servings);
              return (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-3 text-xs font-bold tabular-nums">
                    <span className="text-[#FF5722]">{s.calories} kcal</span>
                    <span className="text-[#E67E5A]">{s.protein}g P</span>
                    <span className="text-[#D99B43]">{s.carbs}g C</span>
                    <span className="text-[#76ABAE]">{s.fat}g F</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => logFoodItem(stagedFood, servings)}
                    className="px-5 py-2 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white active:scale-[0.97] transition-all"
                  >
                    Add to {mealType}
                  </button>
                </div>
              );
            })()}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3" style={{ scrollbarWidth: "none" }}>
          {/* TAB 1: SEARCH / COMMON */}
          {tab === "common" && (
            <>
              <div className="relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5B6570] dark:text-[#9AA5B1]" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search 90+ foods (e.g. chicken, egg, rice, yogurt)..."
                  className="w-full rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] focus:border-[#76ABAE]"
                  autoFocus
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(["All", ...FOOD_CATEGORIES] as (FoodCategory | "All")[]).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                      categoryFilter === cat
                        ? "bg-[#FF5722]/18 border-[#FF5722] text-[#FF5722]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-[var(--divider)]">
                {filteredFoods.slice(0, 45).map(item => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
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
                        {item.isCustom && (
                          <span className="ml-1.5 text-[10px] text-[#76ABAE]">Custom</span>
                        )}
                      </p>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {item.servingUnit} · <span className="text-[#FF5722] font-semibold">{item.calories} cal</span> · {item.protein}P · {item.carbs}C · {item.fat}F
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => logFoodItem(item, 1)}
                      className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] active:scale-[0.96] flex-shrink-0"
                    >
                      + 1×
                    </button>
                  </div>
                ))}
                {filteredFoods.length === 0 && (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      No food matched "{search}".
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomName(search.trim());
                        setTab("custom");
                      }}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-bold bg-[#76ABAE] text-[#151B23]"
                    >
                      <Plus size={12} /> Create "{search.trim()}"
                    </button>
                  </div>
                )}
              </div>
            </>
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
                      className="px-3 py-1 rounded-full text-xs font-bold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#FF5722] hover:border-[#FF5722] active:scale-[0.96] flex-shrink-0"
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
                    className="px-4 py-1.5 rounded-full text-xs font-bold bg-[#FF5722] text-white"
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
                          <BookmarkCheck size={13} className="text-[#E67E5A]" />
                          <p className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                            {meal.name}
                          </p>
                        </div>
                        <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] truncate mt-0.5">
                          {meal.items.map(i => `${i.servings}× ${i.name}`).join(" + ")}
                        </p>
                        <p className="text-[11px] font-semibold tabular-nums text-[#FF5722] mt-0.5">
                          {totals.cal} kcal · {totals.pro}P · {totals.carb}C · {totals.fat}F
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => logSavedMeal(meal)}
                        className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white active:scale-[0.97] flex-shrink-0"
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
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#FF5722]">Calories</p>
                  <input type="number" min={0} value={customCal} onChange={e => setCustomCal(e.target.value)} placeholder="0" className={inputCls} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#E67E5A]">Protein</p>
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
                className="w-full py-3 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-40 transition-all active:scale-[0.98]"
              >
                Save to My Foods & Log to {mealType}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
