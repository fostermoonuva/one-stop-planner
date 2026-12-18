// ─── Natural-Language Query Parser & Free Online Food Search ─────────────────
// Queries USDA FoodData Central (DEMO_KEY or VITE_USDA_API_KEY) with
// Open Food Facts as an automatic secondary/fallback source.

export type ParsedFoodUnit =
  | "g"
  | "oz"
  | "ml"
  | "cup"
  | "tbsp"
  | "tsp"
  | "serving"
  | "slice"
  | "bowl"
  | "piece";

export interface ParsedFoodQuery {
  raw: string;
  quantity: number;
  unit: ParsedFoodUnit;
  hasExplicitQuantity: boolean;
  foodQuery: string;
}

export interface OnlineFoodResult {
  id: string;
  name: string;
  brand?: string;
  servingSize: number;
  servingUnit: string;
  servingGrams?: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  source: "USDA" | "OpenFoodFacts";
}

const UNIT_ALIASES: Record<string, ParsedFoodUnit> = {
  g: "g",
  gram: "g",
  grams: "g",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  ml: "ml",
  milliliter: "ml",
  milliliters: "ml",
  cup: "cup",
  cups: "cup",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  serving: "serving",
  servings: "serving",
  srv: "serving",
  slice: "slice",
  slices: "slice",
  bowl: "bowl",
  bowls: "bowl",
  piece: "piece",
  pieces: "piece",
};

function parseNumberOrFraction(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  // Mixed fraction e.g. "1 1/2"
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den > 0) return whole + num / den;
  }
  // Simple fraction e.g. "1/2"
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return num / den;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parses natural-language food queries:
 * - "2 cups of honey nut cheerios" -> { quantity: 2, unit: "cup", foodQuery: "honey nut cheerios" }
 * - "150g grilled chicken"         -> { quantity: 150, unit: "g", foodQuery: "grilled chicken" }
 * - "1/2 tbsp peanut butter"       -> { quantity: 0.5, unit: "tbsp", foodQuery: "peanut butter" }
 * - "banana"                       -> { quantity: 1, unit: "serving", foodQuery: "banana" }
 */
export function parseFoodQuery(input: string): ParsedFoodQuery {
  const raw = input.trim();
  if (!raw) {
    return {
      raw: "",
      quantity: 1,
      unit: "serving",
      hasExplicitQuantity: false,
      foodQuery: "",
    };
  }

  // Match leading quantity (mixed frac, simple frac, or decimal/int), optional unit (with or without space), optional "of"
  const pattern =
    /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(grams?|g|ounces?|oz|milliliters?|ml|cups?|tablespoons?|tbsp|teaspoons?|tsp|servings?|srv|slices?|bowls?|pieces?)?\b\s*(?:of\s+)?(.*)$/i;

  const m = raw.match(pattern);
  if (m) {
    const qty = parseNumberOrFraction(m[1]);
    const unitRaw = (m[2] || "").toLowerCase();
    const rest = (m[3] || "").trim();
    if (qty && rest.length > 0) {
      const normalizedUnit: ParsedFoodUnit = unitRaw
        ? UNIT_ALIASES[unitRaw] ?? "serving"
        : "serving";
      return {
        raw,
        quantity: qty,
        unit: normalizedUnit,
        hasExplicitQuantity: true,
        foodQuery: rest,
      };
    }
  }

  return {
    raw,
    quantity: 1,
    unit: "serving",
    hasExplicitQuantity: false,
    foodQuery: raw,
  };
}

// ─── Unit Conversion Helpers ─────────────────────────────────────────────────

const APPROX_GRAMS_PER_UNIT: Record<ParsedFoodUnit, number | null> = {
  g: 1,
  ml: 1,
  oz: 28.35,
  cup: 240,
  tbsp: 15,
  tsp: 5,
  bowl: 300,
  slice: 30,
  piece: null,
  serving: null,
};

/**
 * Computes the serving multiplier relative to an OnlineFoodResult's base serving
 * when the user requests `qty` of `unit`.
 */
export function computeServingMultiplierForUnit(
  food: OnlineFoodResult,
  qty: number,
  unit: ParsedFoodUnit
): number {
  const safeQty = Math.max(0.1, qty || 1);
  if (unit === "serving") return safeQty;

  const baseUnitNorm =
    UNIT_ALIASES[food.servingUnit.trim().toLowerCase()] ?? "serving";

  // Direct match on same unit
  if (unit === baseUnitNorm && food.servingSize > 0) {
    return Number((safeQty / food.servingSize).toFixed(3));
  }

  // Convert via grams if product servingGrams is known
  const targetGrams = APPROX_GRAMS_PER_UNIT[unit];
  if (targetGrams !== null && food.servingGrams && food.servingGrams > 0) {
    return Number(((safeQty * targetGrams) / food.servingGrams).toFixed(3));
  }

  return safeQty;
}

