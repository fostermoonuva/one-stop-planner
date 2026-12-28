import { AlertTriangle, CreditCard, TrendingUp, PieChart } from "lucide-react";
import { formatCurrency, formatCurrencyWhole } from "../lib/formatters";

export interface VarianceRow {
  id: string;
  name: string;
  color: string;
  categoryType: "fixed" | "flexible";
  expected: number;
  actual: number;
  variance: number; // actual - expected (positive = over, negative = under)
}

export interface WatchlistRow {
  id: string;
  name: string;
  pctSpent: number;
  remaining: number;
  dailyCap: number;
  daysLeft: number;
  status: "watch" | "over-pace" | "over-budget";
}

export interface AllocationMix {
  fixedPct: number;
  flexiblePct: number;
  taxPct: number;
  investPct: number;
  netPct: number;
}

export interface CreditCardSnapshot {
  totalChargesThisMonth: number;
  totalPaymentsThisMonth: number;
  totalCurrentBalance: number;
  totalLimit: number;
  utilizationPct: number;
  cardCount: number;
}

export interface BudgetInsightsPanelProps {
  monthLabel: string;
  varianceRows: VarianceRow[];
  watchlist: WatchlistRow[];
  plannedMix: AllocationMix;
  actualMix: AllocationMix;
  plannedIncome: number;
  actualIncome: number;
  creditSnapshot: CreditCardSnapshot;
}

