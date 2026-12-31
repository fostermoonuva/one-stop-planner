import { useState, useEffect } from "react";
import { Repeat } from "lucide-react";
import {
  formatRepeatRule,
  getAnchorNthWeek,
  ordinalSuffix,
  parseDateStr,
  type EventCustomRepeatUnit,
  type EventRepeatEndType,
  type MonthlyRepeatMode,
  type RepeatRule,
} from "../../lib/recurrence";
import { CustomDatePicker } from "./CustomDatePicker";

const DOW_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
const DOW_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

type PresetKey =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "biweekly"
  | "monthly_day"
  | "monthly_first"
  | "monthly_last"
  | "monthly_nth"
  | "yearly"
  | "custom";

function detectPreset(rule: RepeatRule | null | undefined, anchorDate: string): PresetKey {
  if (!rule || rule.frequency === "none") return "none";
  if (rule.endType && rule.endType !== "never") return "custom";
  if (rule.frequency === "daily") return "daily";
  if (rule.frequency === "weekdays") return "weekdays";
  if (rule.frequency === "weekly" && (!rule.daysOfWeek || rule.daysOfWeek.length <= 1)) return "weekly";
  if (rule.frequency === "biweekly" && (!rule.daysOfWeek || rule.daysOfWeek.length <= 1)) return "biweekly";
  if (rule.frequency === "monthly") {
    const mode = rule.monthlyMode ?? "dayOfMonth";
    if (mode === "firstDay") return "monthly_first";
    if (mode === "lastDay") return "monthly_last";
    if (mode === "dayOfMonth" && (!rule.dayOfMonth || rule.dayOfMonth === parseDateStr(anchorDate).getDate())) {
      return "monthly_day";
    }
    if (mode === "nthWeekday") return "monthly_nth";
    return "custom";
  }
  if (rule.frequency === "yearly") return "yearly";
  return "custom";
}

