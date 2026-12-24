import type { Account, BudgetTransaction } from "../components/BudgetView";

export type CreditStatementStatus = "open_cycle" | "paid" | "due" | "due_today" | "overdue";

export interface CreditStatementSnapshot {
  accountId: string;
  closeDate: string;          // YYYY-MM-DD
  dueDate: string;            // YYYY-MM-DD
  dueMonthKey: string;        // YYYY-MM
  nextCloseDate: string;      // YYYY-MM-DD
  currentDebt: number;
  statementBalanceAtClose: number;
  postCloseCharges: number;
  postClosePayments: number;
  remainingStatementDue: number;
  nextStatementBalance: number;
  manuallyPaid: boolean;
  status: CreditStatementStatus;
  daysUntilDue: number;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(year, month1, 0).getDate();
}

export function formatMonthDay(dateKey: string): string {
  const [, m, d] = dateKey.slice(0, 10).split("-").map(Number);
  return `${MONTH_SHORT[(m || 1) - 1]} ${d || 1}`;
}

function clampDate(year: number, month1: number, day: number): string {
  let y = year;
  let m = month1;
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  const maxD = daysInMonth(y, m);
  const clamped = Math.max(1, Math.min(maxD, day));
  return `${y}-${pad2(m)}-${pad2(clamped)}`;
}

