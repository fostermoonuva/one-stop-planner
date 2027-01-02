// ─── Nutrition & Food Types ───────────────────────────────────────────────────

export type FoodCategory =
  | "Proteins"
  | "Carbs & Grains"
  | "Fruits & Veggies"
  | "Dairy & Eggs"
  | "Fats & Nuts"
  | "Snacks & Drinks";

export const FOOD_CATEGORIES: FoodCategory[] = [
  "Proteins",
  "Carbs & Grains",
  "Fruits & Veggies",
  "Dairy & Eggs",
  "Fats & Nuts",
  "Snacks & Drinks",
];

export type NutritionGoalMode = "cut" | "maintain" | "lean_bulk" | "custom";

export interface NutritionGoals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  mode?: NutritionGoalMode;
  countWorkoutBurnTowardGoal?: boolean;
  hydrationGoalCups?: number;
}

export const DEFAULT_NUTRITION_GOALS: NutritionGoals = {
  calories: 2000,
  protein: 150,
  carbs: 250,
  fat: 70,
  mode: "maintain",
  countWorkoutBurnTowardGoal: true,
  hydrationGoalCups: 8,
};

export interface FoodItem {
  id: string;
  name: string;
  category: FoodCategory;
  servingUnit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  isCustom?: boolean;
  lastUsedAt?: string;
  useCount?: number;
}

export interface SavedMealItem {
  foodId?: string;
  name: string;
  servingUnit: string;
  servings: number;
  baseCalories: number;
  baseProtein: number;
  baseCarbs: number;
  baseFat: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: SavedMealItem[];
  createdAt: string;
}

// ─── Pre-Seeded Common Foods (90 staples across 6 categories) ─────────────────

const f = (
  id: string,
  name: string,
  category: FoodCategory,
  servingUnit: string,
  calories: number,
  protein: number,
  carbs: number,
  fat: number
): FoodItem => ({
  id,
  name,
  category,
  servingUnit,
  calories,
  protein,
  carbs,
  fat,
  isCustom: false,
});

