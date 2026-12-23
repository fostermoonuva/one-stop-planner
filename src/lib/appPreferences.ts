import { supabase } from "./supabase";

export type StartOfWeekPref = "sunday" | "monday";
export type TimeFormatPref = "12h" | "24h";
export type CurrencyPref = "USD" | "EUR" | "GBP" | "CAD" | "AUD";
export type LandingPagePref = "home" | "calendar" | "fitness" | "goals" | "budget" | "insights";
export type ThemeModePref = "light" | "dark" | "system";
export type TextSizePref = "compact" | "default" | "large";

export interface AppPreferences {
  startOfWeek: StartOfWeekPref;
  timeFormat: TimeFormatPref;
  currency: CurrencyPref;
  defaultLandingPage: LandingPagePref;
  themeMode: ThemeModePref;
  textSize: TextSizePref;
  reduceMotion: boolean;
  highContrast: boolean;
  privacyMode: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  restTimerNotifications: boolean;
}

export const APP_PREFERENCES_KEY = "osp_app_preferences";

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  startOfWeek: "sunday",
  timeFormat: "12h",
  currency: "USD",
  defaultLandingPage: "home",
  themeMode: "light",
  textSize: "default",
  reduceMotion: false,
  highContrast: false,
  privacyMode: false,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
  restTimerNotifications: true,
};

export const CURRENCY_META: Record<CurrencyPref, { symbol: string; label: string }> = {
  USD: { symbol: "$", label: "USD ($)" },
  EUR: { symbol: "€", label: "EUR (€)" },
  GBP: { symbol: "£", label: "GBP (£)" },
  CAD: { symbol: "C$", label: "CAD (C$)" },
  AUD: { symbol: "A$", label: "AUD (A$)" },
};

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(APP_PREFERENCES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return { ...DEFAULT_APP_PREFERENCES, ...parsed };
    }
    // Migrate legacy darkMode flag if present
    const legacyDark = localStorage.getItem("darkMode");
    if (legacyDark !== null) {
      return {
        ...DEFAULT_APP_PREFERENCES,
        themeMode: JSON.parse(legacyDark) ? "dark" : "light",
      };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_APP_PREFERENCES };
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(APP_PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    /* quota */
  }
}

export async function syncAppPreferencesToSupabase(prefs: AppPreferences): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.auth.updateUser({
      data: { app_preferences: prefs },
    });
  } catch {
    /* non-fatal */
  }
}

export function applyRootPreferenceClasses(prefs: AppPreferences): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  root.classList.remove("text-scale-compact", "text-scale-default", "text-scale-large");
  root.classList.add(`text-scale-${prefs.textSize}`);

  root.classList.toggle("reduce-motion", Boolean(prefs.reduceMotion));
  root.classList.toggle("high-contrast", Boolean(prefs.highContrast));
  root.classList.toggle("privacy-mode", Boolean(prefs.privacyMode));
}

export function resolveIsDark(themeMode: ThemeModePref): boolean {
  if (themeMode === "dark") return true;
  if (themeMode === "light") return false;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  return false;
}

export function clearNonAuthLocalCache(): void {
  if (typeof localStorage === "undefined") return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    // Preserve Supabase auth tokens (sb-*)
    if (key.startsWith("sb-") || key.includes("supabase.auth")) continue;
    keysToRemove.push(key);
  }
  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }
}