function addMonthsYM(year: number, month1: number, delta: number): { year: number; month1: number } {
  const idx = year * 12 + (month1 - 1) + delta;
  return { year: Math.floor(idx / 12), month1: (idx % 12) + 1 };
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function diffCalendarDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = toKey.slice(0, 10).split("-").map(Number);
  const a = new Date(fy, (fm || 1) - 1, fd || 1).getTime();
  const b = new Date(ty, (tm || 1) - 1, td || 1).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function computeDueAndNextCloseForClose(
  closeYear: number,
  closeMonth1: number,
  statementCloseDay: number,
  paymentDueDay: number
): { closeDate: string; dueDate: string; nextCloseDate: string } {
  const closeDate = clampDate(closeYear, closeMonth1, statementCloseDay);
  const dueOffset = paymentDueDay < statementCloseDay ? 1 : 0;
  const dueYM = addMonthsYM(closeYear, closeMonth1, dueOffset);
  const dueDate = clampDate(dueYM.year, dueYM.month1, paymentDueDay);
  const nextYM = addMonthsYM(closeYear, closeMonth1, 1);
  const nextCloseDate = clampDate(nextYM.year, nextYM.month1, statementCloseDay);
  return { closeDate, dueDate, nextCloseDate };
}

function buildSnapshotFromDates(
  account: Account,
  currentDisplayedBalance: number,
  transactions: BudgetTransaction[],
  closeDate: string,
  dueDate: string,
  nextCloseDate: string,
  todayKey: string
): CreditStatementSnapshot {
  const dueMonthKey = dueDate.slice(0, 7);
  const currentDebt = Math.max(0, -currentDisplayedBalance);
  const manuallyPaid = Boolean(account.paidBillMonths?.[dueMonthKey]);

  let postCloseCharges = 0;
  let postClosePayments = 0;

  for (const tx of transactions) {
    if (!tx.date || tx.date.slice(0, 10) <= closeDate) continue;
    if (tx.date.slice(0, 10) > todayKey) continue;
    if (tx.type === "expense" && tx.accountId === account.id) {
      postCloseCharges += Number(tx.amount) || 0;
    } else if (
      tx.type === "credit_payment" &&
      (tx.toAccountId === account.id || (!tx.toAccountId && tx.accountId === account.id))
    ) {
      postClosePayments += Number(tx.amount) || 0;
    }
  }

  // Exact locked-in statement balance anchored to currentDebt
  const statementBalanceAtClose = Math.max(0, currentDebt - postCloseCharges + postClosePayments);
  const rawRemainingDue = Math.max(0, statementBalanceAtClose - postClosePayments);
  const remainingStatementDue = manuallyPaid ? 0 : rawRemainingDue;
  const nextStatementBalance = Math.max(0, currentDebt - remainingStatementDue);
  const daysUntilDue = diffCalendarDays(todayKey, dueDate);

  let status: CreditStatementStatus;
  if (todayKey < closeDate) {
    status = "open_cycle";
  } else if (remainingStatementDue <= 0.009 || statementBalanceAtClose <= 0.009) {
    status = "paid";
  } else if (todayKey === dueDate) {
    status = "due_today";
  } else if (todayKey > dueDate) {
    status = "overdue";
  } else {
    status = "due";
  }

  return {
    accountId: account.id,
    closeDate,
    dueDate,
    dueMonthKey,
    nextCloseDate,
    currentDebt,
    statementBalanceAtClose,
    postCloseCharges,
    postClosePayments,
    remainingStatementDue: Number(remainingStatementDue.toFixed(2)),
    nextStatementBalance: Number(nextStatementBalance.toFixed(2)),
    manuallyPaid,
    status,
    daysUntilDue,
  };
}

/**
 * Returns the active (most recently closed) statement cycle snapshot for a credit card
 * as of `today`. Falls back gracefully for legacy cards without `statementCloseDay`.
 */
export function getActiveCreditStatement(
  account: Account,
  currentDisplayedBalance: number,
  transactions: BudgetTransaction[],
  today: Date = new Date()
): CreditStatementSnapshot | null {
  if (account.type !== "credit" || (!account.paymentDueDay && !account.statementCloseDay)) {
    return null;
  }

  const todayKey = toDateKey(today);
  const y = today.getFullYear();
  const m1 = today.getMonth() + 1;

  if (account.statementCloseDay && account.paymentDueDay) {
    const thisMonthClose = clampDate(y, m1, account.statementCloseDay);
    const closeYM = thisMonthClose <= todayKey ? { year: y, month1: m1 } : addMonthsYM(y, m1, -1);
    const { closeDate, dueDate, nextCloseDate } = computeDueAndNextCloseForClose(
      closeYM.year,
      closeYM.month1,
      account.statementCloseDay,
      account.paymentDueDay
    );
    return buildSnapshotFromDates(
      account,
      currentDisplayedBalance,
      transactions,
      closeDate,
      dueDate,
      nextCloseDate,
      todayKey
    );
  }

  // Fallback for legacy cards that only have paymentDueDay set
  const dueDay = account.paymentDueDay ?? 1;
  const prevYM = addMonthsYM(y, m1, -1);
  const closeDate = clampDate(prevYM.year, prevYM.month1, daysInMonth(prevYM.year, prevYM.month1));
  const dueDate = clampDate(y, m1, dueDay);
  const nextCloseDate = clampDate(y, m1, daysInMonth(y, m1));
  return buildSnapshotFromDates(
    account,
    currentDisplayedBalance,
    transactions,
    closeDate,
    dueDate,
    nextCloseDate,
    todayKey
  );
}

/**
 * Returns the statement cycle snapshot for a SPECIFIC due-date month ("YYYY-MM"),
 * used by CalendarView across Month, Week, and Day views.
 */
export function getStatementForDueMonth(
  account: Account,
  currentDisplayedBalance: number,
  transactions: BudgetTransaction[],
  dueYear: number,
  dueMonth1: number,
  today: Date = new Date()
): CreditStatementSnapshot | null {
  if (account.type !== "credit" || !account.paymentDueDay) {
    return null;
  }

  const todayKey = toDateKey(today);

  if (account.statementCloseDay) {
    const closeOffset = account.paymentDueDay < account.statementCloseDay ? -1 : 0;
    const closeYM = addMonthsYM(dueYear, dueMonth1, closeOffset);
    const { closeDate, dueDate, nextCloseDate } = computeDueAndNextCloseForClose(
      closeYM.year,
      closeYM.month1,
      account.statementCloseDay,
      account.paymentDueDay
    );
    return buildSnapshotFromDates(
      account,
      currentDisplayedBalance,
      transactions,
      closeDate,
      dueDate,
      nextCloseDate,
      todayKey
    );
  }

  const prevYM = addMonthsYM(dueYear, dueMonth1, -1);
  const closeDate = clampDate(prevYM.year, prevYM.month1, daysInMonth(prevYM.year, prevYM.month1));
  const dueDate = clampDate(dueYear, dueMonth1, account.paymentDueDay);
  const nextCloseDate = clampDate(dueYear, dueMonth1, daysInMonth(dueYear, dueMonth1));
  return buildSnapshotFromDates(
    account,
    currentDisplayedBalance,
    transactions,
    closeDate,
    dueDate,
    nextCloseDate,
    todayKey
  );
}
