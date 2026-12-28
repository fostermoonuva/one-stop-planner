import { useState } from "react";
import {
  AlignLeft,
  Bell,
  Clock,
  Layers,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import type { CalEvent, Group } from "../app/App";
import { computeEventAlertTimestamp, dKey, nowHHMM, t2m, uid } from "../app/App";
import type { EventAlertOption } from "../lib/plannerStorage";
import {
  addDaysToDateStr,
  diffDaysDateStr,
  normalizeRepeatRule,
  parseDateStr,
  type EventCustomRepeatUnit,
  type EventRepeatEndType,
  type EventRepeatFrequency,
  type EventRepeatRule,
} from "../lib/recurrence";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { CustomTimePicker } from "./ui/CustomTimePicker";
import { ModalPortal } from "./ModalPortal";

const ALERT_LABELS: { value: EventAlertOption; label: string }[] = [
  { value: "none", label: "None" },
  { value: "at_time", label: "At time of event" },
  { value: "5min", label: "5 mins before" },
  { value: "15min", label: "15 mins before" },
  { value: "30min", label: "30 mins before" },
  { value: "1hour", label: "1 hour before" },
  { value: "1day", label: "1 day before" },
];

const REPEAT_OPTIONS: { value: EventRepeatFrequency; label: string }[] = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Every month" },
  { value: "yearly", label: "Every year" },
  { value: "custom", label: "Custom..." },
];

const DOW_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

function minutesToHHMM(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMin));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function addOneHourCapped(timeStr: string): string {
  return minutesToHHMM(t2m(timeStr) + 60);
}

function computeLegacyRepeatDays(
  rule: EventRepeatRule | null,
  startDateStr: string
): number[] {
  if (!rule || rule.frequency === "none") return [];
  const startDow = parseDateStr(startDateStr).getDay();
  switch (rule.frequency) {
    case "daily":
      return [0, 1, 2, 3, 4, 5, 6];
    case "weekly":
      return [startDow];
    case "custom":
      if ((rule.unit ?? "week") === "week" && (rule.interval ?? 1) === 1) {
        return rule.daysOfWeek?.length ? rule.daysOfWeek : [startDow];
      }
      if ((rule.unit ?? "week") === "day" && (rule.interval ?? 1) === 1) {
        return [0, 1, 2, 3, 4, 5, 6];
      }
      return [];
    default:
      return [];
  }
}

export interface EventFormBodyProps {
  mode: "create" | "edit";
  initialEvent?: CalEvent;
  selectedDate: Date;
  groups: Group[];
  defaultEventAlert?: EventAlertOption;
  onSave: (event: CalEvent) => void;
  onCancel: () => void;
  onDelete?: (id: string) => void;
}

