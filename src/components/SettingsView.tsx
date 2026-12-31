import { useState, useEffect } from "react";
import {
  Bell,
  LogOut,
  Moon,
  Sun,
  Monitor,
  Sliders,
  Check,
  Dumbbell,
  Download,
  Calendar,
  Wallet,
  RotateCcw,
  Globe,
  Shield,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Trash2,
  Database,
  Lock,
} from "lucide-react";
import { CompassStarLogo } from "./CompassStarLogo";
import type { NutritionGoals } from "../data/commonFoods";
import type { WeightLog } from "../lib/healthTypes";
import type { BodyProfile } from "../lib/nutritionEngine";
import { BodyProfilePanel } from "./BodyProfilePanel";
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
import { useOfflineSyncStatus } from "../lib/offlineQueue";
import {
  CURRENCY_META,
  clearNonAuthLocalCache,
  type AppPreferences,
  type CurrencyPref,
  type LandingPagePref,
  type StartOfWeekPref,
  type TextSizePref,
  type ThemeModePref,
  type TimeFormatPref,
} from "../lib/appPreferences";
import type { EventAlertOption, TaskAlertOption, NotificationSettings } from "./AccountMenu";
import { CustomTimePicker } from "./ui/CustomTimePicker";

export interface SettingsViewProps {
  username: string;
  userId: string;
  syncStatus: "idle" | "saving" | "error";
  darkMode: boolean;
  onToggleDarkMode: () => void;
  appPreferences?: AppPreferences;
  onUpdateAppPreferences?: (patch: Partial<AppPreferences>) => void;
  onDisplayNameChange?: (nextName: string) => void;
  notificationSettings?: NotificationSettings | null;
  onSaveNotificationSettings?: (settings: NotificationSettings) => Promise<void> | void;
  bodyWeightLbs?: number | null;
  onChangeBodyWeightLbs?: (lbs: number | null) => void;
  nutritionGoals?: NutritionGoals;
  onUpdateNutritionGoals?: (g: NutritionGoals) => void;
  bodyProfile?: BodyProfile;
  onChangeBodyProfile?: (next: BodyProfile) => void;
  weightLogs?: WeightLog[];
  fullBackupPayload?: PlannerDataPayload;
  budgetTransactions?: BudgetTransaction[];
  categories?: Category[];
  accounts?: Account[];
  calWorkouts?: CalWorkout[];
  calMeals?: CalMeal[];
  externalFeedCount?: number;
  onResetDismissedInsights?: () => void;
  showReviewEvents?: boolean;
  reviewEventTime?: string;
  onUpdateReviewCalendarPrefs?: (next: { showReviewEvents?: boolean; reviewEventTime?: string }) => void;
  onReplayTutorial?: () => void;
  onNavigate?: (s: Screen) => void;
  onSignOut: () => void;
}

type SettingsSectionId =
  | "account"
  | "general"
  | "appearance"
  | "sections"
  | "notifications"
  | "data";

const SETTINGS_SECTIONS: { id: SettingsSectionId; label: string; icon: React.ElementType }[] = [
  { id: "account", label: "Account & Security", icon: Shield },
  { id: "general", label: "General & Regional", icon: Globe },
  { id: "appearance", label: "Appearance & Accessibility", icon: Sun },
  { id: "sections", label: "Section Preferences", icon: Sliders },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "data", label: "Data, Sync & Account", icon: Database },
];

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

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative w-11 h-6 rounded-full transition-colors flex-shrink-0 cursor-pointer"
      style={{
        backgroundColor: checked ? "#76ABAE" : "rgba(154,165,177,.32)",
      }}
    >
      <div
        className="absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
        style={{ transform: checked ? "translateX(22px)" : "translateX(4px)" }}
      />
    </button>
  );
}