export function RecurrenceSelector({
  value,
  anchorDate,
  onChange,
}: {
  value: RepeatRule | null | undefined;
  anchorDate: string;
  onChange: (next: RepeatRule | null) => void;
}) {
  const anchor = parseDateStr(anchorDate);
  const anchorDay = anchor.getDate();
  const anchorDow = anchor.getDay();
  const anchorMonth = MONTH_FULL[anchor.getMonth()];
  const anchorNth = getAnchorNthWeek(anchorDate);
  const anchorNthLabel = anchorNth.nthWeek === -1 ? "last" : ordinalSuffix(anchorNth.nthWeek);

  const [preset, setPreset] = useState<PresetKey>(() => detectPreset(value, anchorDate));
  const [intervalInput, setIntervalInput] = useState<string>(String(value?.interval ?? 1));
  const [unit, setUnit] = useState<EventCustomRepeatUnit>(value?.unit ?? "month");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    value?.daysOfWeek?.length ? value.daysOfWeek : [anchorDow]
  );
  const [monthlyMode, setMonthlyMode] = useState<MonthlyRepeatMode>(value?.monthlyMode ?? "dayOfMonth");
  const [dayOfMonthInput, setDayOfMonthInput] = useState<string>(String(value?.dayOfMonth ?? anchorDay));
  const [nthWeek, setNthWeek] = useState<1 | 2 | 3 | 4 | -1>(value?.nthWeek ?? anchorNth.nthWeek);
  const [nthWeekday, setNthWeekday] = useState<0 | 1 | 2 | 3 | 4 | 5 | 6>(
    value?.nthWeekday ?? anchorNth.weekday
  );
  const [endType, setEndType] = useState<EventRepeatEndType>(value?.endType ?? "never");
  const [endDate, setEndDate] = useState<string>(value?.endDate ?? anchorDate);
  const [countInput, setCountInput] = useState<string>(String(value?.count ?? 10));

  useEffect(() => {
    if (!value || value.frequency === "none") return;
    setIntervalInput(String(value.interval ?? 1));
    if (value.unit) setUnit(value.unit);
    if (value.daysOfWeek?.length) setDaysOfWeek(value.daysOfWeek);
    if (value.monthlyMode) setMonthlyMode(value.monthlyMode);
    if (value.dayOfMonth) setDayOfMonthInput(String(value.dayOfMonth));
    if (value.nthWeek) setNthWeek(value.nthWeek);
    if (value.nthWeekday !== undefined) setNthWeekday(value.nthWeekday);
    if (value.endType) setEndType(value.endType);
    if (value.endDate) setEndDate(value.endDate);
    if (value.count) setCountInput(String(value.count));
  }, [value]);

  const emitCustom = (overrides?: Partial<{
    interval: number;
    unit: EventCustomRepeatUnit;
    daysOfWeek: number[];
    monthlyMode: MonthlyRepeatMode;
    dayOfMonth: number;
    nthWeek: 1 | 2 | 3 | 4 | -1;
    nthWeekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    endType: EventRepeatEndType;
    endDate: string;
    count: number;
  }>) => {
    const iv = Math.max(1, overrides?.interval ?? (Number(intervalInput) || 1));
    const u = overrides?.unit ?? unit;
    const dows = overrides?.daysOfWeek ?? daysOfWeek;
    const mm = overrides?.monthlyMode ?? monthlyMode;
    const dom = Math.max(1, Math.min(31, overrides?.dayOfMonth ?? (Number(dayOfMonthInput) || anchorDay)));
    const nw = overrides?.nthWeek ?? nthWeek;
    const nwd = overrides?.nthWeekday ?? nthWeekday;
    const et = overrides?.endType ?? endType;
    const ed = overrides?.endDate ?? endDate;
    const ct = Math.max(1, overrides?.count ?? (Number(countInput) || 1));

    const rule: RepeatRule = {
      frequency: "custom",
      interval: iv,
      unit: u,
      daysOfWeek: u === "week" ? (dows.length ? dows : [anchorDow]) : undefined,
      monthlyMode: u === "month" ? mm : undefined,
      dayOfMonth: u === "month" && mm === "dayOfMonth" ? dom : undefined,
      nthWeek: u === "month" && mm === "nthWeekday" ? nw : undefined,
      nthWeekday: u === "month" && mm === "nthWeekday" ? nwd : undefined,
      endType: et,
      endDate: et === "date" ? ed : undefined,
      count: et === "count" ? ct : undefined,
    };
    onChange(rule);
  };

  const handlePresetChange = (next: PresetKey) => {
    setPreset(next);
    switch (next) {
      case "none":
        onChange(null);
        break;
      case "daily":
        onChange({ frequency: "daily", endType: "never" });
        break;
      case "weekdays":
        onChange({ frequency: "weekdays", endType: "never" });
        break;
      case "weekly":
        onChange({ frequency: "weekly", daysOfWeek: [anchorDow], endType: "never" });
        break;
      case "biweekly":
        onChange({ frequency: "biweekly", daysOfWeek: [anchorDow], endType: "never" });
        break;
      case "monthly_day":
        onChange({ frequency: "monthly", monthlyMode: "dayOfMonth", dayOfMonth: anchorDay, endType: "never" });
        break;
      case "monthly_first":
        onChange({ frequency: "monthly", monthlyMode: "firstDay", endType: "never" });
        break;
      case "monthly_last":
        onChange({ frequency: "monthly", monthlyMode: "lastDay", endType: "never" });
        break;
      case "monthly_nth":
        onChange({
          frequency: "monthly",
          monthlyMode: "nthWeekday",
          nthWeek: anchorNth.nthWeek,
          nthWeekday: anchorNth.weekday,
          endType: "never",
        });
        break;
      case "yearly":
        onChange({ frequency: "yearly", endType: "never" });
        break;
      case "custom":
        emitCustom();
        break;
    }
  };

  const toggleDow = (idx: number) => {
    const next = daysOfWeek.includes(idx)
      ? daysOfWeek.length > 1
        ? daysOfWeek.filter(d => d !== idx)
        : daysOfWeek
      : [...daysOfWeek, idx].sort((a, b) => a - b);
    setDaysOfWeek(next);
    emitCustom({ daysOfWeek: next });
  };

  const fieldCls =
    "rounded-lg px-2.5 py-2 text-base md:text-sm outline-none border border-[var(--divider)] bg-[var(--card-bg)] text-[var(--text-primary)]";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <Repeat size={15} className="text-[var(--text-secondary)] flex-shrink-0" />
        <select
          value={preset}
          onChange={e => handlePresetChange(e.target.value as PresetKey)}
          aria-label="Repeat frequency"
          className={`flex-1 ${fieldCls}`}
        >
          <option value="none">Does not repeat</option>
          <option value="daily">Every day</option>
          <option value="weekdays">Every weekday (Mon–Fri)</option>
          <option value="weekly">Every week on {DOW_FULL[anchorDow]}</option>
          <option value="biweekly">Every 2 weeks on {DOW_FULL[anchorDow]}</option>
          <option value="monthly_day">Every month on the {ordinalSuffix(anchorDay)}</option>
          <option value="monthly_first">First day of the month</option>
          <option value="monthly_last">Last day of the month</option>
          <option value="monthly_nth">
            Every month on the {anchorNthLabel} {DOW_FULL[anchorNth.weekday]}
          </option>
          <option value="yearly">
            Every year on {anchorMonth} {ordinalSuffix(anchorDay)}
          </option>
          <option value="custom">Custom...</option>
        </select>
      </div>

      {preset === "custom" && (
        <div className="p-3 rounded-xl border border-[var(--divider)] bg-[var(--bg-primary)] space-y-3">
          {/* Repeat every X unit */}
          <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-primary)]">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">Repeat every</span>
            <input
              type="text"
              inputMode="numeric"
              value={intervalInput}
              onChange={e => {
                const digits = e.target.value.replace(/\D/g, "");
                setIntervalInput(digits);
                if (digits && Number(digits) >= 1) {
                  emitCustom({ interval: Math.min(99, Number(digits)) });
                }
              }}
              onBlur={() => {
                const safe = Math.max(1, Math.min(99, Number(intervalInput) || 1));
                setIntervalInput(String(safe));
                emitCustom({ interval: safe });
              }}
              className={`w-14 text-center tabular-nums ${fieldCls}`}
            />
            <select
              value={unit}
              onChange={e => {
                const u = e.target.value as EventCustomRepeatUnit;
                setUnit(u);
                emitCustom({ unit: u });
              }}
              className={fieldCls}
            >
              <option value="day">day(s)</option>
              <option value="week">week(s)</option>
              <option value="month">month(s)</option>
              <option value="year">year(s)</option>
            </select>
          </div>

          {/* Weekly options */}
          {unit === "week" && (
            <div className="space-y-2">
              <div className="flex gap-1">
                {DOW_LABELS.map((lbl, idx) => {
                  const active = daysOfWeek.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleDow(idx)}
                      className={`flex-1 h-8 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                          : "border-[var(--divider)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const wd = [1, 2, 3, 4, 5];
                    setDaysOfWeek(wd);
                    emitCustom({ daysOfWeek: wd });
                  }}
                  className="btn-secondary px-2.5 py-1 text-[11px]"
                >
                  Weekdays
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const we = [0, 6];
                    setDaysOfWeek(we);
                    emitCustom({ daysOfWeek: we });
                  }}
                  className="btn-secondary px-2.5 py-1 text-[11px]"
                >
                  Weekends
                </button>
              </div>
            </div>
          )}

          {/* Monthly options */}
          {unit === "month" && (
            <div className="space-y-2 text-xs">
              {(
                [
                  { id: "dayOfMonth", label: "On day" },
                  { id: "firstDay", label: "First day of the month (1st)" },
                  { id: "lastDay", label: "Last day of the month" },
                  { id: "nthWeekday", label: "On the" },
                ] as { id: MonthlyRepeatMode; label: string }[]
              ).map(opt => (
                <div key={opt.id} className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                    <input
                      type="radio"
                      name="monthly-mode"
                      checked={monthlyMode === opt.id}
                      onChange={() => {
                        setMonthlyMode(opt.id);
                        emitCustom({ monthlyMode: opt.id });
                      }}
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>{opt.label}</span>
                  </label>
                  {opt.id === "dayOfMonth" && monthlyMode === "dayOfMonth" && (
                    <input
                      type="text"
                      inputMode="numeric"
                      value={dayOfMonthInput}
                      onChange={e => {
                        const digits = e.target.value.replace(/\D/g, "");
                        setDayOfMonthInput(digits);
                        if (digits && Number(digits) >= 1) {
                          emitCustom({ dayOfMonth: Math.min(31, Number(digits)) });
                        }
                      }}
                      onBlur={() => {
                        const safe = Math.max(1, Math.min(31, Number(dayOfMonthInput) || anchorDay));
                        setDayOfMonthInput(String(safe));
                        emitCustom({ dayOfMonth: safe });
                      }}
                      className={`w-14 text-center tabular-nums py-1 ${fieldCls}`}
                    />
                  )}
                  {opt.id === "nthWeekday" && monthlyMode === "nthWeekday" && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={nthWeek}
                        onChange={e => {
                          const nw = Number(e.target.value) as 1 | 2 | 3 | 4 | -1;
                          setNthWeek(nw);
                          emitCustom({ nthWeek: nw });
                        }}
                        className={`py-1 ${fieldCls}`}
                      >
                        <option value={1}>1st</option>
                        <option value={2}>2nd</option>
                        <option value={3}>3rd</option>
                        <option value={4}>4th</option>
                        <option value={-1}>Last</option>
                      </select>
                      <select
                        value={nthWeekday}
                        onChange={e => {
                          const wd = Number(e.target.value) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
                          setNthWeekday(wd);
                          emitCustom({ nthWeekday: wd });
                        }}
                        className={`py-1 ${fieldCls}`}
                      >
                        {DOW_FULL.map((name, i) => (
                          <option key={name} value={i}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Ends */}
          <div className="pt-2 border-t border-[var(--divider)] space-y-2 text-xs">
            <span className="font-semibold text-[var(--text-secondary)]">Ends</span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={endType}
                onChange={e => {
                  const et = e.target.value as EventRepeatEndType;
                  setEndType(et);
                  emitCustom({ endType: et });
                }}
                className={fieldCls}
              >
                <option value="never">Never</option>
                <option value="date">On date</option>
                <option value="count">After X occurrences</option>
              </select>
              {endType === "date" && (
                <CustomDatePicker
                  value={endDate}
                  onChange={d => {
                    setEndDate(d);
                    emitCustom({ endDate: d });
                  }}
                  compact
                />
              )}
              {endType === "count" && (
                <input
                  type="text"
                  inputMode="numeric"
                  value={countInput}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, "");
                    setCountInput(digits);
                    if (digits && Number(digits) >= 1) {
                      emitCustom({ count: Math.min(365, Number(digits)) });
                    }
                  }}
                  onBlur={() => {
                    const safe = Math.max(1, Math.min(365, Number(countInput) || 1));
                    setCountInput(String(safe));
                    emitCustom({ count: safe });
                  }}
                  className={`w-16 text-center tabular-nums py-1 ${fieldCls}`}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {value && value.frequency !== "none" && (
        <p className="text-xs text-[var(--text-secondary)] pl-6">
          {formatRepeatRule(value, anchorDate)}
        </p>
      )}
    </div>
  );
}