export function EventFormBody({
  mode,
  initialEvent,
  selectedDate,
  groups,
  defaultEventAlert,
  onSave,
  onCancel,
  onDelete,
}: EventFormBodyProps) {
  const initialStartDate = initialEvent?.startDate || dKey(selectedDate);
  const initialRule = initialEvent ? normalizeRepeatRule(initialEvent) : null;

  // For legacy repeating events, `event.endDate` stored "Repeat Until"; keep occurrence endDate >= startDate
  const initialEndDate = (() => {
    if (!initialEvent) return initialStartDate;
    if (!initialEvent.repeat && initialEvent.repeatDays?.length) {
      return initialStartDate;
    }
    if (initialEvent.endDate && initialEvent.endDate >= initialStartDate) {
      return initialEvent.endDate;
    }
    return initialStartDate;
  })();

  const [title, setTitle] = useState(initialEvent?.title ?? "");
  const [allDay, setAllDay] = useState<boolean>(Boolean(initialEvent?.allDay));
  const [startDate, setStartDate] = useState<string>(initialStartDate);
  const [endDate, setEndDate] = useState<string>(initialEndDate);
  const [startTime, setStartTime] = useState<string>(
    initialEvent?.startTime || nowHHMM()
  );
  const [endTime, setEndTime] = useState<string>(() => {
    if (initialEvent?.endTime) return initialEvent.endTime;
    return addOneHourCapped(nowHHMM());
  });

  // Repeat state
  const [repeatFreq, setRepeatFreq] = useState<EventRepeatFrequency>(
    initialRule?.frequency ?? "none"
  );
  const [customInterval, setCustomInterval] = useState<number>(
    initialRule?.interval ?? 1
  );
  const [customUnit, setCustomUnit] = useState<EventCustomRepeatUnit>(
    initialRule?.unit ?? "week"
  );
  const [customDaysOfWeek, setCustomDaysOfWeek] = useState<number[]>(() => {
    if (initialRule?.daysOfWeek?.length) return initialRule.daysOfWeek;
    return [parseDateStr(initialStartDate).getDay()];
  });
  const [repeatEndType, setRepeatEndType] = useState<EventRepeatEndType>(
    initialRule?.endType ?? "never"
  );
  const [repeatEndDate, setRepeatEndDate] = useState<string>(
    initialRule?.endDate || addDaysToDateStr(initialStartDate, 30)
  );
  const [repeatCount, setRepeatCount] = useState<number>(
    initialRule?.count ?? 10
  );

  const [groupId, setGroupId] = useState<string>(initialEvent?.groupId ?? "");
  const [location, setLocation] = useState<string>(initialEvent?.location ?? "");
  const [notes, setNotes] = useState<string>(initialEvent?.notes ?? "");

  // Multi-time push alerts
  const [alertOptions, setAlertOptions] = useState<EventAlertOption[]>(() => {
    if (initialEvent?.notificationTimes && initialEvent.notificationTimes.length > 0) {
      return initialEvent.notificationTimes.filter(a => a !== "none");
    }
    const single = initialEvent?.alertOption ?? defaultEventAlert ?? "15min";
    return single === "none" ? [] : [single];
  });
  const [showAddAlertMenu, setShowAddAlertMenu] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // ── Smart Start/End Date & Time Sync ───────────────────────────────────────
  const handleStartDateChange = (newStart: string) => {
    if (!newStart) return;
    setValidationError(null);
    const currentSpan = Math.max(0, diffDaysDateStr(startDate, endDate));
    const nextEnd =
      currentSpan === 0 ? newStart : addDaysToDateStr(newStart, currentSpan);
    setStartDate(newStart);
    setEndDate(nextEnd < newStart ? newStart : nextEnd);

    if (repeatEndType === "date" && (!repeatEndDate || repeatEndDate < newStart)) {
      setRepeatEndDate(newStart);
    }
    if (repeatFreq === "custom" && customUnit === "week" && customDaysOfWeek.length === 0) {
      setCustomDaysOfWeek([parseDateStr(newStart).getDay()]);
    }
  };

  const handleEndDateChange = (newEnd: string) => {
    if (!newEnd) return;
    setValidationError(null);
    const safeEnd = newEnd < startDate ? startDate : newEnd;
    setEndDate(safeEnd);
    if (!allDay && safeEnd === startDate && t2m(startTime) >= t2m(endTime)) {
      setEndTime(addOneHourCapped(startTime));
    }
  };

  const handleStartTimeChange = (newStartTime: string) => {
    setValidationError(null);
    setStartTime(newStartTime);
    if (!allDay && startDate === endDate && t2m(newStartTime) >= t2m(endTime)) {
      setEndTime(addOneHourCapped(newStartTime));
    }
  };

  const handleEndTimeChange = (newEndTime: string) => {
    setValidationError(null);
    setEndTime(newEndTime);
  };

  const handleToggleAllDay = () => {
    setValidationError(null);
    const nextAllDay = !allDay;
    setAllDay(nextAllDay);
    if (!nextAllDay && startDate === endDate && t2m(startTime) >= t2m(endTime)) {
      setEndTime(addOneHourCapped(startTime));
    }
  };

  const toggleCustomDow = (dow: number) => {
    setCustomDaysOfWeek(prev => {
      if (prev.includes(dow)) {
        // Keep at least 1 day selected
        return prev.length > 1 ? prev.filter(d => d !== dow) : prev;
      }
      return [...prev, dow].sort((a, b) => a - b);
    });
  };

  const addAlertOption = (opt: EventAlertOption) => {
    setShowAddAlertMenu(false);
    if (opt === "none") {
      setAlertOptions([]);
      return;
    }
    setAlertOptions(prev => (prev.includes(opt) ? prev : [...prev, opt]));
  };

  const removeAlertOption = (opt: EventAlertOption) => {
    setAlertOptions(prev => prev.filter(x => x !== opt));
  };

  const handleSubmit = () => {
    if (!title.trim()) {
      setValidationError("Please enter an event title.");
      return;
    }
    if (endDate < startDate) {
      setValidationError("End date cannot be earlier than start date.");
      return;
    }
    if (!allDay && startDate === endDate && t2m(endTime) < t2m(startTime)) {
      setValidationError("End time must be after start time on the same day.");
      return;
    }

    let repeatRule: EventRepeatRule | null = null;
    if (repeatFreq !== "none") {
      repeatRule = {
        frequency: repeatFreq,
        ...(repeatFreq === "custom"
          ? {
              interval: Math.max(1, customInterval || 1),
              unit: customUnit,
              daysOfWeek:
                customUnit === "week"
                  ? customDaysOfWeek.length
                    ? customDaysOfWeek
                    : [parseDateStr(startDate).getDay()]
                  : undefined,
              endType: repeatEndType,
              endDate: repeatEndType === "date" ? repeatEndDate || startDate : undefined,
              count: repeatEndType === "count" ? Math.max(1, repeatCount || 1) : undefined,
            }
          : {
              endType: "never" as const,
            }),
      };
    }

    const legacyRepeatDays = computeLegacyRepeatDays(repeatRule, startDate);
    const activeAlerts = alertOptions.filter(a => a !== "none");
    const primaryAlert: EventAlertOption = activeAlerts[0] ?? "none";
    const effectiveStartTime = allDay ? "" : startTime;
    const effectiveEndTime = allDay ? "" : endTime;
    const alertTs = computeEventAlertTimestamp(
      primaryAlert,
      startDate,
      allDay ? "09:00" : startTime
    );

    const payload: CalEvent = {
      id: initialEvent?.id ?? uid(),
      title: title.trim(),
      startDate,
      endDate,
      startTime: effectiveStartTime,
      endTime: effectiveEndTime,
      allDay,
      repeat: repeatRule,
      repeatDays: legacyRepeatDays,
      groupId: groupId || null,
      location: location.trim() || undefined,
      notes: notes.trim(),
      alertOption: primaryAlert,
      notificationTimes: activeAlerts.length > 0 ? activeAlerts : undefined,
      alertTimestamp: alertTs,
    };

    onSave(payload);
  };

  const remainingAlertChoices = ALERT_LABELS.filter(
    a => a.value !== "none" && !alertOptions.includes(a.value)
  );

  return (
    <div className="flex flex-col max-h-[calc(85vh-64px)]">
      {/* Scrollable Sheet Body */}
      <div className="flex-1 overflow-y-auto pb-8 space-y-0 divide-y divide-[var(--divider)]" style={{ scrollbarWidth: "none" }}>
        {/* 1. Title Hero Input */}
        <div className="pb-4">
          <input
            type="text"
            placeholder="Event title"
            value={title}
            onChange={e => {
              setValidationError(null);
              setTitle(e.target.value);
            }}
            onKeyDown={e => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSubmit();
              }
            }}
            autoFocus
            style={{ caretColor: "#3B6FD8" }}
            className="w-full bg-transparent text-xl font-bold tracking-tight text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/50 dark:placeholder:text-[#9AA5B1]/50 pb-2 border-b border-[var(--divider)] focus:border-[var(--accent-primary)] outline-none transition-colors"
          />
        </div>

        {/* 2. Date, Time & All-Day Block */}
        <div className="py-4 space-y-3.5">
          {/* All-day Switch */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#303841] dark:text-[#EFE8DD]">
              <Clock size={16} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              <span>All-day</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allDay}
              onClick={handleToggleAllDay}
              className={[
                "relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 focus:outline-none",
                allDay
                  ? "bg-[#76ABAE]"
                  : "bg-[#303841]/18 dark:bg-[#EFE8DD]/18",
              ].join(" ")}
            >
              <span
                className={[
                  "inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow transition-transform duration-200",
                  allDay ? "translate-x-[22px]" : "translate-x-[3px]",
                ].join(" ")}
              />
            </button>
          </div>

          {allDay ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <CustomDatePicker
                label="Start Date"
                value={startDate}
                onChange={handleStartDateChange}
              />
              <CustomDatePicker
                label="End Date"
                value={endDate}
                min={startDate}
                onChange={handleEndDateChange}
              />
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Starts
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <CustomDatePicker
                    className="sm:col-span-3"
                    value={startDate}
                    onChange={handleStartDateChange}
                  />
                  <CustomTimePicker
                    className="sm:col-span-2"
                    value={startTime}
                    onChange={handleStartTimeChange}
                  />
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Ends
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  <CustomDatePicker
                    className="sm:col-span-3"
                    value={endDate}
                    min={startDate}
                    onChange={handleEndDateChange}
                  />
                  <CustomTimePicker
                    className="sm:col-span-2"
                    value={endTime}
                    onChange={handleEndTimeChange}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Repeat Selector + Custom Sub-Panel */}
        <div className="py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#303841] dark:text-[#EFE8DD]">
              <Repeat size={16} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              <span>Repeat</span>
            </div>
            <select
              value={repeatFreq}
              onChange={e => setRepeatFreq(e.target.value as EventRepeatFrequency)}
              className="rounded-xl px-3 py-2 text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE] cursor-pointer"
            >
              {REPEAT_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {repeatFreq === "custom" && (
            <div className="p-3.5 rounded-2xl bg-[#F7F3EC]/85 dark:bg-[#26303D]/85 border border-[var(--divider)] space-y-3.5">
              {/* Frequency */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                  Every
                </span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={customInterval}
                  onChange={e => setCustomInterval(Math.max(1, Number(e.target.value) || 1))}
                  className="w-16 rounded-xl px-2.5 py-1.5 text-xs font-bold text-center tabular-nums bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                />
                <select
                  value={customUnit}
                  onChange={e => setCustomUnit(e.target.value as EventCustomRepeatUnit)}
                  className="flex-1 min-w-[110px] rounded-xl px-3 py-1.5 text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                >
                  <option value="day">{customInterval === 1 ? "Day" : "Days"}</option>
                  <option value="week">{customInterval === 1 ? "Week" : "Weeks"}</option>
                  <option value="month">{customInterval === 1 ? "Month" : "Months"}</option>
                  <option value="year">{customInterval === 1 ? "Year" : "Years"}</option>
                </select>
              </div>

              {/* Days of Week (when Week(s) selected) */}
              {customUnit === "week" && (
                <div>
                  <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Repeat on
                  </p>
                  <div className="flex gap-1.5">
                    {DOW_LABELS.map((lbl, idx) => {
                      const active = customDaysOfWeek.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleCustomDow(idx)}
                          className={[
                            "flex-1 h-8 rounded-full text-xs font-bold border transition-all active:scale-[0.95]",
                            active
                              ? "bg-[#76ABAE]/20 border-[#76ABAE] text-[#76ABAE]"
                              : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:border-[#76ABAE]/50",
                          ].join(" ")}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Ends */}
              <div className="space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Ends
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["never", "Never"],
                      ["date", "On date"],
                      ["count", "After X times"],
                    ] as [EventRepeatEndType, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRepeatEndType(val)}
                      className={[
                        "px-3 py-1.5 rounded-full text-xs font-semibold border transition-all",
                        repeatEndType === val
                          ? "bg-[var(--accent-tint)] border-[var(--accent-primary)] text-[var(--accent-tint-fg)]"
                          : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]",
                      ].join(" ")}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {repeatEndType === "date" && (
                  <CustomDatePicker
                    value={repeatEndDate}
                    min={startDate}
                    onChange={val => setRepeatEndDate(val < startDate ? startDate : val)}
                  />
                )}

                {repeatEndType === "count" && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">After</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={repeatCount}
                      onChange={e => setRepeatCount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-20 rounded-xl px-2.5 py-1.5 text-xs font-bold text-center tabular-nums bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
                    />
                    <span className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
                      occurrence{repeatCount === 1 ? "" : "s"}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. Optional Group Selector */}
        <div className="py-4 space-y-2.5">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[#303841] dark:text-[#EFE8DD]">
            <Layers size={16} className="text-[#5B6570] dark:text-[#9AA5B1]" />
            <span>Group</span>
            <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">(optional)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setGroupId("")}
              className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-all active:scale-[0.97]"
              style={{
                backgroundColor: !groupId ? "rgba(118,171,174,0.20)" : "transparent",
                borderColor: !groupId ? "#76ABAE" : "var(--divider)",
                color: !groupId ? "#76ABAE" : "var(--text-secondary)",
              }}
            >
              None
            </button>
            {groups.map(g => {
              const active = groupId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroupId(g.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all active:scale-[0.97]"
                  style={{
                    backgroundColor: active ? `${g.color}20` : "transparent",
                    borderColor: active ? g.color : "var(--divider)",
                    color: active ? g.color : "var(--text-secondary)",
                  }}
                >
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: g.color }}
                  />
                  {g.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Location Field */}
        <div className="py-3.5 flex items-center gap-2.5">
          <MapPin size={16} className="text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0" />
          <input
            type="text"
            placeholder="Add location or link"
            value={location}
            onChange={e => setLocation(e.target.value)}
            style={{ caretColor: "#3B6FD8" }}
            className="flex-1 bg-transparent text-sm text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60 outline-none py-1"
          />
          {location && (
            <button
              type="button"
              onClick={() => setLocation("")}
              className="text-[#5B6570] dark:text-[#9AA5B1] hover:text-[var(--accent-tint-fg)]"
              aria-label="Clear location"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* 6. Alerts / Multi-Time Notifications */}
        <div className="py-4 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-medium text-[#303841] dark:text-[#EFE8DD]">
              <Bell size={16} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              <span>Alerts</span>
            </div>
            {remainingAlertChoices.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAddAlertMenu(o => !o)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE] hover:border-[#76ABAE] transition-colors"
                >
                  <Plus size={12} /> Add alert
                </button>
                {showAddAlertMenu && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] shadow-xl p-1 z-30">
                    {remainingAlertChoices.map(opt => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => addAlertOption(opt.value)}
                        className="w-full text-left px-3 py-1.5 rounded-xl text-xs font-medium text-[#303841] dark:text-[#EFE8DD] hover:bg-[#F7F3EC] dark:hover:bg-[#26303D]"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {alertOptions.length === 0 ? (
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] pl-6">
              No reminders set
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5 pl-6">
              {alertOptions.map(opt => {
                const lbl = ALERT_LABELS.find(a => a.value === opt)?.label ?? opt;
                return (
                  <span
                    key={opt}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#76ABAE]/15 border border-[#76ABAE]/35 text-[#76ABAE]"
                  >
                    {lbl}
                    <button
                      type="button"
                      onClick={() => removeAlertOption(opt)}
                      aria-label={`Remove ${lbl} alert`}
                      className="hover:text-[var(--accent-tint-fg)] transition-colors"
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* 7. Notes Field */}
        <div className="py-4 flex items-start gap-2.5">
          <AlignLeft size={16} className="text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0 mt-1" />
          <textarea
            rows={3}
            placeholder="Add notes..."
            value={notes}
            onChange={e => setNotes(e.target.value)}
            style={{ caretColor: "#3B6FD8", resize: "none" }}
            className="flex-1 bg-transparent text-sm text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/60 dark:placeholder:text-[#9AA5B1]/60 outline-none leading-relaxed"
          />
        </div>
      </div>

      {/* Validation Error */}
      {validationError && (
        <div className="mt-2 px-3.5 py-2 rounded-lg bg-[var(--warning-tint)] border border-[var(--warning)]/30 text-xs font-semibold text-[var(--warning)]">
          {validationError}
        </div>
      )}

      {/* 8. Bottom Action Bar (Anchored outside scroll area with safe-area padding) */}
      <div className="flex-shrink-0 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] mt-2 border-t border-[var(--divider)] bg-[var(--modal-bg)] space-y-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-3 rounded-full text-sm font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] transition-colors active:scale-[0.98]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-[1.5] py-3 rounded-full text-sm font-bold text-white transition-all duration-200 active:scale-[0.98]"
            style={{
              backgroundColor: title.trim() ? "#3B6FD8" : "rgba(59, 111, 216,0.4)",
            }}
          >
            {mode === "edit" ? "Save Changes" : "Save Event"}
          </button>
        </div>

        {mode === "edit" && initialEvent && onDelete && (
          <div className="pt-0.5">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full py-2 rounded-lg text-xs font-semibold text-[var(--warning)] hover:bg-[var(--warning-tint)] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 size={12} /> Delete Event
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--warning-tint)] border border-[var(--warning)]/30">
                <span className="text-xs font-semibold text-[var(--warning)]">
                  Delete this event?
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(initialEvent.id)}
                    className="px-3 py-1 rounded-lg text-xs font-bold bg-[var(--warning)] text-white"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function EventFormModal({
  groups,
  selectedDate,
  defaultEventAlert,
  onAdd,
  onClose,
}: {
  groups: Group[];
  selectedDate: Date;
  defaultEventAlert?: EventAlertOption;
  onAdd: (event: CalEvent) => void;
  onClose: () => void;
}) {
  return (
    <ModalPortal onClose={onClose}>
      <div
        className="w-full md:max-w-lg rounded-2xl bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] shadow-2xl animate-modal-pop overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-center pt-3 md:hidden">
          <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
        </div>
        <div className="flex items-center justify-between px-6 pt-4 pb-3 border-b border-[var(--divider)]">
          <h2 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">
            New Event
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] active:scale-[0.98] transition-transform"
          >
            <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
          </button>
        </div>
        <div className="px-6 pt-4 overflow-hidden flex-1 flex flex-col">
          <EventFormBody
            mode="create"
            selectedDate={selectedDate}
            groups={groups}
            defaultEventAlert={defaultEventAlert}
            onSave={ev => {
              onAdd(ev);
              onClose();
            }}
            onCancel={onClose}
          />
        </div>
      </div>
    </ModalPortal>
  );
}