// ─── USDA FoodData Central Search ────────────────────────────────────────────

interface UsdaNutrient {
  nutrientId?: number;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

interface UsdaFoodItem {
  fdcId: number;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  foodNutrients?: UsdaNutrient[];
}

function getUsdaNutrient(nutrients: UsdaNutrient[] | undefined, ids: number[]): number {
  if (!nutrients?.length) return 0;
  for (const id of ids) {
    const found = nutrients.find(n => n.nutrientId === id && typeof n.value === "number");
    if (found && typeof found.value === "number") return found.value;
  }
  return 0;
}

function formatTitleCase(text: string): string {
  if (!text) return "";
  if (text !== text.toUpperCase()) return text.trim();
  return text
    .toLowerCase()
    .replace(/\b\w/g, ch => ch.toUpperCase())
    .trim();
}

async function searchUsda(query: string, signal?: AbortSignal): Promise<OnlineFoodResult[]> {
  const apiKey =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_USDA_API_KEY || "DEMO_KEY";
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(
    query
  )}&pageSize=12&dataType=Branded,Foundation,SR%20Legacy&api_key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`USDA lookup failed (${res.status})`);
  }
  const json = (await res.json()) as { foods?: UsdaFoodItem[] };
  const foods = json.foods ?? [];

  return foods
    .map((f): OnlineFoodResult | null => {
      const name = formatTitleCase(f.description || "");
      if (!name) return null;

      // USDA nutrient IDs: 1008 Energy (kcal), 1003 Protein, 1005 Carbs, 1004 Total Fat
      const kcalPer100 = getUsdaNutrient(f.foodNutrients, [1008, 2047, 2048]);
      const proPer100 = getUsdaNutrient(f.foodNutrients, [1003]);
      const carbPer100 = getUsdaNutrient(f.foodNutrients, [1005]);
      const fatPer100 = getUsdaNutrient(f.foodNutrients, [1004]);

      const rawUnit = (f.servingSizeUnit || "g").toLowerCase();
      const hasServingSize = typeof f.servingSize === "number" && f.servingSize > 0;
      const servingGrams =
        hasServingSize && (rawUnit === "g" || rawUnit === "ml")
          ? f.servingSize!
          : hasServingSize && rawUnit === "oz"
          ? Math.round(f.servingSize! * 28.35)
          : 100;

      // USDA Foundation/SR Legacy returns per 100g; Branded returns label serving in some fields or per 100g.
      // Using servingGrams / 100 scales per-100g values cleanly.
      const scaleFactor = servingGrams / 100;
      const servingSize = hasServingSize ? Number(f.servingSize!.toFixed(1)) : 100;
      const servingUnit = hasServingSize ? rawUnit : "g";

      return {
        id: `usda-${f.fdcId}`,
        name,
        brand: f.brandName || f.brandOwner ? formatTitleCase(f.brandName || f.brandOwner || "") : undefined,
        servingSize,
        servingUnit,
        servingGrams,
        calories: Math.max(0, Math.round(kcalPer100 * scaleFactor)),
        protein: Math.max(0, Math.round(proPer100 * scaleFactor)),
        carbs: Math.max(0, Math.round(carbPer100 * scaleFactor)),
        fat: Math.max(0, Math.round(fatPer100 * scaleFactor)),
        source: "USDA",
      };
    })
    .filter((item): item is OnlineFoodResult => item !== null && item.calories >= 0);
}

// ─── Open Food Facts Search (Keyless Secondary/Fallback) ─────────────────────

interface OffProduct {
  code?: string;
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: Record<string, number | undefined>;
}

async function searchOpenFoodFacts(
  query: string,
  signal?: AbortSignal
): Promise<OnlineFoodResult[]> {
  const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
    query
  )}&search_simple=1&action=process&json=1&page_size=12`;

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Open Food Facts lookup failed (${res.status})`);
  }
  const json = (await res.json()) as { products?: OffProduct[] };
  const products = json.products ?? [];

  return products
    .map((p, idx): OnlineFoodResult | null => {
      const name = (p.product_name || "").trim();
      if (!name) return null;
      const n = p.nutriments ?? {};

      const kcalServing = n["energy-kcal_serving"];
      const kcal100 = n["energy-kcal_100g"] ?? (n["energy_100g"] ? n["energy_100g"] / 4.184 : 0);
      const useServing = typeof kcalServing === "number" && kcalServing > 0;

      const parsedServingGrams =
        typeof p.serving_quantity === "number"
          ? p.serving_quantity
          : typeof p.serving_quantity === "string"
          ? Number(p.serving_quantity) || undefined
          : undefined;

      return {
        id: `off-${p.code || idx}`,
        name,
        brand: p.brands ? p.brands.split(",")[0].trim() : undefined,
        servingSize: useServing && parsedServingGrams ? parsedServingGrams : 100,
        servingUnit: useServing ? (p.serving_size || "serving") : "g",
        servingGrams: useServing ? parsedServingGrams ?? 100 : 100,
        calories: Math.max(0, Math.round(useServing ? kcalServing! : kcal100 || 0)),
        protein: Math.max(
          0,
          Math.round((useServing ? n["proteins_serving"] : n["proteins_100g"]) || 0)
        ),
        carbs: Math.max(
          0,
          Math.round((useServing ? n["carbohydrates_serving"] : n["carbohydrates_100g"]) || 0)
        ),
        fat: Math.max(
          0,
          Math.round((useServing ? n["fat_serving"] : n["fat_100g"]) || 0)
        ),
        source: "OpenFoodFacts",
      };
    })
    .filter((item): item is OnlineFoodResult => item !== null);
}

