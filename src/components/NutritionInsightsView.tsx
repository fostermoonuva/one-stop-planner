import { useState, useMemo } from "react";
import { TrendingUp, Target, Flame, Dumbbell, Calendar, Award } from "lucide-react";
import type { CalEvent, CalMeal, CalTask, CalWorkout } from "../app/App";
import type { NutritionGoals } from "../data/commonFoods";
import {
  type NutritionRange,
  computeNutritionAnalytics,
} from "../lib/nutritionInsights";

function TargetLineChart({
  points,
  target,
  color,
  unit,
}: {
  points: { label: string; value: number }[];
  target: number;
  color: string;
  unit: string;
}) {
  if (points.length === 0) return null;
  const width = 460;
  const height = 135;
  const padX = 20;
  const padY = 18;

  const vals = [...points.map(p => p.value), target];
  const rawMin = Math.min(...vals, 0);
  const rawMax = Math.max(...vals, 1);
  const span = rawMax - rawMin || 1;

  const yFor = (v: number) => padY + (1 - (v - rawMin) / span) * (height - padY * 2);
  const targetY = yFor(target);

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    return { x, y: yFor(p.value), ...p };
  });

  const polyline = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");

  return (
    <div className="space-y-1.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <line
          x1={padX}
          y1={targetY}
          x2={width - padX}
          y2={targetY}
          stroke={color}
          strokeOpacity={0.45}
          strokeDasharray="4 4"
        />
        <text
          x={width - padX}
          y={targetY - 5}
          textAnchor="end"
          fontSize="9"
          fontWeight="600"
          fill={color}
        >
          Target {target} {unit}
        </text>
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle cx={c.x} cy={c.y} r={3.8} fill={color} />
            {(points.length <= 10 || idx === 0 || idx === points.length - 1) && (
              <text
                x={c.x}
                y={c.y - 8}
                textAnchor="middle"
                fontSize="9.5"
                fontWeight="700"
                fill={color}
              >
                {c.value}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="flex items-center justify-between text-[10px] font-medium text-[#5B6570] dark:text-[#9AA5B1] tabular-nums px-1">
        <span>{points[0].label}</span>
        {points.length > 2 && <span>{points[Math.floor(points.length / 2)].label}</span>}
        <span>{points[points.length - 1].label}</span>
      </div>
    </div>
  );
}

export function NutritionInsightsView({
  calMeals,
  goals,
  calWorkouts,
  calEvents,
  calTasks,
}: {
  calMeals: CalMeal[];
  goals: NutritionGoals;
  calWorkouts: CalWorkout[];
  calEvents: CalEvent[];
  calTasks: CalTask[];
}) {
  const [range, setRange] = useState<NutritionRange>("30d");
  const [chartMetric, setChartMetric] = useState<"calories" | "protein">("calories");

  const analytics = useMemo(
    () =>
      computeNutritionAnalytics({
        calMeals,
        goals,
        range,
        calWorkouts,
        calEvents,
        calTasks,
      }),
    [calMeals, goals, range, calWorkouts, calEvents, calTasks]
  );

  if (calMeals.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-3">
        <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
          <TrendingUp size={24} className="text-[#E67E5A]" />
        </div>
        <p className="text-sm font-semibold text-[#303841] dark:text-[#EFE8DD]">
          No nutrition insights yet
        </p>
        <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] max-w-sm">
          Log meals in Daily Log to track calorie consistency, protein hit rates, top protein foods, and workout-day correlations.
        </p>
      </div>
    );
  }

  const corr = analytics.correlations;
  const corrReady = corr.mealLoggedDays >= corr.minRequiredDays;
  const corrPct = Math.min(100, Math.round((corr.mealLoggedDays / corr.minRequiredDays) * 100));

  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-10 space-y-8" style={{ scrollbarWidth: "none" }}>
      {/* Range Toggle Header */}
      <div className="pt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Flame size={15} className="text-[#FF5722]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Calorie & Protein Consistency ({analytics.loggedDaysCount} logged day{analytics.loggedDaysCount === 1 ? "" : "s"})
          </p>
        </div>

        <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
          {(["7d", "30d", "all"] as NutritionRange[]).map(r => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold uppercase transition-colors ${
                range === r
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#303841] dark:text-[#EFE8DD]"
                  : "text-[#5B6570] dark:text-[#9AA5B1]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Summary KPIs + Consistency Line Chart */}
      <section className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[var(--divider)]">
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Daily Calories</p>
            <p className="text-xl font-bold tabular-nums text-[#FF5722] mt-0.5">
              {analytics.avgDailyCalories}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Avg Daily Protein</p>
            <p className="text-xl font-bold tabular-nums text-[#E67E5A] mt-0.5">
              {analytics.avgDailyProtein}g
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Protein Goal Hit Rate</p>
            <p className="text-xl font-bold tabular-nums text-[#76ABAE] mt-0.5">
              {analytics.proteinHitRatePct}%
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Calorie Accuracy (±10%)</p>
            <p className="text-xl font-bold tabular-nums text-[#D99B43] mt-0.5">
              {analytics.calorieAccuracyPct}%
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
            Daily Trend vs. Target
          </p>
          <div className="inline-flex rounded-full p-0.5 bg-[#E5DDD0] dark:bg-[#151B23] border border-[var(--divider)]">
            <button
              type="button"
              onClick={() => setChartMetric("calories")}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                chartMetric === "calories"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#FF5722]"
                  : "text-[#5B6570] dark:text-[#9AA5B1]"
              }`}
            >
              Calories
            </button>
            <button
              type="button"
              onClick={() => setChartMetric("protein")}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold ${
                chartMetric === "protein"
                  ? "bg-[#F7F3EC] dark:bg-[#26303D] text-[#E67E5A]"
                  : "text-[#5B6570] dark:text-[#9AA5B1]"
              }`}
            >
              Protein
            </button>
          </div>
        </div>

        {analytics.dailySeries.length > 0 ? (
          <TargetLineChart
            points={analytics.dailySeries.map(d => ({
              label: d.dateLabel,
              value: chartMetric === "calories" ? d.calories : d.protein,
            }))}
            target={chartMetric === "calories" ? goals.calories : goals.protein}
            color={chartMetric === "calories" ? "#FF5722" : "#E67E5A"}
            unit={chartMetric === "calories" ? "kcal" : "g"}
          />
        ) : (
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No meals logged in this window.</p>
        )}
      </section>

      {/* 2. Actual vs Target Macro Split & 3. Meal Distribution */}
      <section className="pt-6 border-t border-[var(--divider)] grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Target size={15} className="text-[#E67E5A]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Actual vs. Target Macro Split
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">Actual Split</span>
                <span className="tabular-nums font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                  {analytics.macroSplit.actual.proteinPct}% P · {analytics.macroSplit.actual.carbsPct}% C · {analytics.macroSplit.actual.fatPct}% F
                </span>
              </div>
              <div className="h-3 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
                <div style={{ width: `${analytics.macroSplit.actual.proteinPct}%`, backgroundColor: "#E67E5A" }} />
                <div style={{ width: `${analytics.macroSplit.actual.carbsPct}%`, backgroundColor: "#D99B43" }} />
                <div style={{ width: `${analytics.macroSplit.actual.fatPct}%`, backgroundColor: "#76ABAE" }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#5B6570] dark:text-[#9AA5B1]">Target Split</span>
                <span className="tabular-nums font-semibold text-[#5B6570] dark:text-[#9AA5B1]">
                  {analytics.macroSplit.target.proteinPct}% P · {analytics.macroSplit.target.carbsPct}% C · {analytics.macroSplit.target.fatPct}% F
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex opacity-80">
                <div style={{ width: `${analytics.macroSplit.target.proteinPct}%`, backgroundColor: "#E67E5A" }} />
                <div style={{ width: `${analytics.macroSplit.target.carbsPct}%`, backgroundColor: "#D99B43" }} />
                <div style={{ width: `${analytics.macroSplit.target.fatPct}%`, backgroundColor: "#76ABAE" }} />
              </div>
            </div>
          </div>
        </div>

        {/* Meal Distribution */}
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Meal Distribution (% Calories / Protein)
          </p>
          <div className="space-y-2.5">
            {analytics.mealDistribution.map(slot => (
              <div key={slot.mealType} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">{slot.label}</span>
                  <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                    <strong className="text-[#FF5722]">{slot.caloriesPct}% cal</strong> · <strong className="text-[#E67E5A]">{slot.proteinPct}% pro</strong>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                  <div className="h-full rounded-full bg-[#FF5722]" style={{ width: `${slot.caloriesPct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Top Foods & Protein Drivers */}
      <section className="pt-6 border-t border-[var(--divider)] grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Award size={14} className="text-[#E67E5A]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Top Protein Drivers
            </p>
          </div>
          {analytics.topProteinDrivers.length === 0 ? (
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No protein logs in this period.</p>
          ) : (
            <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
              {analytics.topProteinDrivers.map((f, i) => (
                <div key={f.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                    {i + 1}. {f.name}
                  </span>
                  <span className="tabular-nums text-[#E67E5A] font-bold flex-shrink-0">
                    {f.totalProtein}g total ({f.count}×)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Most Frequently Logged
          </p>
          {analytics.topFrequentFoods.length === 0 ? (
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No food logs in this period.</p>
          ) : (
            <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
              {analytics.topFrequentFoods.map((f, i) => (
                <div key={f.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                    {i + 1}. {f.name}
                  </span>
                  <span className="tabular-nums text-[#5B6570] dark:text-[#9AA5B1] font-semibold flex-shrink-0">
                    {f.count}× · {f.totalCalories} kcal
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Cross-Domain Correlations */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
          Cross-Domain Correlations (Fitness & Schedule)
        </p>

        {!corrReady ? (
          <div className="py-4 border-y border-[var(--divider)] space-y-2.5">
            <p className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
              Building baseline ({corr.mealLoggedDays} / {corr.minRequiredDays} meal-logged days)
            </p>
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
              Log {corr.minRequiredDays - corr.mealLoggedDays} more day{corr.minRequiredDays - corr.mealLoggedDays === 1 ? "" : "s"} of meals to unlock Workout vs. Rest and Busy vs. Light schedule correlations.
            </p>
            <div className="h-1.5 max-w-md rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
              <div className="h-full rounded-full bg-[#76ABAE]" style={{ width: `${corrPct}%` }} />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-4 border-y border-[var(--divider)]">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                <Dumbbell size={14} className="text-[#FF5722]" /> Workout Days vs. Rest Days
              </div>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                Workout days ({corr.workoutDays}):{" "}
                <strong className="text-[#FF5722]">{corr.workoutAvgCal ?? "—"} kcal</strong> ·{" "}
                <strong className="text-[#E67E5A]">{corr.workoutProteinHitRate ?? "—"}% protein hit</strong>
              </p>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                Rest days ({corr.restDays}):{" "}
                <strong className="text-[#303841] dark:text-[#EFE8DD]">{corr.restAvgCal ?? "—"} kcal</strong> ·{" "}
                <strong className="text-[#76ABAE]">{corr.restProteinHitRate ?? "—"}% protein hit</strong>
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#303841] dark:text-[#EFE8DD]">
                <Calendar size={14} className="text-[#4D6D82]" /> Busy vs. Light/Moderate Days
              </div>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                Busy days ({corr.busyDays}):{" "}
                <strong className="text-[#FF5722]">{corr.busyProteinHitRate ?? "—"}% protein hit</strong> ·{" "}
                <strong className="text-[#D99B43]">{corr.busyCalAccuracy ?? "—"}% cal accuracy</strong>
              </p>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                Light / Mod days ({corr.lightModDays}):{" "}
                <strong className="text-[#76ABAE]">{corr.lightModProteinHitRate ?? "—"}% protein hit</strong> ·{" "}
                <strong className="text-[#D99B43]">{corr.lightModCalAccuracy ?? "—"}% cal accuracy</strong>
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