export const COMMON_FOODS: FoodItem[] = [
  // Proteins (18)
  f("food-chicken-breast", "Chicken Breast", "Proteins", "4 oz cooked", 187, 35, 0, 4),
  f("food-chicken-thigh", "Chicken Thigh (Boneless)", "Proteins", "4 oz cooked", 220, 28, 0, 11),
  f("food-ground-turkey-93", "Ground Turkey (93% Lean)", "Proteins", "4 oz cooked", 170, 22, 0, 8),
  f("food-ground-beef-90", "Ground Beef (90% Lean)", "Proteins", "4 oz cooked", 200, 23, 0, 11),
  f("food-sirloin-steak", "Top Sirloin Steak", "Proteins", "4 oz cooked", 210, 30, 0, 9),
  f("food-salmon", "Atlantic Salmon", "Proteins", "4 oz cooked", 233, 25, 0, 14),
  f("food-tuna-can", "Canned Tuna in Water", "Proteins", "1 can (5 oz drained)", 120, 27, 0, 1),
  f("food-tilapia", "Tilapia Fillet", "Proteins", "4 oz cooked", 145, 30, 0, 3),
  f("food-shrimp", "Shrimp", "Proteins", "4 oz cooked", 112, 24, 1, 1),
  f("food-pork-tenderloin", "Pork Tenderloin", "Proteins", "4 oz cooked", 165, 29, 0, 4),
  f("food-turkey-deli", "Oven-Roasted Turkey Breast", "Proteins", "3 oz", 90, 18, 2, 1),
  f("food-tofu-firm", "Firm Tofu", "Proteins", "1/2 cup (126g)", 140, 15, 3, 8),
  f("food-tempeh", "Tempeh", "Proteins", "3 oz", 160, 18, 7, 9),
  f("food-edamame", "Shelled Edamame", "Proteins", "1 cup", 188, 18, 14, 8),
  f("food-whey-scoop", "Whey Protein Isolate", "Proteins", "1 scoop (30g)", 120, 25, 2, 1),
  f("food-casein-scoop", "Casein Protein Powder", "Proteins", "1 scoop (33g)", 120, 24, 3, 1),
  f("food-beef-jerky", "Beef Jerky", "Proteins", "1 oz", 116, 11, 3, 7),
  f("food-chicken-sausage", "Chicken Sausage Link", "Proteins", "1 link (75g)", 140, 14, 2, 8),

  // Dairy & Eggs (14)
  f("food-large-egg", "Large Egg", "Dairy & Eggs", "1 egg", 72, 6, 0, 5),
  f("food-egg-whites", "Liquid Egg Whites", "Dairy & Eggs", "1/2 cup (122g)", 63, 13, 1, 0),
  f("food-greek-yogurt-0", "Nonfat Greek Yogurt", "Dairy & Eggs", "1 cup (227g)", 130, 23, 9, 0),
  f("food-greek-yogurt-2", "2% Plain Greek Yogurt", "Dairy & Eggs", "1 cup (227g)", 160, 20, 8, 5),
  f("food-cottage-cheese", "Low-Fat Cottage Cheese", "Dairy & Eggs", "1 cup (226g)", 180, 24, 10, 5),
  f("food-skim-milk", "Skim Milk", "Dairy & Eggs", "1 cup (240ml)", 83, 8, 12, 0),
  f("food-whole-milk", "Whole Milk", "Dairy & Eggs", "1 cup (240ml)", 149, 8, 12, 8),
  f("food-fairlife-milk", "Ultra-Filtered 2% Milk", "Dairy & Eggs", "1 cup (240ml)", 120, 13, 6, 5),
  f("food-almond-milk", "Unsweetened Almond Milk", "Dairy & Eggs", "1 cup (240ml)", 30, 1, 1, 3),
  f("food-cheddar-cheese", "Cheddar Cheese", "Dairy & Eggs", "1 oz (28g)", 114, 7, 1, 9),
  f("food-mozzarella", "Part-Skim Mozzarella", "Dairy & Eggs", "1 oz (28g)", 72, 7, 1, 5),
  f("food-feta-cheese", "Feta Cheese", "Dairy & Eggs", "1 oz (28g)", 75, 4, 1, 6),
  f("food-string-cheese", "Light String Cheese", "Dairy & Eggs", "1 stick (28g)", 60, 7, 1, 3),
  f("food-parmesan", "Grated Parmesan Cheese", "Dairy & Eggs", "2 tbsp (10g)", 43, 4, 0, 3),

  // Carbs & Grains (18)
  f("food-white-rice", "White Rice", "Carbs & Grains", "1 cup cooked", 205, 4, 45, 0),
  f("food-brown-rice", "Brown Rice", "Carbs & Grains", "1 cup cooked", 218, 5, 46, 2),
  f("food-jasmine-rice", "Jasmine Rice", "Carbs & Grains", "1 cup cooked", 210, 4, 46, 0),
  f("food-quinoa", "Cooked Quinoa", "Carbs & Grains", "1 cup cooked", 222, 8, 39, 4),
  f("food-rolled-oats", "Rolled Oats", "Carbs & Grains", "1/2 cup dry (40g)", 150, 5, 27, 3),
  f("food-overnight-oats", "Steel Cut Oats", "Carbs & Grains", "1/4 cup dry (40g)", 150, 5, 27, 3),
  f("food-sourdough", "Sourdough Bread", "Carbs & Grains", "1 slice (50g)", 130, 5, 26, 1),
  f("food-whole-wheat-bread", "Whole Wheat Bread", "Carbs & Grains", "1 slice (35g)", 90, 4, 16, 1),
  f("food-bagel", "Plain Bagel", "Carbs & Grains", "1 medium bagel (95g)", 250, 9, 49, 2),
  f("food-english-muffin", "Whole Wheat English Muffin", "Carbs & Grains", "1 muffin (57g)", 120, 5, 24, 1),
  f("food-flour-tortilla", "Flour Tortilla (Medium)", "Carbs & Grains", "1 tortilla (45g)", 140, 4, 24, 3),
  f("food-pasta-cooked", "Whole Wheat Pasta", "Carbs & Grains", "1 cup cooked", 174, 7, 37, 1),
  f("food-sweet-potato", "Sweet Potato", "Carbs & Grains", "1 medium (130g)", 112, 2, 26, 0),
  f("food-russet-potato", "Baked Russet Potato", "Carbs & Grains", "1 medium (173g)", 164, 4, 37, 0),
  f("food-black-beans", "Black Beans", "Carbs & Grains", "1/2 cup cooked", 114, 8, 20, 0),
  f("food-chickpeas", "Chickpeas", "Carbs & Grains", "1/2 cup cooked", 134, 7, 22, 2),
  f("food-rice-cakes", "Plain Rice Cakes", "Carbs & Grains", "2 cakes (18g)", 70, 1, 15, 0),
  f("food-granola", "Oat & Honey Granola", "Carbs & Grains", "1/3 cup (30g)", 140, 3, 21, 5),

  // Fruits & Veggies (18)
  f("food-banana", "Banana", "Fruits & Veggies", "1 medium (118g)", 105, 1, 27, 0),
  f("food-apple", "Apple", "Fruits & Veggies", "1 medium (182g)", 95, 0, 25, 0),
  f("food-blueberries", "Blueberries", "Fruits & Veggies", "1 cup (148g)", 84, 1, 21, 0),
  f("food-strawberries", "Strawberries", "Fruits & Veggies", "1 cup sliced", 53, 1, 13, 0),
  f("food-raspberries", "Raspberries", "Fruits & Veggies", "1 cup (123g)", 64, 1, 15, 1),
  f("food-orange", "Orange", "Fruits & Veggies", "1 medium (131g)", 62, 1, 15, 0),
  f("food-grapes", "Red Grapes", "Fruits & Veggies", "1 cup (151g)", 104, 1, 27, 0),
  f("food-mango", "Mango Chunks", "Fruits & Veggies", "1 cup (165g)", 99, 1, 25, 1),
  f("food-pineapple", "Pineapple Chunks", "Fruits & Veggies", "1 cup (165g)", 82, 1, 22, 0),
  f("food-broccoli", "Steamed Broccoli", "Fruits & Veggies", "1 cup (156g)", 55, 4, 11, 1),
  f("food-spinach", "Raw Baby Spinach", "Fruits & Veggies", "2 cups (60g)", 14, 2, 2, 0),
  f("food-mixed-greens", "Mixed Salad Greens", "Fruits & Veggies", "2 cups (60g)", 15, 1, 3, 0),
  f("food-bell-pepper", "Red Bell Pepper", "Fruits & Veggies", "1 medium (119g)", 37, 1, 7, 0),
  f("food-asparagus", "Roasted Asparagus", "Fruits & Veggies", "6 spears (90g)", 20, 2, 4, 0),
  f("food-carrots", "Baby Carrots", "Fruits & Veggies", "3 oz (85g)", 35, 1, 8, 0),
  f("food-green-beans", "Green Beans", "Fruits & Veggies", "1 cup cooked", 44, 2, 10, 0),
  f("food-zucchini", "Zucchini", "Fruits & Veggies", "1 medium (196g)", 33, 2, 6, 1),
  f("food-cherry-tomatoes", "Cherry Tomatoes", "Fruits & Veggies", "1 cup (149g)", 27, 1, 6, 0),

  // Fats & Nuts (11)
  f("food-peanut-butter", "Peanut Butter", "Fats & Nuts", "2 tbsp (32g)", 190, 7, 7, 16),
  f("food-almond-butter", "Almond Butter", "Fats & Nuts", "2 tbsp (32g)", 196, 7, 6, 18),
  f("food-avocado", "Avocado", "Fats & Nuts", "1/2 medium (75g)", 120, 2, 6, 11),
  f("food-olive-oil", "Extra Virgin Olive Oil", "Fats & Nuts", "1 tbsp (15ml)", 119, 0, 0, 14),
  f("food-butter", "Salted Butter", "Fats & Nuts", "1 tbsp (14g)", 102, 0, 0, 12),
  f("food-almonds", "Raw Almonds", "Fats & Nuts", "1 oz (~23 nuts)", 164, 6, 6, 14),
  f("food-walnuts", "Walnut Halves", "Fats & Nuts", "1 oz (28g)", 185, 4, 4, 18),
  f("food-cashews", "Roasted Cashews", "Fats & Nuts", "1 oz (28g)", 157, 5, 9, 12),
  f("food-chia-seeds", "Chia Seeds", "Fats & Nuts", "2 tbsp (28g)", 138, 5, 12, 9),
  f("food-hummus", "Classic Hummus", "Fats & Nuts", "2 tbsp (30g)", 70, 2, 4, 5),
  f("food-guacamole", "Guacamole", "Fats & Nuts", "2 tbsp (30g)", 50, 1, 3, 4),

  // Snacks & Drinks (11)
  f("food-protein-bar", "Protein Bar", "Snacks & Drinks", "1 bar (60g)", 210, 20, 21, 7),
  f("food-fairlife-shake", "Ready-to-Drink Protein Shake", "Snacks & Drinks", "1 bottle (340ml)", 150, 30, 4, 3),
  f("food-dark-chocolate", "Dark Chocolate (70%+)", "Snacks & Drinks", "1 oz (28g)", 170, 2, 13, 12),
  f("food-honey", "Raw Honey", "Snacks & Drinks", "1 tbsp (21g)", 64, 0, 17, 0),
  f("food-popcorn", "Air-Popped Popcorn", "Snacks & Drinks", "3 cups (24g)", 93, 3, 19, 1),
  f("food-pretzels", "Salted Pretzels", "Snacks & Drinks", "1 oz (28g)", 108, 3, 22, 1),
  f("food-trail-mix", "Nut & Berry Trail Mix", "Snacks & Drinks", "1/4 cup (35g)", 170, 5, 15, 11),
  f("food-oat-latte", "Iced Oat Milk Latte", "Snacks & Drinks", "12 oz", 130, 3, 16, 5),
  f("food-cold-brew", "Black Cold Brew Coffee", "Snacks & Drinks", "12 oz", 5, 0, 0, 0),
  f("food-electrolyte-drink", "Electrolyte Sports Drink", "Snacks & Drinks", "16 oz bottle", 80, 0, 21, 0),
  f("food-orange-juice", "100% Orange Juice", "Snacks & Drinks", "1 cup (240ml)", 112, 2, 26, 0),
];