export function SettingsView({
  username,
  userId,
  syncStatus,
  darkMode,
  onToggleDarkMode,
  appPreferences,
  onUpdateAppPreferences,
  onDisplayNameChange,
  notificationSettings,
  onSaveNotificationSettings,
  bodyWeightLbs,
  onChangeBodyWeightLbs,
  nutritionGoals,
  onUpdateNutritionGoals,
  bodyProfile,
  onChangeBodyProfile,
  weightLogs = [],
  fullBackupPayload,
  budgetTransactions = [],
  categories = [],
  accounts = [],
  calWorkouts = [],
  calMeals = [],
  externalFeedCount = 0,
  onResetDismissedInsights,
  showReviewEvents = true,
  reviewEventTime = "",
  onUpdateReviewCalendarPrefs,
  onReplayTutorial,
  onNavigate,
  onSignOut,
}: SettingsViewProps) {
  const offlineState = useOfflineSyncStatus();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("account");

  // Preferences helper (works gracefully even if parent didn't pass callbacks)
  const prefs: AppPreferences = appPreferences ?? {
    startOfWeek: "sunday",
    timeFormat: "12h",
    currency: "USD",
    defaultLandingPage: "home",
    themeMode: darkMode ? "dark" : "light",
    textSize: "default",
    reduceMotion: false,
    highContrast: false,
    privacyMode: false,
    quietHoursEnabled: false,
    quietHoursStart: "22:00",
    quietHoursEnd: "07:00",
    restTimerNotifications: true,
  };
  const updatePref = (patch: Partial<AppPreferences>) => {
    if (onUpdateAppPreferences) {
      onUpdateAppPreferences(patch);
    } else if (patch.themeMode && (patch.themeMode === "dark") !== darkMode) {
      onToggleDarkMode();
    }
  };

  // Account & Security state
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [profileName, setProfileName] = useState(username);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [emailOpen, setEmailOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [clearConfirm, setClearConfirm] = useState(false);

  // Module accordion state
  const [openModule, setOpenModule] = useState<"calendar" | "fitness" | "budget" | "insights" | null>("fitness");

  // Existing module state
  const [reviewDay, setReviewDay] = useState<number>(() => getPreferredWeeklyReviewDay());
  const [weightUnitPref, setWeightUnitPref] = useState<"lbs" | "kg">(() => {
    try {
      return localStorage.getItem("osp_weight_unit") === "kg" ? "kg" : "lbs";
    } catch {
      return "lbs";
    }
  });
  const [budgetPrefs, setBudgetPrefs] = useState<{
    defaultIncludeSurplus: boolean;
    rolloverMode: "surplus_only" | "include_deficit";
  }>(() => {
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

  // Notification preferences state
  const [saving, setSaving] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [localSettings, setLocalSettings] = useState<NotificationSettings>({
    eventDefaultAlert: "15min",
    taskDefaultAlert: "15min",
    goalDailyReminderTime: null,
    budgetAlert80Percent: true,
    budgetAlertUpcomingBills: true,
  });

  // Push notification state (preserved untouched)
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
    setProfileName(username);
  }, [username]);

  useEffect(() => {
    if (notificationSettings) {
      setLocalSettings(notificationSettings);
    }
  }, [notificationSettings]);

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

  const scrollToSection = (id: SettingsSectionId) => {
    setActiveSection(id);
    const el = document.getElementById(`settings-section-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Account & Security handlers
  const handleSaveProfileName = async () => {
    const trimmed = profileName.trim();
    if (!trimmed) {
      setProfileFeedback({ type: "err", msg: "Display name cannot be empty." });
      return;
    }
    setProfileSaving(true);
    setProfileFeedback(null);
    try {
      if (supabase) {
        const { error } = await supabase.auth.updateUser({
          data: { full_name: trimmed, username: trimmed },
        });
        if (error) throw error;
      }
      onDisplayNameChange?.(trimmed);
      setProfileFeedback({ type: "ok", msg: "Display name updated!" });
      setTimeout(() => setProfileFeedback(null), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update display name.";
      setProfileFeedback({ type: "err", msg });
    } finally {
      setProfileSaving(false);
    }
  };

  const handleUpdateEmail = async () => {
    const trimmed = newEmail.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setEmailFeedback({ type: "err", msg: "Enter a valid email address." });
      return;
    }
    if (!supabase) {
      setEmailFeedback({ type: "err", msg: "Supabase auth is not configured." });
      return;
    }
    setEmailSaving(true);
    setEmailFeedback(null);
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed });
      if (error) throw error;
      setEmailFeedback({ type: "ok", msg: "Check your new email to confirm the change." });
      setNewEmail("");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update email.";
      setEmailFeedback({ type: "err", msg });
    } finally {
      setEmailSaving(false);
    }
  };

  const handleUpdatePassword = async () => {
    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordFeedback({ type: "err", msg: "Password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: "err", msg: "Passwords do not match." });
      return;
    }
    if (!supabase) {
      setPasswordFeedback({ type: "err", msg: "Supabase auth is not configured." });
      return;
    }
    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setPasswordFeedback({ type: "ok", msg: "Password updated successfully!" });
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => {
        setPasswordFeedback(null);
        setPasswordOpen(false);
      }, 2500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update password.";
      setPasswordFeedback({ type: "err", msg });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleClearLocalCache = () => {
    clearNonAuthLocalCache();
    window.location.reload();
  };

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

  // Push notification handlers (preserved untouched)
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

  const initials = (profileName || username || "?").slice(0, 2).toUpperCase();
  const inputCls =
    "w-full rounded-xl px-3.5 py-2.5 text-sm bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]";

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* ── Header ── */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 border-b border-[var(--divider)]">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
          Account &amp; Settings
        </p>
        <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
          Settings
        </h1>
      </div>

      {/* ── Mobile Horizontal Jump-Pills ── */}
      <div
        className="md:hidden flex gap-1.5 overflow-x-auto px-4 py-2.5 border-b border-[var(--divider)] flex-shrink-0"
        style={{ scrollbarWidth: "none" }}
      >
        {SETTINGS_SECTIONS.map(sec => {
          const Icon = sec.icon;
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => scrollToSection(sec.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                active
                  ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                  : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
              }`}
            >
              <Icon size={12} />
              {sec.label}
            </button>
          );
        })}
      </div>

      {/* ── Main Split Layout ── */}
      <div className="flex-1 overflow-hidden flex">
        {/* Sticky Left Section Nav (Desktop) */}
        <nav className="hidden md:flex flex-col w-56 flex-shrink-0 pr-4 pt-6 gap-1 border-r border-[var(--divider)] overflow-y-auto">
          {SETTINGS_SECTIONS.map(sec => {
            const Icon = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-left transition-colors ${
                  active
                    ? "bg-[#76ABAE]/16 text-[#303841] dark:text-[#EFE8DD]"
                    : "text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] hover:bg-[#F7F3EC]/60 dark:hover:bg-[#26303D]/50"
                }`}
              >
                <Icon size={14} className={active ? "text-[#76ABAE]" : ""} />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Scrollable Content */}
        <div
          className="flex-1 overflow-y-auto px-4 md:pl-8 md:pr-2 pb-16"
          style={{ scrollbarWidth: "none" }}
        >
          <div className="w-full max-w-5xl divide-y divide-[var(--divider)]">
            {/* ── 1. Account & Security ── */}
            <section id="settings-section-account" className="py-6 space-y-5 scroll-mt-4">
              <div className="flex items-center gap-2">
                <Shield size={15} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Account &amp; Security
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-full flex items-center justify-center text-base font-bold bg-[#76ABAE]/20 text-[#76ABAE] border border-[#76ABAE]/30 flex-shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold text-[#303841] dark:text-[#EFE8DD] capitalize truncate">
                      {profileName || username}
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
                  style={{ color: syncStatus === "error" ? "#3B6FD8" : "#76ABAE" }}
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: syncStatus === "error" ? "#3B6FD8" : "#76ABAE" }}
                  />
                  {syncStatus === "saving"
                    ? "Saving…"
                    : syncStatus === "error"
                    ? "Sync issue — retrying"
                    : "Synced to your account"}
                </span>
              </div>

              {/* Update Display Name */}
              <div className="pt-3 border-t border-[var(--divider)] space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] block">
                  Display Name / Username
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={profileName}
                    onChange={e => setProfileName(e.target.value)}
                    placeholder="Your display name"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={handleSaveProfileName}
                    disabled={profileSaving}
                    className="px-5 py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white whitespace-nowrap disabled:opacity-50"
                  >
                    {profileSaving ? "Saving…" : "Update Name"}
                  </button>
                </div>
                {profileFeedback && (
                  <p
                    className={`text-xs font-medium ${
                      profileFeedback.type === "ok" ? "text-[#76ABAE]" : "text-[var(--accent-tint-fg)]"
                    }`}
                  >
                    {profileFeedback.msg}
                  </p>
                )}
              </div>

              {/* Update Email */}
              <div className="pt-3 border-t border-[var(--divider)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      Email Address
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      {accountEmail || "No email linked"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailOpen(v => !v);
                      setEmailFeedback(null);
                    }}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                  >
                    {emailOpen ? "Cancel" : "Change Email"}
                  </button>
                </div>

                {emailOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={newEmail}
                        onChange={e => setNewEmail(e.target.value)}
                        placeholder="new@email.com"
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={handleUpdateEmail}
                        disabled={emailSaving}
                        className="px-5 py-2.5 rounded-full text-xs font-bold bg-[#76ABAE] text-white whitespace-nowrap disabled:opacity-50"
                      >
                        {emailSaving ? "Sending…" : "Send Confirmation"}
                      </button>
                    </div>
                    {emailFeedback && (
                      <p
                        className={`text-xs font-medium ${
                          emailFeedback.type === "ok" ? "text-[#76ABAE]" : "text-[var(--accent-tint-fg)]"
                        }`}
                      >
                        {emailFeedback.msg}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Change Password */}
              <div className="pt-3 border-t border-[var(--divider)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD] flex items-center gap-1.5">
                      <Lock size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
                      Password
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      Update your account password (minimum 8 characters)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPasswordOpen(v => !v);
                      setPasswordFeedback(null);
                    }}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]"
                  >
                    {passwordOpen ? "Cancel" : "Change Password"}
                  </button>
                </div>

                {passwordOpen && (
                  <div className="space-y-2.5 pt-1">
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        value={newPassword}
                        onChange={e => setNewPassword(e.target.value)}
                        placeholder="New password (min 8 characters)"
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(v => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5B6570] dark:text-[#9AA5B1]"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className={inputCls}
                    />
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={handleUpdatePassword}
                        disabled={passwordSaving}
                        className="px-5 py-2 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white disabled:opacity-50"
                      >
                        {passwordSaving ? "Updating…" : "Update Password"}
                      </button>
                      {passwordFeedback && (
                        <p
                          className={`text-xs font-medium ${
                            passwordFeedback.type === "ok" ? "text-[#76ABAE]" : "text-[var(--accent-tint-fg)]"
                          }`}
                        >
                          {passwordFeedback.msg}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Clear Local Cache */}
              <div className="pt-3 border-t border-[var(--divider)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Clear Local Cache
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    Clears non-auth cached data in this browser and reloads cleanly from Supabase
                  </p>
                </div>
                {!clearConfirm ? (
                  <button
                    type="button"
                    onClick={() => setClearConfirm(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
                  >
                    <Trash2 size={12} /> Clear Cache
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setClearConfirm(false)}
                      className="px-3 py-1.5 rounded-full text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleClearLocalCache}
                      className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] text-white"
                    >
                      Confirm &amp; Reload
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* ── 2. General & Regional ── */}
            <section id="settings-section-general" className="py-6 space-y-5 scroll-mt-4">
              <div className="flex items-center gap-2">
                <Globe size={15} className="text-[#4D6D82]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  General &amp; Regional
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Start of Week
                  </p>
                  <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                    {(["sunday", "monday"] as StartOfWeekPref[]).map(d => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updatePref({ startOfWeek: d })}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors ${
                          prefs.startOfWeek === d
                            ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                            : "text-[#5B6570] dark:text-[#9AA5B1]"
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Time Format
                  </p>
                  <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                    {(["12h", "24h"] as TimeFormatPref[]).map(fmt => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => updatePref({ timeFormat: fmt })}
                        className={`px-4 py-1.5 rounded-full text-xs font-semibold uppercase transition-colors ${
                          prefs.timeFormat === fmt
                            ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                            : "text-[#5B6570] dark:text-[#9AA5B1]"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Currency
                  </p>
                  <select
                    value={prefs.currency}
                    onChange={e => updatePref({ currency: e.target.value as CurrencyPref })}
                    className={inputCls}
                  >
                    {(Object.keys(CURRENCY_META) as CurrencyPref[]).map(code => (
                      <option key={code} value={code}>
                        {CURRENCY_META[code].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Default Landing Page
                  </p>
                  <select
                    value={prefs.defaultLandingPage}
                    onChange={e =>
                      updatePref({ defaultLandingPage: e.target.value as LandingPagePref })
                    }
                    className={inputCls}
                  >
                    {(
                      [
                        ["home", "Home"],
                        ["calendar", "Calendar"],
                        ["fitness", "Fitness"],
                        ["goals", "Goals"],
                        ["budget", "Budget"],
                        ["insights", "Insights"],
                      ] as const
                    ).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* ── 3. Appearance & Accessibility ── */}
            <section id="settings-section-appearance" className="py-6 space-y-5 scroll-mt-4">
              <div className="flex items-center gap-2">
                {darkMode ? (
                  <Moon size={15} className="text-[#76ABAE]" />
                ) : (
                  <Sun size={15} className="text-[#D99B43]" />
                )}
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Appearance &amp; Accessibility
                </p>
              </div>

              {/* 3-Way Theme Mode */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Theme Mode
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Light (Warm Cream), Dark (Deep Navy), or follow your device
                  </p>
                </div>
                <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                  {(
                    [
                      ["light", "Light", Sun],
                      ["dark", "Dark", Moon],
                      ["system", "System", Monitor],
                    ] as const
                  ).map(([mode, label, Icon]) => {
                    const active = prefs.themeMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => updatePref({ themeMode: mode as ThemeModePref })}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                          active
                            ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                            : "text-[#5B6570] dark:text-[#9AA5B1]"
                        }`}
                      >
                        <Icon size={12} className={active ? "text-[#76ABAE]" : ""} />
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Text Size */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--divider)]">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Text Size
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Adjust global typography scale across the app
                  </p>
                </div>
                <div className="inline-flex rounded-full p-1 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
                  {(["compact", "default", "large"] as TextSizePref[]).map(sz => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updatePref({ textSize: sz })}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors ${
                        prefs.textSize === sz
                          ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                          : "text-[#5B6570] dark:text-[#9AA5B1]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reduce Motion */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--divider)]">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Reduce Motion
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Disable non-essential CSS transitions and animations
                  </p>
                </div>
                <ToggleSwitch
                  checked={prefs.reduceMotion}
                  onChange={next => updatePref({ reduceMotion: next })}
                  label="Reduce Motion"
                />
              </div>

              {/* High Contrast */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--divider)]">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    High Contrast
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Strengthen hairline dividers and muted text contrast
                  </p>
                </div>
                <ToggleSwitch
                  checked={prefs.highContrast}
                  onChange={next => updatePref({ highContrast: next })}
                  label="High Contrast"
                />
              </div>

              {/* Privacy / Discreet Mode */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--divider)]">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Privacy / Discreet Mode
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Blur dollar amounts in Budget and Home summaries (hover to peek)
                  </p>
                </div>
                <ToggleSwitch
                  checked={prefs.privacyMode}
                  onChange={next => updatePref({ privacyMode: next })}
                  label="Privacy Mode"
                />
              </div>
            </section>

            {/* ── 4. Section Preferences (Collapsible Accordions) ── */}
            <section id="settings-section-sections" className="py-6 space-y-3 scroll-mt-4">
              <div className="flex items-center gap-2 pb-1">
                <Sliders size={15} className="text-[#76ABAE]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Section Preferences
                </p>
              </div>

              {/* Calendar Accordion */}
              <div className="border-b border-[var(--divider)]">
                <button
                  type="button"
                  onClick={() => setOpenModule(m => (m === "calendar" ? null : "calendar"))}
                  className="w-full py-3 flex items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    <Calendar size={14} className="text-[#4D6D82]" /> Calendar
                  </span>
                  {openModule === "calendar" ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {openModule === "calendar" && (
                  <div className="pb-4 space-y-2">
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                      Workload thresholds: Light (≤ 2h) · Moderate (2–6h) · Busy (&gt; 6h) · External .ics feeds: {externalFeedCount}
                    </p>
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate("calendar")}
                        className="text-xs font-semibold text-[#76ABAE] hover:underline"
                      >
                        Open Calendar Settings →
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Fitness & Nutrition Accordion */}
              <div className="border-b border-[var(--divider)]">
                <button
                  type="button"
                  onClick={() => setOpenModule(m => (m === "fitness" ? null : "fitness"))}
                  className="w-full py-3 flex items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    <Dumbbell size={14} className="text-[var(--accent-tint-fg)]" /> Fitness &amp; Nutrition Targets
                  </span>
                  {openModule === "fitness" ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {openModule === "fitness" && (
                  <div className="pb-4 space-y-4">
                    {onChangeBodyWeightLbs && (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                            Body Weight (lbs)
                          </p>
                          <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                            Used for MET-based workout calorie estimates (defaults to 165 lbs)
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
                              if (raw === "") onChangeBodyWeightLbs(null);
                              else {
                                const n = Number(raw);
                                if (Number.isFinite(n) && n > 0) onChangeBodyWeightLbs(n);
                              }
                            }}
                            className="w-24 rounded-xl px-3 py-1.5 text-sm font-semibold tabular-nums bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]"
                          />
                          <div className="flex gap-1">
                            {(["lbs", "kg"] as const).map(u => (
                              <button
                                key={u}
                                type="button"
                                onClick={() => {
                                  setWeightUnitPref(u);
                                  try {
                                    localStorage.setItem("osp_weight_unit", u);
                                  } catch {
                                    /* ignore */
                                  }
                                }}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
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
                      </div>
                    )}

                    {nutritionGoals && onUpdateNutritionGoals && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                          {[
                            { label: "Calories", val: nutritionGoals.calories, key: "calories" as const },
                            { label: "Protein (g)", val: nutritionGoals.protein, key: "protein" as const },
                            { label: "Carbs (g)", val: nutritionGoals.carbs, key: "carbs" as const },
                            { label: "Fat (g)", val: nutritionGoals.fat, key: "fat" as const },
                            {
                              label: "Water (cups)",
                              val: nutritionGoals.hydrationGoalCups ?? 8,
                              key: "hydrationGoalCups" as const,
                            },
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
                      </>
                    )}
                    {bodyProfile && onChangeBodyProfile && (
                      <div className="pt-2">
                        <BodyProfilePanel
                          profile={bodyProfile}
                          onChangeProfile={onChangeBodyProfile}
                          weightLogs={weightLogs}
                          fallbackWeightLbs={bodyWeightLbs}
                          nutritionGoals={nutritionGoals}
                          onApplyToMacroGoals={onUpdateNutritionGoals}
                          unitPref={weightUnitPref}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Budget Accordion */}
              <div className="border-b border-[var(--divider)]">
                <button
                  type="button"
                  onClick={() => setOpenModule(m => (m === "budget" ? null : "budget"))}
                  className="w-full py-3 flex items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    <Wallet size={14} className="text-[#76ABAE]" /> Budget Preferences
                  </span>
                  {openModule === "budget" ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {openModule === "budget" && (
                  <div className="pb-4 space-y-3">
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
                )}
              </div>

              {/* Insights Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => setOpenModule(m => (m === "insights" ? null : "insights"))}
                  className="w-full py-3 flex items-center justify-between text-left"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    <CompassStarLogo variant="outline" size={14} strokeWidth={1.8} /> Insights &amp; Reviews
                  </span>
                  {openModule === "insights" ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>
                {openModule === "insights" && (
                  <div className="pb-3 space-y-3">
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
                          {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
                            (d, i) => (
                              <option key={d} value={i}>
                                {d}
                              </option>
                            )
                          )}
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

                    {onUpdateReviewCalendarPrefs && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--divider)]">
                        <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showReviewEvents}
                            onChange={e => onUpdateReviewCalendarPrefs({ showReviewEvents: e.target.checked })}
                            className="rounded accent-[var(--accent-primary)]"
                          />
                          Show Review Events on Calendar
                        </label>
                        {showReviewEvents && (
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-[var(--text-secondary)]">Review Time</span>
                            <div className="w-36">
                              <CustomTimePicker
                                value={reviewEventTime}
                                onChange={val => onUpdateReviewCalendarPrefs({ reviewEventTime: val })}
                                clearable
                                placeholder="All Day"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* ── 5. Notifications (Exact Existing Push Handshake Preserved) ── */}
            <section id="settings-section-notifications" className="py-6 space-y-5 scroll-mt-4">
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
                        Web &amp; Mobile Push Notifications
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
                          ? "bg-[var(--accent-tint)]"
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
                    <div className="rounded-xl p-3 bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30">
                      <p className="text-xs text-[var(--accent-tint-fg)] leading-relaxed">{pushError}</p>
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

              {/* Rest Timer Notifications */}
              <div className="pt-4 border-t border-[var(--divider)] flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Rest Timer Notifications
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                    Notify me when my active workout rest timer finishes
                  </p>
                </div>
                <ToggleSwitch
                  checked={prefs.restTimerNotifications ?? true}
                  onChange={next => updatePref({ restTimerNotifications: next })}
                  label="Rest Timer Notifications"
                />
              </div>

              {/* Quiet Hours */}
              <div className="pt-4 border-t border-[var(--divider)] space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                      Quiet Hours
                    </p>
                    <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      Mute non-urgent alert reminders during your sleep window
                    </p>
                  </div>
                  <ToggleSwitch
                    checked={prefs.quietHoursEnabled}
                    onChange={next => updatePref({ quietHoursEnabled: next })}
                    label="Quiet Hours"
                  />
                </div>
                {prefs.quietHoursEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                        Start Time
                      </p>
                      <CustomTimePicker
                        value={prefs.quietHoursStart}
                        onChange={val => updatePref({ quietHoursStart: val || "22:00" })}
                      />
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                        End Time
                      </p>
                      <CustomTimePicker
                        value={prefs.quietHoursEnd}
                        onChange={val => updatePref({ quietHoursEnd: val || "07:00" })}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Default Alert Preferences */}
              <div className="pt-4 border-t border-[var(--divider)] space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Default Alert Rules
                </p>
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
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                      Alert when approaching 80% of category limit
                    </span>
                    <ToggleSwitch
                      checked={localSettings.budgetAlert80Percent}
                      onChange={next =>
                        setLocalSettings({ ...localSettings, budgetAlert80Percent: next })
                      }
                      label="Budget 80% alert"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                      Alert on upcoming recurring bills/subscriptions (1 day before)
                    </span>
                    <ToggleSwitch
                      checked={localSettings.budgetAlertUpcomingBills}
                      onChange={next =>
                        setLocalSettings({ ...localSettings, budgetAlertUpcomingBills: next })
                      }
                      label="Recurring bills alert"
                    />
                  </div>
                </div>

                {onSaveNotificationSettings && (
                  <div className="flex items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={saving}
                      className="px-6 py-2.5 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 active:scale-[0.98] transition-all"
                    >
                      {saving ? "Saving…" : "Save Alert Preferences"}
                    </button>
                    {prefsSaved && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#76ABAE]">
                        <Check size={14} /> Saved
                      </span>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* ── 6. Data, Sync & Account Actions ── */}
            <section id="settings-section-data" className="py-6 space-y-5 scroll-mt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Download size={15} className="text-[var(--accent-tint-fg)]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Data, Sync &amp; Account Actions
                  </p>
                </div>

                <span
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]"
                  style={{
                    color:
                      !offlineState.isOnline || offlineState.pendingCount > 0
                        ? "#D99B43"
                        : "#76ABAE",
                  }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor:
                        !offlineState.isOnline || offlineState.pendingCount > 0
                          ? "#D99B43"
                          : "#76ABAE",
                    }}
                  />
                  {offlineState.isSyncing
                    ? "Syncing…"
                    : offlineState.pendingCount > 0
                    ? `${offlineState.pendingCount} pending`
                    : offlineState.isOnline
                    ? "Synced"
                    : "Offline"}
                </span>
              </div>

              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                Download a full JSON snapshot or Excel/Sheets-compatible CSV exports of your logs.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {fullBackupPayload && (
                  <button
                    type="button"
                    onClick={() => exportFullBackupJson(fullBackupPayload)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white active:scale-[0.98]"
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
                  <Download size={13} className="text-[var(--accent-tint-fg)]" /> Workout History (.csv)
                </button>
                <button
                  type="button"
                  onClick={() => exportNutritionLogCsv(calMeals)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
                >
                  <Download size={13} className="text-[#5B8DEF]" /> Nutrition Log (.csv)
                </button>
              </div>

              <div className="pt-5 border-t border-[var(--divider)] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    App Tutorial / Feature Tour
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Replay the guided Web or Mobile walkthrough anytime without affecting your data
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onReplayTutorial?.()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full font-semibold text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all"
                >
                  Replay Tutorial
                </button>
              </div>

              <div className="pt-5 border-t border-[var(--divider)] flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                    Sign Out
                  </p>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] mt-0.5">
                    Sign out of your current session on this device
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold text-sm bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] active:scale-[0.98] transition-all"
                >
                  <LogOut size={15} />
                  Sign out
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
