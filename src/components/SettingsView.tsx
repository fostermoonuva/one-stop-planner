import { useState, useEffect } from "react";
import { Bell, LogOut, Moon, Sun, User, Sliders, Check, Dumbbell, Download, Calendar, Wallet, RotateCcw } from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";
import type { NutritionGoals } from "../data/commonFoods";
import type { PlannerDataPayload } from "../lib/plannerStorage";
import type { CalMeal, CalWorkout, Screen } from "../app/App";
import type { Account, BudgetTransaction, Category } from "./BudgetView";
import {
  exportFullBackupJson,
  exportBudgetTransactionsCsv,
  exportWorkoutHistoryCsv,
  exportNutritionLogCsv,
} from "../lib/dataExport";
import {
  getPreferredWeeklyReviewDay,
  setPreferredWeeklyReviewDay,
} from "../lib/insightsEngine";
import {
  isPushSupported,
  getNotificationPermission,
  subscribeToPush,
  savePushSubscription,
  removePushSubscription,
  loadPushSubscription,
  sendTestNotification,
  getVapidPublicKey,
  type PushNotificationState,
} from "../lib/pushNotifications";
import { supabase } from "../lib/supabase";
import type { EventAlertOption, TaskAlertOption, NotificationSettings } from "./AccountMenu";
import { CustomTimePicker } from "./ui/CustomTimePicker";

export interface SettingsViewProps {
  username: string;
  userId: string;
  syncStatus: "idle" | "saving" | "error";
  darkMode: boolean;
  onToggleDarkMode: () => void;
  notificationSettings?: NotificationSettings | null;
  onSaveNotificationSettings?: (settings: NotificationSettings) => Promise<void> | void;
  bodyWeightLbs?: number | null;
  onChangeBodyWeightLbs?: (lbs: number | null) => void;
  nutritionGoals?: NutritionGoals;
  onUpdateNutritionGoals?: (g: NutritionGoals) => void;
  fullBackupPayload?: PlannerDataPayload;
  budgetTransactions?: BudgetTransaction[];
  categories?: Category[];
  accounts?: Account[];
  calWorkouts?: CalWorkout[];
  calMeals?: CalMeal[];
  externalFeedCount?: number;
  onResetDismissedInsights?: () => void;
  onNavigate?: (s: Screen) => void;
  onSignOut: () => void;
}

const EVENT_ALERT_OPTIONS: { value: EventAlertOption; label: string }[] = [
  { value: "none", label: "None" },
  { value: "at_time", label: "At time of event" },
  { value: "5min", label: "5 mins before" },
  { value: "15min", label: "15 mins before" },
  { value: "30min", label: "30 mins before" },
  { value: "1hour", label: "1 hour before" },
  { value: "1day", label: "1 day before" },
];

const TASK_ALERT_OPTIONS: { value: TaskAlertOption; label: string }[] = [
  { value: "none", label: "None" },
  { value: "at_due", label: "At due time" },
  { value: "15min", label: "15 mins before" },
  { value: "1hour", label: "1 hour before" },
  { value: "9am_due_date", label: "9:00 AM on due date" },
];