// ─── Unified Search Entry Point ──────────────────────────────────────────────

export interface OnlineFoodSearchResponse {
  parsed: ParsedFoodQuery;
  results: OnlineFoodResult[];
  sourceUsed: "USDA" | "OpenFoodFacts" | "none";
  error?: string;
}

export async function searchOnlineFoods(
  rawQuery: string,
  signal?: AbortSignal
): Promise<OnlineFoodSearchResponse> {
  const parsed = parseFoodQuery(rawQuery);
  const cleanQuery = parsed.foodQuery.trim();
  if (cleanQuery.length < 2) {
    return { parsed, results: [], sourceUsed: "none" };
  }

  try {
    const usdaResults = await searchUsda(cleanQuery, signal);
    if (usdaResults.length > 0) {
      return { parsed, results: usdaResults, sourceUsed: "USDA" };
    }
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    // Fall through to Open Food Facts
  }

  try {
    const offResults = await searchOpenFoodFacts(cleanQuery, signal);
    return {
      parsed,
      results: offResults,
      sourceUsed: offResults.length > 0 ? "OpenFoodFacts" : "none",
    };
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") throw err;
    return {
      parsed,
      results: [],
      sourceUsed: "none",
      error: "Could not reach online nutrition databases. Check your connection or use Common Foods / Custom Entry.",
    };
  }
}

/**
 * Fetches a packaged food product from Open Food Facts by UPC/EAN barcode.
 */
export async function lookupFoodByBarcode(barcode: string): Promise<{
  product: OnlineFoodResult | null;
  error?: string;
}> {
  const clean = barcode.replace(/\D/g, "");
  if (clean.length < 6) {
    return { product: null, error: "Please enter a valid barcode (at least 6 digits)." };
  }
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(clean)}.json`
    );
    if (!res.ok) {
      return { product: null, error: `Open Food Facts lookup failed (${res.status}).` };
    }
    const json = (await res.json()) as {
      status?: number;
      product?: OffProduct;
    };
    if (json.status !== 1 || !json.product) {
      return { product: null, error: `No product found for barcode ${clean}.` };
    }
    const p = json.product;
    const name = (p.product_name || "").trim();
    if (!name) {
      return { product: null, error: `Barcode ${clean} matched an incomplete entry.` };
    }
    const n = p.nutriments ?? {};
    const kcalServing = n["energy-kcal_serving"];
    const kcal100 = n["energy-kcal_100g"] ?? (n["energy_100g"] ? n["energy_100g"] / 4.184 : 0);
    const useServing = typeof kcalServing === "number" && kcalServing > 0;
    const parsedServingGrams =
      typeof p.serving_quantity === "number"
        ? p.serving_quantity
        : typeof p.serving_quantity === "string"
        ? Number(p.serving_quantity) || undefined
        : undefined;

    return {
      product: {
        id: `barcode-${clean}`,
        name,
        brand: p.brands ? p.brands.split(",")[0].trim() : undefined,
        servingSize: useServing && parsedServingGrams ? parsedServingGrams : 100,
        servingUnit: useServing ? (p.serving_size || "serving") : "g",
        servingGrams: useServing ? parsedServingGrams ?? 100 : 100,
        calories: Math.max(0, Math.round(useServing ? kcalServing! : kcal100 || 0)),
        protein: Math.max(0, Math.round((useServing ? n["proteins_serving"] : n["proteins_100g"]) || 0)),
        carbs: Math.max(0, Math.round((useServing ? n["carbohydrates_serving"] : n["carbohydrates_100g"]) || 0)),
        fat: Math.max(0, Math.round((useServing ? n["fat_serving"] : n["fat_100g"]) || 0)),
        source: "OpenFoodFacts",
      },
    };
  } catch {
    return {
      product: null,
      error: "Could not reach Open Food Facts. Check your connection or try Custom Entry.",
    };
  }
}
