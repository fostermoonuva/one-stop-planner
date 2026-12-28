import { LogOut, X, Moon, Bell, ChevronLeft } from "lucide-react";
import { useState, useEffect } from "react";
import { CustomTimePicker } from "./ui/CustomTimePicker";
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

export type EventAlertOption = "none" | "at_time" | "5min" | "15min" | "30min" | "1hour" | "1day";
export type TaskAlertOption = "none" | "at_due" | "15min" | "1hour" | "9am_due_date";

export interface NotificationSettings {
  eventDefaultAlert: EventAlertOption;
  taskDefaultAlert: TaskAlertOption;
  goalDailyReminderTime: string | null;
  budgetAlert80Percent: boolean;
  budgetAlertUpcomingBills: boolean;
}

export interface AccountMenuProps {
  username: string;
  syncStatus: "idle" | "saving" | "error";
  onSignOut: () => void;
  onClose: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  notificationSettings?: NotificationSettings | null;
  onSaveNotificationSettings?: (settings: NotificationSettings) => Promise<void> | void;
  userId: string;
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

export function AccountMenu({
  username,
  syncStatus,
  onSignOut,
  onClose,
  darkMode,
  onToggleDarkMode,
  notificationSettings,
  onSaveNotificationSettings,
  userId,
}: AccountMenuProps) {
  const initials = username.slice(0, 2).toUpperCase();
  const [showNotifications, setShowNotifications] = useState(false);
  const [saving, setSaving] = useState(false);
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

    // Load subscription from Supabase and check current permission
    loadPushSubscription(userId).then((state) => {
      // If browser permission is granted, ensure toggle is not locked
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
    try {
      await onSaveNotificationSettings(localSettings);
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
      // If already enabled, disable it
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

      // ── iOS Safari requirement: Request permission and subscribe SYNCHRONOUSLY ──
      // This must happen inside the click handler before any async backend queries.
      // Notification.requestPermission() and pushManager.subscribe() must execute
      // in the same synchronous gesture context on iOS.

      // Check VAPID key first — if missing, show explicit error toast
      if (!getVapidPublicKey()) {
        setPushError("Configuration Error: VAPID Public Key missing");
        setPushLoading(false);
        return;
      }

      // Request permission synchronously in the gesture handler
      let permission = Notification.permission;
      if (permission === "default") {
        permission = await Notification.requestPermission();
      }

      if (permission === "granted") {
        // Permission granted — immediately attempt pushManager.subscribe()
        // This runs synchronously in the gesture context before any DB queries.
        const subscription = await subscribeToPush();

        // Save to Supabase (async backend query happens AFTER subscription)
        await savePushSubscription(userId, subscription);
        
        setPushState({
          enabled: true,
          permission: "granted",
          subscription,
        });
        setPushToast("Notifications enabled & subscribed!");
        setTimeout(() => setPushToast(null), 3000);
      } else if (permission === "denied") {
        // Permission denied - likely iOS blocking
        setPushError(
          "Notifications blocked by iOS. Please go to iPhone Settings > One Stop Planner > Notifications and allow notifications."
        );
        setPushState({
          ...pushState,
          permission: "denied",
          enabled: false,
        });
      } else {
        // Default (not prompted)
        setPushError("Notification permission was not granted");
      }
    } catch (error: any) {
      console.error("Error toggling push notifications:", error);
      let message = "Failed to enable push notifications.";
      if (typeof error === "string") {
        message = error;
      } else if (error?.message) {
        message = error.message;
      } else if (typeof error === "object") {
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 dark:bg-black/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl md:rounded-2xl px-6 pb-8 pt-4 glass-modal md:mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky header with close button */}
        <div className="sticky top-0 z-10 pb-3 mb-4 border-b border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#222B36]">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.98] transition-all"
              aria-label="Back to app"
            >
              <ChevronLeft size={18} />
            </button>
            <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Account Settings</h2>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.98] transition-all"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3.5 pb-4 mb-4 border-b border-[var(--divider)]">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center font-bold bg-[#76ABAE]/20 text-[#76ABAE] border border-[#76ABAE]/30"
          >
            {initials}
          </div>
          <div>
            <p className="text-[#303841] dark:text-[#EFE8DD] font-semibold capitalize">@{username}</p>
            <p className="text-xs mt-0.5" style={{ color: syncStatus === "error" ? "#3B6FD8" : "#76ABAE" }}>
              {syncStatus === "saving"
                ? "Saving…"
                : syncStatus === "error"
                  ? "Could not sync — will retry"
                  : "Synced to your account"}
            </p>
          </div>
        </div>

        {/* Push Notifications Section */}
        {isPushSupported() && (
          <div className="pb-4 mb-4 border-b border-[var(--divider)]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Bell size={16} className="text-[#76ABAE]" />
                <span className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
                  Push Notifications
                </span>
              </div>
              <button
                type="button"
                onClick={handlePushToggle}
                disabled={pushLoading}
                className={`relative w-12 h-7 rounded-full transition-colors ${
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
                    transform: pushState.enabled ? "translateX(22px)" : "translateX(4px)",
                  }}
                />
              </button>
            </div>

            {/* iOS Permission Error Banner */}
            {pushError && (
              <div className="rounded-xl p-3 mb-2 bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30">
                <p className="text-xs text-[var(--accent-tint-fg)] leading-relaxed">
                  {pushError}
                </p>
              </div>
            )}

            {/* Success Toast */}
            {pushToast && (
              <div className="rounded-xl p-3 mb-2 bg-[#76ABAE]/15 border border-[#76ABAE]/30">
                <p className="text-xs text-[#76ABAE] leading-relaxed">
                  {pushToast}
                </p>
              </div>
            )}

            {/* Test Notification Button */}
            {pushState.enabled && (
              <button
                type="button"
                onClick={handleTestNotification}
                disabled={pushLoading}
                className="w-full py-2.5 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/25 transition-colors disabled:opacity-50"
              >
                {testNotificationSent ? "✓ Test notification sent!" : pushLoading ? "Sending..." : "Send Test Notification"}
              </button>
            )}

            {/* Permission status hint */}
            {!pushState.enabled && pushState.permission !== "denied" && (
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] mt-1.5">
                {pushState.permission === "granted"
                  ? "Permission granted but not subscribed"
                  : "Tap to enable push notifications"}
              </p>
            )}

            {/* Graceful fallback for non-PWA contexts */}
            {!pushState.enabled && typeof window !== "undefined" && !("Notification" in window) && (
              <p className="text-[11px] text-[#D99B43] mt-1.5 italic">
                To enable notifications on iOS, please add this app to your Home Screen first.
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowNotifications(!showNotifications)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-full font-semibold text-sm mb-3 bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all"
        >
          <span className="flex items-center gap-2">
            <Bell size={15} className="text-[#76ABAE]" />
            Default Alert Rules
          </span>
          <span className="text-[10px] text-[#5B6570] dark:text-[#9AA5B1]">{showNotifications ? "▲" : "▼"}</span>
        </button>

        {showNotifications && (
          <div className="py-4 mb-4 space-y-4 border-y border-[var(--divider)]">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Events Default
              </p>
              <select
                value={localSettings.eventDefaultAlert}
                onChange={(e) => setLocalSettings({ ...localSettings, eventDefaultAlert: e.target.value as EventAlertOption })}
                className="w-full rounded-xl px-3 py-2.5 text-sm bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]"
              >
                {EVENT_ALERT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Tasks Default
              </p>
              <select
                value={localSettings.taskDefaultAlert}
                onChange={(e) => setLocalSettings({ ...localSettings, taskDefaultAlert: e.target.value as TaskAlertOption })}
                className="w-full rounded-xl px-3 py-2.5 text-sm bg-[#EFE8DD] dark:bg-[#1B222C] text-[#303841] dark:text-[#EFE8DD] border border-[var(--divider)] outline-none focus:border-[#76ABAE]"
              >
                {TASK_ALERT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Goals / Habits Daily Reminder
              </p>
              <CustomTimePicker
                value={localSettings.goalDailyReminderTime || ""}
                onChange={(val) => setLocalSettings({ ...localSettings, goalDailyReminderTime: val || null })}
                clearable
                placeholder="No daily reminder"
              />
              {localSettings.goalDailyReminderTime && (
                <p className="mt-1 text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                  Remind me daily at {localSettings.goalDailyReminderTime}
                </p>
              )}
            </div>

            <div className="space-y-2.5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Budget Alerts
              </p>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                  Alert when approaching 80% of category limit
                </span>
                <div className="relative">
                  <input
                    type="checkbox"
                    checked={localSettings.budgetAlert80Percent}
                    onChange={(e) => setLocalSettings({ ...localSettings, budgetAlert80Percent: e.target.checked })}
                    className="sr-only"
                  />
                  <div
                    className="w-10 h-6 rounded-full transition-colors"
                    style={{ backgroundColor: localSettings.budgetAlert80Percent ? "#76ABAE" : "rgba(154,165,177,.3)" }}
                  >
                    <div
                      className="w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
                      style={{ transform: localSettings.budgetAlert80Percent ? "translateX(20px)" : "translateX(4px)", marginTop: 4 }}
                    />
                  </div>
                </div>
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sm text-[#303841] dark:text-[#EFE8DD]">
                  Alert on upcoming recurring bills/subscriptions (1 day before)
                </span>
                <div className="relative">
                  <input
                    type="checkbox"
                    checked={localSettings.budgetAlertUpcomingBills}
                    onChange={(e) => setLocalSettings({ ...localSettings, budgetAlertUpcomingBills: e.target.checked })}
                    className="sr-only"
                  />
                  <div
                    className="w-10 h-6 rounded-full transition-colors"
                    style={{ backgroundColor: localSettings.budgetAlertUpcomingBills ? "#76ABAE" : "rgba(154,165,177,.3)" }}
                  >
                    <div
                      className="w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
                      style={{ transform: localSettings.budgetAlertUpcomingBills ? "translateX(20px)" : "translateX(4px)", marginTop: 4 }}
                    />
                  </div>
                </div>
              </label>
            </div>

            {onSaveNotificationSettings && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="w-full py-3 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 active:scale-[0.98] transition-all"
              >
                {saving ? "Saving…" : "Save Preferences"}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-full font-semibold text-sm mb-3 bg-[#76ABAE]/18 text-[#76ABAE] active:scale-[0.98] transition-all"
        >
          <Moon size={16} />
          {darkMode ? "Light Mode" : "Dark Mode"}
        </button>

        {/* Bottom navigation hint for mobile */}
        <div className="mt-2 pt-3 border-t border-[var(--divider)] mb-3">
          <p className="text-[11px] text-center text-[#5B6570] dark:text-[#9AA5B1]">
            Tap outside or use the back button to return to the app
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onSignOut();
            onClose();
          }}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-full font-semibold text-sm bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] active:scale-[0.98] transition-all"
        >
          <LogOut size={16} />
          Sign out
        </button>

        {/* Bottom padding for safe area on mobile */}
        <div className="h-4 sm:h-0" />
      </div>
    </div>
  );
}