export function SettingsView({
  username,
  userId,
  syncStatus,
  darkMode,
  onToggleDarkMode,
  notificationSettings,
  onSaveNotificationSettings,
  bodyWeightLbs,
  onChangeBodyWeightLbs,
  nutritionGoals,
  onUpdateNutritionGoals,
  fullBackupPayload,
  budgetTransactions = [],
  categories = [],
  accounts = [],
  calWorkouts = [],
  calMeals = [],
  externalFeedCount = 0,
  onResetDismissedInsights,
  onNavigate,
  onSignOut,
}: SettingsViewProps) {
  const [reviewDay, setReviewDay] = useState<number>(() => getPreferredWeeklyReviewDay());
  const [weightUnitPref, setWeightUnitPref] = useState<"lbs" | "kg">(() => {
    try {
      return localStorage.getItem("osp_weight_unit") === "kg" ? "kg" : "lbs";
    } catch {
      return "lbs";
    }
  });
  const [budgetPrefs, setBudgetPrefs] = useState<{ defaultIncludeSurplus: boolean; rolloverMode: "surplus_only" | "include_deficit" }>(() => {
    try {
      const raw = localStorage.getItem("osp_budget_prefs");
      if (raw) return JSON.parse(raw);
    } catch {
      /* ignore */
    }
    return { defaultIncludeSurplus: false, rolloverMode: "surplus_only" };
  });
  const [resetDone, setResetDone] = useState(false);

  const updateBudgetPrefs = (patch: Partial<typeof budgetPrefs>) => {
    setBudgetPrefs(prev => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem("osp_budget_prefs", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const initials = username.slice(0, 2).toUpperCase();
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [localSettings, setLocalSettings] = useState<NotificationSettings>({
    eventDefaultAlert: "15min",
    taskDefaultAlert: "15min",
    goalDailyReminderTime: null,
    budgetAlert80Percent: true,
    budgetAlertUpcomingBills: true,
  });

  // Push notification state
  const [pushState, setPushState] = useState<PushNotificationState>({
    enabled: false,
    permission: "unsupported",
    subscription: null,
  });
  const [pushLoading, setPushLoading] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushToast, setPushToast] = useState<string | null>(null);
  const [testNotificationSent, setTestNotificationSent] = useState(false);

  useEffect(() => {
    if (notificationSettings) {
      setLocalSettings(notificationSettings);
    }
  }, [notificationSettings]);

  // Optionally read email from active Supabase session if present
  useEffect(() => {
    let mounted = true;
    if (!supabase) return;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (mounted && data.user?.email) {
          setAccountEmail(data.user.email);
        }
      })
      .catch(() => {
        // ignore email fetch errors
      });
    return () => {
      mounted = false;
    };
  }, [userId]);

  // Load push notification state
  useEffect(() => {
    if (!userId || !isPushSupported()) {
      setPushState({
        enabled: false,
        permission: "unsupported",
        subscription: null,
      });
      return;
    }

    loadPushSubscription(userId).then(state => {
      if (Notification.permission === "granted") {
        setPushState({
          ...state,
          permission: "granted",
        });
      } else {
        setPushState(state);
      }
    });
  }, [userId]);

  const handleSave = async () => {
    if (!onSaveNotificationSettings) return;
    setSaving(true);
    setPrefsSaved(false);
    try {
      await onSaveNotificationSettings(localSettings);
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handlePushToggle = async () => {
    if (!isPushSupported()) {
      setPushError("Push notifications are not supported in this browser");
      return;
    }

    setPushLoading(true);
    setPushError(null);
    setPushToast(null);
    setTestNotificationSent(false);

    try {
      if (pushState.enabled) {
        await removePushSubscription(userId);
        setPushState({
          enabled: false,
          permission: getNotificationPermission(),
          subscription: null,
        });
        setPushLoading(false);
        return;
      }

      // iOS Safari requirement: Request permission and subscribe SYNCHRONOUSLY inside click gesture
      if (!getVapidPublicKey()) {
        setPushError("Configuration Error: VAPID Public Key missing");
        setPushLoading(false);
        return;
      }

      let permission = Notification.permission;
      if (permission === "default") {
        permission = await Notification.requestPermission();
      }

      if (permission === "granted") {
        const subscription = await subscribeToPush();
        await savePushSubscription(userId, subscription);

        setPushState({
          enabled: true,
          permission: "granted",
          subscription,
        });
        setPushToast("Notifications enabled & subscribed!");
        setTimeout(() => setPushToast(null), 3000);
      } else if (permission === "denied") {
        setPushError(
          "Notifications blocked by iOS. Please go to iPhone Settings > One Stop Planner > Notifications and allow notifications."
        );
        setPushState({
          ...pushState,
          permission: "denied",
          enabled: false,
        });
      } else {
        setPushError("Notification permission was not granted");
      }
    } catch (error: unknown) {
      console.error("Error toggling push notifications:", error);
      let message = "Failed to enable push notifications.";
      if (typeof error === "string") {
        message = error;
      } else if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
        message = error.message;
      } else if (typeof error === "object" && error !== null) {
        message = JSON.stringify(error);
      }
      setPushError(`Push Error: ${message}`);
    } finally {
      setPushLoading(false);
    }
  };

  const handleTestNotification = async () => {
    if (!pushState.enabled) return;

    setPushLoading(true);
    setPushError(null);
    try {
      await sendTestNotification();
      setTestNotificationSent(true);
      setTimeout(() => setTestNotificationSent(false), 3000);
    } catch (error) {
      console.error("Error sending test notification:", error);
      setPushError("Failed to send test notification");
    } finally {
      setPushLoading(false);
    }
  };

  const inputCls =
    "w-full rounded-xl px-3.5 py-2.5 text-sm bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]";

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Header ── */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 border-b border-[var(--divider)]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
          Account & Settings
        </p>
        <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
          Settings
        </h1>
      </div>

      {/* ── Scrollable Settings Content ── */}
      <div
        className="flex-1 overflow-y-auto px-4 md:px-2 pb-12"
        style={{ scrollbarWidth: "none" }}
      >
        <div className="max-w-3xl divide-y divide-[var(--divider)]">
          {/* ── 1. Profile & Account ── */}
          <section className="py-6 space-y-4">
            <div className="flex items-center gap-2">
              <User size={15} className="text-[#76ABAE]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Profile & Account
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-full flex items-center justify-center text-base font-bold bg-[#76ABAE]/20 text-[#76ABAE] border border-[#76ABAE]/30 flex-shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="text-lg font-bold text-[#303841] dark:text-[#EFE8DD] capitalize truncate">
                    {username}
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] truncate">
                    {accountEmail && !accountEmail.endsWith(".local")
                      ? accountEmail
                      : `@${username}`}
                  </p>
                </div>
              </div>

              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                style={{ color: syncStatus === "error" ? "#FF5722" : "#76ABAE" }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: syncStatus === "error" ? "#FF5722" : "#76ABAE" }}
                />
                {syncStatus === "saving"
                  ? "Saving…"
                  : syncStatus === "error"
                  ? "Sync issue — retrying"
                  : "Synced to your account"}
              </span>
            </div>
          </section>

          {/* ── 2. Appearance ── */}
          <section className="py-6 space-y-4">
            <div className="flex items-center gap-2">
              {darkMode ? (
                <Moon size={15} className="text-[#76ABAE]" />
              ) : (
                <Sun size={15} className="text-[#D99B43]" />
              )}
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Appearance
              </p>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                  {darkMode ? "Dark Mode (Deep Navy)" : "Light Mode (Warm Cream)"}
                </p>
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                  Switch between Warm Cream and Deep Navy themes across all views
                </p>
              </div>

              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className="relative w-12 h-7 rounded-full transition-colors flex-shrink-0"
                style={{ backgroundColor: darkMode ? "#76ABAE" : "rgba(48, 56, 65, 0.18)" }}
              >
                <div
                  className="absolute top-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
                  style={{
                    transform: darkMode ? "translateX(24px)" : "translateX(4px)",
                  }}
                />
              </button>
            </div>
          </section>

          {/* ── 2b. Workout & Calorie Estimator Preferences ── */}
          {onChangeBodyWeightLbs && (
            <section className="py-6 space-y-4">
              <div className="flex items-center gap-2">
                <Dumbbell size={15} className="text-[#FF5722]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Workout Estimator
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Body Weight (lbs)
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Used to improve MET-based workout calorie estimates (defaults to 165 lbs if left blank)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={50}
                    max={600}
                    placeholder="165"
                    value={bodyWeightLbs ?? ""}
                    onChange={e => {
                      const raw = e.target.value;
                      if (raw === "") {
                        onChangeBodyWeightLbs(null);
                      } else {
                        const n = Number(raw);
                        if (Number.isFinite(n) && n > 0) onChangeBodyWeightLbs(n);
                      }
                    }}
                    className="w-28 rounded-xl px-3.5 py-2 text-sm font-semibold tabular-nums bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]"
                  />
                  <span className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]">lbs</span>
                </div>
              </div>
            </section>
          )}

          {/* ── 3. Push Notifications ── */}
          <section className="py-6 space-y-4">
            <div className="flex items-center gap-2">
              <Bell size={15} className="text-[#76ABAE]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Notifications
              </p>
            </div>

            {isPushSupported() ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      Web & Mobile Push Notifications
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                      Receive timely alerts for upcoming events, tasks, habits, and budget limits
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handlePushToggle}
                    disabled={pushLoading}
                    aria-label="Toggle Push Notifications"
                    className={`relative w-12 h-7 rounded-full transition-colors flex-shrink-0 ${
                      pushState.enabled
                        ? "bg-[#76ABAE]"
                        : pushState.permission === "denied"
                        ? "bg-[#FF5722]/50"
                        : "bg-[#303841]/15 dark:bg-[#EFE8DD]/15"
                    }`}
                  >
                    <div
                      className="absolute top-1 w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
                      style={{
                        transform: pushState.enabled ? "translateX(24px)" : "translateX(4px)",
                      }}
                    />
                  </button>
                </div>

                {pushError && (
                  <div className="rounded-xl p-3 bg-[#FF5722]/10 border border-[#FF5722]/30">
                    <p className="text-xs text-[#FF5722] leading-relaxed">{pushError}</p>
                  </div>
                )}

                {pushToast && (
                  <div className="rounded-xl p-3 bg-[#76ABAE]/15 border border-[#76ABAE]/30">
                    <p className="text-xs text-[#76ABAE] leading-relaxed">{pushToast}</p>
                  </div>
                )}

                {pushState.enabled && (
                  <button
                    type="button"
                    onClick={handleTestNotification}
                    disabled={pushLoading}
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/25 transition-colors disabled:opacity-50"
                  >
                    {testNotificationSent
                      ? "✓ Test notification sent!"
                      : pushLoading
                      ? "Sending..."
                      : "Send Test Notification"}
                  </button>
                )}

                {!pushState.enabled && pushState.permission !== "denied" && (
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    {pushState.permission === "granted"
                      ? "Permission granted — toggle on to subscribe this device."
                      : "Toggle on to subscribe this device for push alerts."}
                  </p>
                )}

                {!pushState.enabled && typeof window !== "undefined" && !("Notification" in window) && (
                  <p className="text-xs text-[#D99B43] italic">
                    To enable notifications on iOS, please add this app to your Home Screen first.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                Push notifications are not supported in this browser context. On iOS, add One Stop Planner to your Home Screen to enable push alerts.
              </p>
            )}
          </section>

          {/* ── 4. Additional Preferences (Default Alert Rules) ── */}
          <section className="py-6 space-y-5">
            <div className="flex items-center gap-2">
              <Sliders size={15} className="text-[#4D6D82]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Default Alert Preferences
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Events Default
                </p>
                <select
                  value={localSettings.eventDefaultAlert}
                  onChange={e =>
                    setLocalSettings({
                      ...localSettings,
                      eventDefaultAlert: e.target.value as EventAlertOption,
                    })
                  }
                  className={inputCls}
                >
                  {EVENT_ALERT_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Tasks Default
                </p>
                <select
                  value={localSettings.taskDefaultAlert}
                  onChange={e =>
                    setLocalSettings({
                      ...localSettings,
                      taskDefaultAlert: e.target.value as TaskAlertOption,
                    })
                  }
                  className={inputCls}
                >
                  {TASK_ALERT_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Goals / Habits Daily Reminder
              </p>
              <CustomTimePicker
                value={localSettings.goalDailyReminderTime || ""}
                onChange={val =>
                  setLocalSettings({
                    ...localSettings,
                    goalDailyReminderTime: val || null,
                  })
                }
                clearable
                placeholder="No daily reminder"
                className="max-w-xs"
              />
              {localSettings.goalDailyReminderTime && (
                <p className="mt-1 text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  Remind me daily at {localSettings.goalDailyReminderTime}
                </p>
              )}
            </div>

            <div className="space-y-3 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Budget Alerts
              </p>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                  Alert when approaching 80% of category limit
                </span>
                <div className="relative flex-shrink-0">
                  <input
                    type="checkbox"
                    checked={localSettings.budgetAlert80Percent}
                    onChange={e =>
                      setLocalSettings({
                        ...localSettings,
                        budgetAlert80Percent: e.target.checked,
                      })
                    }
                    className="sr-only"
                  />
                  <div
                    className="w-10 h-6 rounded-full transition-colors"
                    style={{
                      backgroundColor: localSettings.budgetAlert80Percent
                        ? "#76ABAE"
                        : "rgba(154,165,177,.3)",
                    }}
                  >
                    <div
                      className="w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
                      style={{
                        transform: localSettings.budgetAlert80Percent
                          ? "translateX(20px)"
                          : "translateX(4px)",
                        marginTop: 4,
                      }}
                    />
                  </div>
                </div>
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                  Alert on upcoming recurring bills/subscriptions (1 day before)
                </span>
                <div className="relative flex-shrink-0">
                  <input
                    type="checkbox"
                    checked={localSettings.budgetAlertUpcomingBills}
                    onChange={e =>
                      setLocalSettings({
                        ...localSettings,
                        budgetAlertUpcomingBills: e.target.checked,
                      })
                    }
                    className="sr-only"
                  />
                  <div
                    className="w-10 h-6 rounded-full transition-colors"
                    style={{
                      backgroundColor: localSettings.budgetAlertUpcomingBills
                        ? "#76ABAE"
                        : "rgba(154,165,177,.3)",
                    }}
                  >
                    <div
                      className="w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
                      style={{
                        transform: localSettings.budgetAlertUpcomingBills
                          ? "translateX(20px)"
                          : "translateX(4px)",
                        marginTop: 4,
                      }}
                    />
                  </div>
                </div>
              </label>
            </div>

            {onSaveNotificationSettings && (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-6 py-2.5 rounded-full font-bold text-sm text-white bg-[#FF5722] hover:bg-[#E64A19] disabled:opacity-50 active:scale-[0.98] transition-all"
                >
                  {saving ? "Saving…" : "Save Preferences"}
                </button>
                {prefsSaved && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#76ABAE]">
                    <Check size={14} /> Saved
                  </span>
                )}
              </div>
            )}
          </section>

          {/* ── 4B. Unified Module Preferences Hub ── */}
          <section className="py-6 space-y-6">
            <div className="flex items-center gap-2">
              <Sliders size={15} className="text-[#76ABAE]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Module Preferences
              </p>
            </div>

            {/* Calendar */}
            <div className="space-y-2 pb-5 border-b border-[var(--divider)]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                  <Calendar size={14} className="text-[#4D6D82]" /> Calendar
                </span>
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate("calendar")}
                    className="text-xs font-semibold text-[#76ABAE] hover:underline"
                  >
                    Open Calendar →
                  </button>
                )}
              </div>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                Workload thresholds: Light (≤ 2h) · Moderate (2–6h) · Busy (&gt; 6h) · External .ics feeds: {externalFeedCount}
              </p>
            </div>

            {/* Fitness & Nutrition Targets */}
            {nutritionGoals && onUpdateNutritionGoals && (
              <div className="space-y-3 pb-5 border-b border-[var(--divider)]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    <Dumbbell size={14} className="text-[#FF5722]" /> Fitness & Nutrition Targets
                  </span>
                  <div className="flex gap-1">
                    {(["lbs", "kg"] as const).map(u => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => {
                          setWeightUnitPref(u);
                          try { localStorage.setItem("osp_weight_unit", u); } catch { /* ignore */ }
                        }}
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          weightUnitPref === u
                            ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                            : "border-[var(--divider)] text-[#5B6570]"
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {[
                    { label: "Calories", val: nutritionGoals.calories, key: "calories" as const },
                    { label: "Protein (g)", val: nutritionGoals.protein, key: "protein" as const },
                    { label: "Carbs (g)", val: nutritionGoals.carbs, key: "carbs" as const },
                    { label: "Fat (g)", val: nutritionGoals.fat, key: "fat" as const },
                    { label: "Water (cups)", val: nutritionGoals.hydrationGoalCups ?? 8, key: "hydrationGoalCups" as const },
                  ].map(f => (
                    <div key={f.key}>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                        {f.label}
                      </p>
                      <input
                        type="number"
                        min={1}
                        value={f.val || ""}
                        onChange={e =>
                          onUpdateNutritionGoals({
                            ...nutritionGoals,
                            [f.key]: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className={`${inputCls} text-center font-bold tabular-nums`}
                      />
                    </div>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-3 cursor-pointer text-xs text-[#303841] dark:text-[#EFE8DD]">
                  <span>Count workout burn toward daily calorie target (Net Calories)</span>
                  <input
                    type="checkbox"
                    checked={nutritionGoals.countWorkoutBurnTowardGoal !== false}
                    onChange={e =>
                      onUpdateNutritionGoals({
                        ...nutritionGoals,
                        countWorkoutBurnTowardGoal: e.target.checked,
                      })
                    }
                    className="accent-[#76ABAE] w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>
            )}

            {/* Budget Preferences */}
            <div className="space-y-3 pb-5 border-b border-[var(--divider)]">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                <Wallet size={14} className="text-[#76ABAE]" /> Budget Preferences
              </span>
              <label className="flex items-center justify-between gap-3 cursor-pointer text-xs text-[#303841] dark:text-[#EFE8DD]">
                <span>Default: Include previous month surplus rollover</span>
                <input
                  type="checkbox"
                  checked={budgetPrefs.defaultIncludeSurplus}
                  onChange={e => updateBudgetPrefs({ defaultIncludeSurplus: e.target.checked })}
                  className="accent-[#76ABAE] w-4 h-4 cursor-pointer"
                />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">Rollover mode</span>
                <div className="flex gap-1.5">
                  {(
                    [
                      ["surplus_only", "Surplus Only"],
                      ["include_deficit", "Include Deficits"],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateBudgetPrefs({ rolloverMode: val })}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${
                        budgetPrefs.rolloverMode === val
                          ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                          : "border-[var(--divider)] text-[#5B6570]"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Insights & Reviews */}
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                <CompassStarLogo variant="outline" size={14} strokeWidth={1.8} /> Insights & Reviews
              </span>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">Weekly Review Day</span>
                  <select
                    value={reviewDay}
                    onChange={e => {
                      const next = Number(e.target.value);
                      setReviewDay(next);
                      setPreferredWeeklyReviewDay(next);
                    }}
                    className="rounded-xl px-3 py-1.5 text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                  >
                    {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </div>

                {onResetDismissedInsights && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetDismissedInsights();
                      setResetDone(true);
                      window.setTimeout(() => setResetDone(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
                  >
                    <RotateCcw size={12} className="text-[#76ABAE]" />
                    {resetDone ? "Dismissed Reset ✓" : "Reset Dismissed Insights"}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* ── 4C. Data & Backup ── */}
          <section className="py-6 space-y-4">
            <div className="flex items-center gap-2">
              <Download size={15} className="text-[#FF5722]" />
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Data & Backup
              </p>
            </div>
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
              Download a full JSON snapshot or Excel/Sheets-compatible CSV exports of your logs.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {fullBackupPayload && (
                <button
                  type="button"
                  onClick={() => exportFullBackupJson(fullBackupPayload)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold bg-[#FF5722] hover:bg-[#E64A19] text-white active:scale-[0.98]"
                >
                  <Download size={13} /> Export Full Backup (JSON)
                </button>
              )}
              <button
                type="button"
                onClick={() => exportBudgetTransactionsCsv(budgetTransactions, categories, accounts)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
              >
                <Download size={13} className="text-[#76ABAE]" /> Budget Transactions (.csv)
              </button>
              <button
                type="button"
                onClick={() => exportWorkoutHistoryCsv(calWorkouts, bodyWeightLbs ?? undefined)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
              >
                <Download size={13} className="text-[#FF5722]" /> Workout History (.csv)
              </button>
              <button
                type="button"
                onClick={() => exportNutritionLogCsv(calMeals)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
              >
                <Download size={13} className="text-[#E67E5A]" /> Nutrition Log (.csv)
              </button>
            </div>
          </section>

          {/* ── 5. Account Actions ── */}
          <section className="py-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">Sign Out</p>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                Sign out of your current session on this device
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold text-sm bg-[#FF5722]/12 text-[#FF5722] hover:bg-[#FF5722]/20 active:scale-[0.98] transition-all"
            >
              <LogOut size={15} />
              Sign out
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