export function BudgetInsightsPanel({
  monthLabel,
  varianceRows,
  watchlist,
  plannedMix,
  actualMix,
  plannedIncome,
  actualIncome,
  creditSnapshot,
}: BudgetInsightsPanelProps) {
  const maxAbsVariance = Math.max(
    1,
    ...varianceRows.map(r => Math.abs(r.variance))
  );

  const allocationSegments = [
    { key: "fixedPct" as const, label: "Fixed", color: "#4D6D82" },
    { key: "flexiblePct" as const, label: "Flexible", color: "#3B6FD8" },
    { key: "taxPct" as const, label: "Taxes", color: "#D99B43" },
    { key: "investPct" as const, label: "Invest", color: "#7B6D8D" },
    { key: "netPct" as const, label: "Net Surplus", color: "#76ABAE" },
  ];

  return (
    <div className="py-6 space-y-8">
      {/* 1. Pacing Watchlist */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <AlertTriangle size={15} className="text-[var(--accent-tint-fg)]" />
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
            Pacing Watchlist · {monthLabel}
          </p>
        </div>

        {watchlist.length === 0 ? (
          <div className="p-4 rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/70 dark:bg-[#26303D]/60 text-xs text-[#76ABAE] font-semibold">
            All flexible categories are currently on track for this month.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {watchlist.slice(0, 3).map(item => {
              const badgeColor =
                item.status === "over-budget"
                  ? "#3B6FD8"
                  : item.status === "over-pace"
                  ? "#5B8DEF"
                  : "#D99B43";
              const badgeLabel =
                item.status === "over-budget"
                  ? "Over Budget"
                  : item.status === "over-pace"
                  ? "Over Pace"
                  : "Watch";

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/75 dark:bg-[#26303D]/65 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#303841] dark:text-[#EFE8DD] truncate">
                      {item.name}
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0"
                      style={{ backgroundColor: `${badgeColor}1E`, color: badgeColor }}
                    >
                      {badgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums leading-relaxed">
                    {item.status === "over-budget" ? (
                      <>
                        At <strong className="text-[var(--accent-tint-fg)]">{item.pctSpent}%</strong> —{" "}
                        <strong className="text-[var(--accent-tint-fg)]">{formatCurrencyWhole(Math.abs(item.remaining))}</strong> over cap.
                      </>
                    ) : (
                      <>
                        At <strong style={{ color: badgeColor }}>{item.pctSpent}%</strong> with{" "}
                        <strong>{item.daysLeft} day{item.daysLeft === 1 ? "" : "s"}</strong> left — keep it under{" "}
                        <strong className="text-[#303841] dark:text-[#EFE8DD]">
                          {formatCurrencyWhole(Math.max(0, item.dailyCap))}/day
                        </strong>{" "}
                        to finish on budget.
                      </>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Expected vs Actual Variance Breakdown (Diverging Bars) */}
      <section className="pt-6 border-t border-[var(--divider)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp size={15} className="text-[#76ABAE]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Expected vs. Actual Variance
            </p>
          </div>
          <div className="flex items-center gap-4 text-[10px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#76ABAE]">
              <span className="w-2.5 h-2 rounded-sm bg-[#76ABAE]" /> Under Budget
            </span>
            <span className="inline-flex items-center gap-1.5 text-[var(--accent-tint-fg)]">
              <span className="w-2.5 h-2 rounded-sm bg-[var(--accent-primary)]" /> Over Budget
            </span>
          </div>
        </div>

        {varianceRows.length === 0 ? (
          <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
            Assign monthly categories to inspect budget variance.
          </p>
        ) : (
          <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
            {varianceRows.map(row => {
              const isOver = row.variance > 0;
              const pctWidth = Math.min(100, Math.round((Math.abs(row.variance) / maxAbsVariance) * 100));
              return (
                <div key={row.id} className="py-3 grid grid-cols-1 sm:grid-cols-12 items-center gap-2">
                  <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: row.color }} />
                    <span className="text-xs font-semibold text-[#303841] dark:text-[#EFE8DD] truncate">
                      {row.name}
                    </span>
                    <span className="text-[10px] uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      {row.categoryType === "fixed" ? "Fix" : "Flex"}
                    </span>
                  </div>

                  {/* Diverging Bar */}
                  <div className="sm:col-span-5 flex items-center">
                    <div className="w-1/2 flex justify-end pr-0.5">
                      {!isOver && row.variance < 0 && (
                        <div
                          className="h-2.5 rounded-l-full bg-[#76ABAE] transition-all duration-500"
                          style={{ width: `${pctWidth}%` }}
                        />
                      )}
                    </div>
                    <div className="w-px h-5 bg-[var(--divider)] flex-shrink-0" />
                    <div className="w-1/2 flex justify-start pl-0.5">
                      {isOver && (
                        <div
                          className="h-2.5 rounded-r-full bg-[var(--accent-primary)] transition-all duration-500"
                          style={{ width: `${pctWidth}%` }}
                        />
                      )}
                    </div>
                  </div>

                  <div className="sm:col-span-3 flex items-center justify-end gap-2 text-xs tabular-nums">
                    <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                      {formatCurrencyWhole(row.actual)}/{formatCurrencyWhole(row.expected)}
                    </span>
                    <span className="font-bold" style={{ color: isOver ? "#3B6FD8" : "#76ABAE" }}>
                      {isOver ? `+${formatCurrencyWhole(row.variance)}` : formatCurrencyWhole(-Math.abs(row.variance))}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Monthly Net & Allocation Summary + 4. Credit Card Statement Snapshot */}
      <section className="pt-6 border-t border-[var(--divider)] grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Allocation Stacked Bars */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <PieChart size={15} className="text-[#7B6D8D]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Income Allocation (Planned vs. Actual)
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                <span className="font-semibold text-[#5B6570] dark:text-[#9AA5B1]">Planned Mix</span>
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">
                  ${plannedIncome.toFixed(0)} income
                </span>
              </div>
              <div className="h-3 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
                {allocationSegments.map(seg => {
                  const pct = Math.max(0, plannedMix[seg.key]);
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={seg.key}
                      title={`${seg.label}: ${pct}%`}
                      style={{ width: `${pct}%`, backgroundColor: seg.color }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5 tabular-nums">
                <span className="font-semibold text-[#303841] dark:text-[#EFE8DD]">Actual Mix</span>
                <span className="text-[#303841] dark:text-[#EFE8DD] font-semibold">
                  ${actualIncome.toFixed(0)} income
                </span>
              </div>
              <div className="h-3.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden flex">
                {allocationSegments.map(seg => {
                  const pct = Math.max(0, actualMix[seg.key]);
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={seg.key}
                      title={`${seg.label}: ${pct}%`}
                      style={{ width: `${pct}%`, backgroundColor: seg.color }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 text-[11px] tabular-nums">
              {allocationSegments.map(seg => (
                <span key={seg.key} className="inline-flex items-center gap-1.5 text-[#5B6570] dark:text-[#9AA5B1]">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seg.color }} />
                  {seg.label}: <strong className="text-[#303841] dark:text-[#EFE8DD]">{Math.max(0, actualMix[seg.key])}%</strong>
                  <span className="opacity-70">(plan {Math.max(0, plannedMix[seg.key])}%)</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Credit Card Statement Snapshot */}
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <CreditCard size={15} className="text-[#5B8DEF]" />
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
              Credit Card Statement Snapshot
            </p>
          </div>

          {creditSnapshot.cardCount === 0 ? (
            <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">
              No credit card accounts added yet.
            </p>
          ) : (
            <div className="p-4 rounded-2xl border border-[var(--divider)] bg-[#F7F3EC]/75 dark:bg-[#26303D]/65 space-y-3.5">
              <div className="grid grid-cols-2 gap-4 tabular-nums">
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Charges This Month</p>
                  <p className="text-lg font-bold text-[var(--accent-tint-fg)]">
                    {formatCurrency(creditSnapshot.totalChargesThisMonth)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">Payments Made</p>
                  <p className="text-lg font-bold text-[#76ABAE]">
                    {formatCurrency(creditSnapshot.totalPaymentsThisMonth)}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[var(--divider)]">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-[#5B6570] dark:text-[#9AA5B1]">Utilization</span>
                  <span
                    className="font-bold"
                    style={{
                      color:
                        creditSnapshot.utilizationPct >= 30
                          ? "#3B6FD8"
                          : creditSnapshot.utilizationPct >= 15
                          ? "#D99B43"
                          : "#76ABAE",
                    }}
                  >
                    {creditSnapshot.utilizationPct.toFixed(1)}%
                    {creditSnapshot.totalLimit > 0
                      ? ` ($${creditSnapshot.totalCurrentBalance.toFixed(0)} / $${creditSnapshot.totalLimit.toFixed(0)})`
                      : ""}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, Math.max(0, creditSnapshot.utilizationPct))}%`,
                      backgroundColor:
                        creditSnapshot.utilizationPct >= 30
                          ? "#3B6FD8"
                          : creditSnapshot.utilizationPct >= 15
                          ? "#D99B43"
                          : "#76ABAE",
                    }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs tabular-nums pt-1">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">Remaining Balance to Pay Off</span>
                <span className="font-bold text-[#303841] dark:text-[#EFE8DD]">
                  {formatCurrency(creditSnapshot.totalCurrentBalance)}
                </span>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