// ─── Helper Functions ─────────────────────────────────────────────────────────

export function scaleMacros(
  item: { calories: number; protein: number; carbs: number; fat: number },
  servings: number
): { calories: number; protein: number; carbs: number; fat: number } {
  const s = Math.max(0.05, servings);
  return {
    calories: Math.round(item.calories * s),
    protein: Math.round(item.protein * s),
    carbs: Math.round(item.carbs * s),
    fat: Math.round(item.fat * s),
  };
}

export function computePresetGoals(
  calories: number,
  mode: NutritionGoalMode
): NutritionGoals {
  const safeCal = Math.max(800, Math.round(calories));
  // Split ratios by goal mode (Protein 4 kcal/g, Carbs 4 kcal/g, Fat 9 kcal/g)
  const splits: Record<NutritionGoalMode, { pPct: number; cPct: number; fPct: number }> = {
    cut:       { pPct: 0.35, cPct: 0.38, fPct: 0.27 },
    maintain:  { pPct: 0.30, cPct: 0.43, fPct: 0.27 },
    lean_bulk: { pPct: 0.28, cPct: 0.48, fPct: 0.24 },
    custom:    { pPct: 0.30, cPct: 0.43, fPct: 0.27 },
  };
  const sp = splits[mode];
  return {
    calories: safeCal,
    protein: Math.round((safeCal * sp.pPct) / 4),
    carbs: Math.round((safeCal * sp.cPct) / 4),
    fat: Math.round((safeCal * sp.fPct) / 9),
    mode,
  };
}
