import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { 
  Wallet, Plus, TrendingUp, TrendingDown, MoreHorizontal, 
  ChevronLeft, ChevronRight, ChevronDown, ChevronUp, AlertTriangle, 
  Settings, X, CreditCard,
  Target, ArrowRight, Clock, Shield, Sliders, Repeat
} from "lucide-react";
import { CustomDatePicker } from "./ui/CustomDatePicker";
import { getActiveCreditStatement, formatMonthDay } from "../lib/creditStatements";
import { formatDisplayDate } from "../lib/formatters";
import {
  BudgetInsightsPanel,
  type AllocationMix,
  type CreditCardSnapshot,
  type VarianceRow,
  type WatchlistRow,
} from "./BudgetInsightsPanel";

const USD_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatUsdExact(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  const normalized = Object.is(safe, -0) ? 0 : safe;
  return USD_FORMATTER.format(normalized);
}

// ─── Enhanced Types ───────────────────────────────────────────────────────────
export interface Account {
  id: string;
  name: string;
  type: "checking" | "credit" | "cash" | "hysa" | "investment" | "savings";
  currentBalance: number;
  creditLimit?: number;
  creditUtilizationAlertThreshold?: number;
  statementCloseDay?: number; // 1–31
  paymentDueDay?: number; // 1–31
  paidBillMonths?: Record<string, boolean>; // dueMonthKey "YYYY-MM" -> true
}

export interface Category {
  id: string;
  name: string;
  color: string;
  type: "expense" | "income";
  categoryType?: "fixed" | "flexible";
  icon?: string;
  excludeFromBudget?: boolean;
}

export interface BudgetCategory extends Category {
  monthlyCap: number;
}

export interface MonthlyBudgetCategory {
  id: string;
  categoryId: string;
  monthKey: string;
  allocatedAmount: number;
}

export type PaymentMethod = "debit" | "credit" | "cash";
export type FlowType = "spending" | "saving" | "investing" | "income";
export type TransactionType = "expense" | "income" | "transfer" | "credit_payment";
export type TransferSubtype = "standard" | "tax_withholding" | "investment_tba" | "investment_other";

export interface BudgetTransaction {
  id: string;
  categoryId?: string | null;
  amount: number;
  description: string;
  date: string;
  type: TransactionType;
  accountId: string;
  fromAccountId?: string;
  toAccountId?: string;
  paymentMethod: PaymentMethod;
  isCreditPaid: boolean;
  flowType: FlowType;
  transferSubtype?: TransferSubtype;
  recurringId?: string | null;
  excludeFromBudget?: boolean;
}

export function isTransactionExcludedFromMonthlyBudget(
  tx: BudgetTransaction,
  monthCategories: { id: string; excludeFromBudget?: boolean }[]
): boolean {
  if (tx.type !== "expense") return false;
  if (tx.excludeFromBudget) return true;
  if (!tx.categoryId) return false;
  const cat = monthCategories.find(c => c.id === tx.categoryId);
  return Boolean(cat?.excludeFromBudget);
}

export interface TransactionItem {
  id: string;
  transactionId: string;
  description: string;
  amount: number;
  flowType: FlowType;
}

export interface CategoryGroupSet {
  id: string;
  name: string;
  categories: { name: string; color: string; monthlyCap: number; categoryType?: "fixed" | "flexible"; excludeFromBudget?: boolean }[];
}

export interface IncomeMilestone {
  date: string; // "YYYY-MM"
  amount: number;
}

export interface OutlookProjection {
  incomeMilestones: IncomeMilestone[];
  expenseEscalationRates: Record<string, number>;
  liquidGrowthRate: number;
  investmentGrowthRate: number;
}

export interface BudgetMetadata {
  lastUpdatedByMonth: Record<string, string>; // "YYYY-MM" -> ISO timestamp
  lastBudgetUpdate: string;
  expectedIncomeByMonth?: Record<string, number>;
  expectedTaxByMonth?: Record<string, number>;
  expectedInvestByMonth?: Record<string, number>;
  includePreviousSurplusByMonth?: Record<string, boolean>;
  includePreviousDeficitByMonth?: Record<string, boolean>;
}

export interface SurplusCarryover {
  id: string;
  fromMonth: string;
  toMonth: string;
  amount: number;
  applied: boolean;
}

export interface RecurringTransaction {
  id: string;
  title: string;
  type: "income" | "expense" | "transfer" | "investment";
  amount: number;
  accountId: string; // Source account (or primary account for income/expense)
  toAccountId?: string; // Destination account for transfers/investments
  transferSubtype?: TransferSubtype; // standard | tax_withholding | investment_tba | investment_other
  categoryId?: string | null;
  dayOfMonth: number; // 1–31, or -1 for Last day of month
  dayOfWeek?: number; // 0 = Sun .. 6 = Sat
  startDate?: string; // YYYY-MM-DD anchor for biweekly / yearly
  frequency: "monthly" | "biweekly" | "weekly" | "yearly";
  active: boolean;
  lastConfirmedMonth?: string; // YYYY-MM (legacy)
  postedMonths?: Record<string, string>; // "YYYY-MM" or "YYYY-MM-DD" -> transactionId
  skippedMonths?: Record<string, boolean>; // "YYYY-MM" -> true
  handledPeriods?: Record<string, "confirmed" | "skipped">; // periodKey -> status
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEKDAY_PILLS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function daysInYearMonth(year: number, month1: number): number {
  return new Date(year, month1, 0).getDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toLocalDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function fmtShortDate(dateKey: string): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  const [y, m, d] = dateKey.slice(0, 10).split("-").map(Number);
  return `${MONTH_NAMES_SHORT[(m || 1) - 1]} ${d}, ${y}`;
}

function computeRecurringDateForMonth(rec: RecurringTransaction, monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const maxDay = daysInYearMonth(y, m);

  if (rec.frequency === "monthly") {
    const rawDay = rec.dayOfMonth ?? 1;
    const clamped = rawDay === -1 ? maxDay : Math.max(1, Math.min(maxDay, rawDay));
    return `${y}-${pad2(m)}-${pad2(clamped)}`;
  }

  if (rec.frequency === "yearly" && rec.startDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate)) {
    const [, sm, sd] = rec.startDate.split("-").map(Number);
    const clamped = Math.max(1, Math.min(daysInYearMonth(y, sm), sd));
    return `${y}-${pad2(sm)}-${pad2(clamped)}`;
  }

  const targetDow = rec.dayOfWeek ?? 5; // default Fri
  const firstOfMonth = new Date(y, m - 1, 1);
  const diff = (targetDow - firstOfMonth.getDay() + 7) % 7;
  const firstMatch = 1 + diff;
  return `${y}-${pad2(m)}-${pad2(Math.min(maxDay, firstMatch))}`;
}

function computeNextDueDate(rec: RecurringTransaction, ref = new Date()): string {
  const today = new Date(ref);
  today.setHours(0, 0, 0, 0);
  const y = today.getFullYear();
  const m = today.getMonth() + 1;

  if (rec.frequency === "monthly") {
    const maxCurr = daysInYearMonth(y, m);
    const dayCurr = rec.dayOfMonth === -1 ? maxCurr : Math.max(1, Math.min(maxCurr, rec.dayOfMonth || 1));
    const cand = new Date(y, m - 1, dayCurr);
    if (cand >= today) return toLocalDateKey(cand);
    const nm = m === 12 ? 1 : m + 1;
    const ny = m === 12 ? y + 1 : y;
    const maxNext = daysInYearMonth(ny, nm);
    const dayNext = rec.dayOfMonth === -1 ? maxNext : Math.max(1, Math.min(maxNext, rec.dayOfMonth || 1));
    return toLocalDateKey(new Date(ny, nm - 1, dayNext));
  }

  if (rec.frequency === "weekly") {
    const dow = rec.dayOfWeek ?? 5;
    const delta = (dow - today.getDay() + 7) % 7;
    const next = new Date(today);
    next.setDate(today.getDate() + delta);
    return toLocalDateKey(next);
  }

  if (rec.frequency === "biweekly") {
    const anchor = rec.startDate ? new Date(rec.startDate + "T00:00:00") : new Date(today);
    if (!Number.isFinite(anchor.getTime())) return toLocalDateKey(today);
    const next = new Date(anchor);
    if (next < today) {
      const diffDays = Math.ceil((today.getTime() - next.getTime()) / (1000 * 60 * 60 * 24));
      const steps = Math.ceil(diffDays / 14);
      next.setDate(next.getDate() + steps * 14);
    }
    return toLocalDateKey(next);
  }

  // yearly
  if (rec.startDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate)) {
    const [, sm, sd] = rec.startDate.split("-").map(Number);
    const thisYr = new Date(y, sm - 1, Math.min(sd, daysInYearMonth(y, sm)));
    if (thisYr >= today) return toLocalDateKey(thisYr);
    return toLocalDateKey(new Date(y + 1, sm - 1, Math.min(sd, daysInYearMonth(y + 1, sm))));
  }
  return toLocalDateKey(today);
}

function formatRecurringBadge(rec: RecurringTransaction): string {
  if (rec.frequency === "monthly") {
    return rec.dayOfMonth === -1 ? "Monthly · Last day" : `Monthly · ${ordinal(rec.dayOfMonth || 1)}`;
  }
  if (rec.frequency === "weekly") {
    return `Weekly · ${WEEKDAY_SHORT[rec.dayOfWeek ?? 5]}`;
  }
  if (rec.frequency === "biweekly") {
    return `Biweekly · ${WEEKDAY_SHORT[rec.dayOfWeek ?? 5]}`;
  }
  if (rec.startDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate)) {
    const [, sm, sd] = rec.startDate.split("-").map(Number);
    return `Yearly · ${MONTH_NAMES_SHORT[(sm || 1) - 1]} ${sd}`;
  }
  return "Yearly";
}

function formatRecurringPreview(rec: RecurringTransaction): string {
  const next = fmtShortDate(computeNextDueDate(rec));
  if (rec.frequency === "monthly") {
    const when = rec.dayOfMonth === -1 ? "the last day" : `the ${ordinal(rec.dayOfMonth || 1)}`;
    return `Recurs on ${when} of every month · Next: ${next}`;
  }
  if (rec.frequency === "weekly") {
    return `Recurs every ${WEEKDAY_FULL[rec.dayOfWeek ?? 5]} · Next: ${next}`;
  }
  if (rec.frequency === "biweekly") {
    return `Recurs every other ${WEEKDAY_FULL[rec.dayOfWeek ?? 5]} · Next: ${next}`;
  }
  if (rec.startDate && /^\d{4}-\d{2}-\d{2}$/.test(rec.startDate)) {
    const [, sm, sd] = rec.startDate.split("-").map(Number);
    return `Recurs every ${MONTH_NAMES_SHORT[(sm || 1) - 1]} ${sd} · Next: ${next}`;
  }
  return `Recurs yearly · Next: ${next}`;
}

interface BudgetViewProps {
  categories: Category[];
  monthlyBudgetCategories: MonthlyBudgetCategory[];
  transactions: BudgetTransaction[];
  accounts: Account[];
  categoryGroupSets: CategoryGroupSet[];
  transactionItems: TransactionItem[];
  budgetMetadata: BudgetMetadata | null;
  surplusCarryovers: SurplusCarryover[];
  
  // Callbacks
  onAddCategory: (category: Category) => void;
  onUpdateCategory?: (category: Category) => void;
  onAddMonthlyCategory: (monthlyCat: MonthlyBudgetCategory) => void;
  onUpdateMonthlyCategory: (monthlyCat: MonthlyBudgetCategory) => void;
  onRemoveMonthlyCategory: (monthlyCatId: string) => void;
  onDeleteCategory: (id: string) => void;
  onAddTransaction: (transaction: BudgetTransaction) => void;
  onUpdateTransaction: (transaction: BudgetTransaction) => void;
  onDeleteTransaction: (id: string) => void;
  onAddTransactionItem: (item: TransactionItem) => void;
  onAddAccount: (account: Account) => void;
  onDeleteAccount: (id: string) => void;
  onUpdateAccount: (account: Account) => void;
  onUpdateAccounts: (accounts: Account[]) => void;
  onSaveCategoryGroupSet: (set: CategoryGroupSet) => void;
  onApplyCategoryGroupSet: (setId: string) => void;
  onUpdateBudgetMetadata: (metadata: BudgetMetadata) => void;
  onCreateSurplusCarryover: (carryover: SurplusCarryover) => void;
  onMarkSurplusApplied: (carryoverId: string) => void;
  recurringTransactions?: RecurringTransaction[];
  onSaveRecurring?: (rec: RecurringTransaction) => void;
  onDeleteRecurring?: (id: string) => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const getMonthKey = (date: Date) => {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const getMonthTransactions = (transactions: BudgetTransaction[], monthKey: string) => {
  return transactions.filter(t => t.date.startsWith(monthKey));
};

const getCategoryTotal = (transactions: BudgetTransaction[], categoryId: string, monthKey: string) => {
  return getMonthTransactions(transactions, monthKey)
    .filter(t => t.categoryId === categoryId && t.type === "expense" && !t.excludeFromBudget)
    .reduce((sum, t) => sum + t.amount, 0);
};

/** Raw total including off-budget items (used for Off-Budget / Sinking Fund category progress bars). */
const getRawCategoryTotal = (transactions: BudgetTransaction[], categoryId: string, monthKey: string) => {
  return getMonthTransactions(transactions, monthKey)
    .filter(t => t.categoryId === categoryId && t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);
};

const getDaysInMonth = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month, 0).getDate();
};

const getDaysElapsed = (monthKey: string) => {
  const [year, month] = monthKey.split("-").map(Number);
  const today = new Date();
  if (today.getFullYear() !== year || today.getMonth() + 1 !== month) {
    return getDaysInMonth(monthKey);
  }
  return today.getDate();
};

const calculateDailySpendingRate = (transactions: BudgetTransaction[], monthKey: string, monthlyCats: MonthlyBudgetCategory[], categories: Category[]) => {
  const monthTrans = getMonthTransactions(transactions, monthKey);
  const totalSpent = monthTrans
    .filter(t => !isTransactionExcludedFromMonthlyBudget(t, categories) && t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);
  
  const daysElapsed = getDaysElapsed(monthKey);
  const daysInMonth = getDaysInMonth(monthKey);
  
  if (daysElapsed === 0) return { current: 0, projected: 0, totalBudget: 0 };
  
  const dailyRate = totalSpent / daysElapsed;
  const projectedMonthly = dailyRate * daysInMonth;
  
  const totalBudget = monthlyCats.reduce((sum, mc) => {
    const cat = categories.find(c => c.id === mc.categoryId);
    return sum + (cat && cat.type === "expense" && !cat.excludeFromBudget ? mc.allocatedAmount : 0);
  }, 0);
  
  return { current: dailyRate, projected: projectedMonthly, totalBudget };
};

const calculateAccountBalances = (accounts: Account[], transactions: BudgetTransaction[]) => {
  // Use ALL transactions across all months to calculate true account balances
  // The account's currentBalance is the starting balance, and we adjust it with all historical transactions
  return accounts.map(account => {
    const accountTrans = transactions.filter(t => t.accountId === account.id);
    const income = accountTrans
      .filter(t => t.type === "income")
      .reduce((sum, t) => sum + t.amount, 0);
    const expenses = accountTrans
      .filter(t => t.type === "expense")
      .reduce((sum, t) => sum + t.amount, 0);
    
    // Transfers: money leaving this account (from) decreases balance, money arriving (to) increases balance
    const transfersOut = transactions
      .filter(t => t.type === "transfer" && t.fromAccountId === account.id)
      .reduce((sum, t) => sum + t.amount, 0);
    const transfersIn = transactions
      .filter(t => t.type === "transfer" && t.toAccountId === account.id)
      .reduce((sum, t) => sum + t.amount, 0);
    
    // Credit payments: money leaving this account (from) decreases balance, money arriving (to) increases balance
    const creditPaymentsOut = transactions
      .filter(t => t.type === "credit_payment" && t.fromAccountId === account.id)
      .reduce((sum, t) => sum + t.amount, 0);
    const creditPaymentsIn = transactions
      .filter(t => t.type === "credit_payment" && t.toAccountId === account.id)
      .reduce((sum, t) => sum + t.amount, 0);
    
    // Calculate balance based on account type
    let calculatedBalance: number;
    if (account.type === "credit") {
      // Credit card debt is represented as <= 0: expenses/transfers out increase debt, payments/credits reduce debt
      calculatedBalance = account.currentBalance + income - expenses + creditPaymentsIn - creditPaymentsOut + transfersIn - transfersOut;
    } else {
      // Liquid accounts (checking, savings, cash, hysa, investment)
      calculatedBalance = account.currentBalance + income - expenses - transfersOut + transfersIn - creditPaymentsOut + creditPaymentsIn;
    }
    
    return {
      ...account,
      currentBalance: calculatedBalance
    };
  });
};

// ─── Budget View ──────────────────────────────────────────────────────────────
export default function BudgetView({
  categories,
  monthlyBudgetCategories,
  transactions,
  accounts,
  categoryGroupSets,
  budgetMetadata,
  surplusCarryovers,
  onAddCategory,
  onUpdateCategory,
  onAddMonthlyCategory,
  onUpdateMonthlyCategory,
  onRemoveMonthlyCategory,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onAddAccount,
  onDeleteAccount,
  onUpdateAccount,
  onUpdateAccounts: _onUpdateAccounts,
  onSaveCategoryGroupSet,
  onApplyCategoryGroupSet,
  onUpdateBudgetMetadata,
  recurringTransactions = [],
  onSaveRecurring,
  onDeleteRecurring,
}: BudgetViewProps) {
  const _budgetSubTab: "overview" = "overview"; void _budgetSubTab;
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [showPlanTargets, setShowPlanTargets] = useState(false);
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [skippedRecurringIds, setSkippedRecurringIds] = useState<string[]>([]);
  const [recDraft, setRecDraft] = useState<{
    id?: string;
    title: string;
    type: "income" | "expense" | "transfer" | "investment";
    amount: string;
    accountId: string;
    toAccountId: string;
    transferSubtype: TransferSubtype;
    categoryId: string;
    dayOfMonth: string;
    isLastDay: boolean;
    dayOfWeek: number;
    startDate: string;
    frequency: "monthly" | "biweekly" | "weekly" | "yearly";
  }>({
    title: "",
    type: "expense",
    amount: "",
    accountId: "",
    toAccountId: "",
    transferSubtype: "standard",
    categoryId: "",
    dayOfMonth: "1",
    isLastDay: false,
    dayOfWeek: 5,
    startDate: new Date().toISOString().split("T")[0],
    frequency: "monthly",
  });
  const [newCategoryType, setNewCategoryType] = useState<"fixed" | "flexible">("flexible");
  const [newCategoryExcludeFromBudget, setNewCategoryExcludeFromBudget] = useState(false);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [showAddTransaction, setShowAddTransaction] = useState(false);
  const [showAccounts, setShowAccounts] = useState(false);
  const [showCategoryGroupSets, setShowCategorySets] = useState(false);
  const [showManageCategories, setShowManageCategories] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<BudgetTransaction | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState(false);
  const [editingAccount, setEditingAccount] = useState<{
    id: string;
    name: string;
    type: Account["type"];
    balanceInput: string;
    creditLimitInput: string;
    statementCloseDayInput: string;
    paymentDueDayInput: string;
    creditUtilizationAlertThreshold?: number;
  } | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [txCategoryFilter, setTxCategoryFilter] = useState<string>("all");
  const [txKindFilter, setTxKindFilter] = useState<"all" | "bills" | "discretionary" | "off_budget" | "income" | "transfers">("all");
  const [postingRecurringKey, setPostingRecurringKey] = useState<string | null>(null);
  const [newTransactionTransferSubtype, setNewTransactionTransferSubtype] = useState<TransferSubtype>("standard");
  const [newTransactionExcludeFromBudget, setNewTransactionExcludeFromBudget] = useState(false);
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  
  const [newGroupSetName, setNewGroupSetName] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState("#6366F1");
  
  const [newTransactionAmount, setNewTransactionAmount] = useState("");
  const [newTransactionDescription, setNewTransactionDescription] = useState("");
  const [newTransactionCategory, setNewTransactionCategory] = useState("");
  const [newTransactionType, setNewTransactionType] = useState<"expense" | "income" | "transfer" | "credit_payment">("expense");
  const [newTransactionDate, setNewTransactionDate] = useState(new Date().toISOString().split("T")[0]);
  const [newTransactionAccount, setNewTransactionAccount] = useState("");
  const [newTransactionFromAccount, setNewTransactionFromAccount] = useState("");
  const [newTransactionToAccount, setNewTransactionToAccount] = useState("");
  const [newTransactionPaymentMethod, setNewTransactionPaymentMethod] = useState<PaymentMethod>("debit");
  const [newTransactionFlowType, setNewTransactionFlowType] = useState<FlowType>("spending");
  
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountType, setNewAccountType] = useState<Account["type"]>("checking");
  const [newAccountBalance, setNewAccountBalance] = useState("");
  const [newAccountCreditLimit, setNewAccountCreditLimit] = useState("");
  const [newAccountStatementCloseDay, setNewAccountStatementCloseDay] = useState("");
  const [newAccountPaymentDueDay, setNewAccountPaymentDueDay] = useState("");

  // Add Transaction Step Navigation
  const [newTransactionStep, setNewTransactionStep] = useState<1 | 2>(1);

  const currentMonthKey = getMonthKey(currentMonth);
  const monthTransactions = getMonthTransactions(transactions, currentMonthKey);
  
  // Get monthly category allocations for current month
  const currentMonthCategories = useMemo(() => {
    return monthlyBudgetCategories
      .filter(mc => mc.monthKey === currentMonthKey)
      .map(mc => {
        const category = categories.find(c => c.id === mc.categoryId);
        if (!category) return null;
        return {
          ...category,
          monthlyId: mc.id,
          monthlyCap: mc.allocatedAmount,
        };
      })
      .filter((cat): cat is Category & { monthlyId: string; monthlyCap: number } => cat !== null);
  }, [monthlyBudgetCategories, currentMonthKey, categories]);

  // ─── 3-Metric Financial Matrix ─────────────────────────────────────────────
  const financialMetrics = useMemo(() => {
    // 1. Income: Total income received for the month
    const income = monthTransactions
      .filter(t => t.type === "income")
      .reduce((sum, t) => sum + t.amount, 0);
    
    // 2. Spending: Total on-budget expenses (excluding off-budget transactions & categories)
    const spending = monthTransactions
      .filter(t => t.type === "expense" && !isTransactionExcludedFromMonthlyBudget(t, categories))
      .reduce((sum, t) => sum + t.amount, 0);
    
    // 3. Invest: Total amount transferred into investment/brokerage accounts
    const invest = monthTransactions
      .filter(t => t.type === "transfer" && t.toAccountId)
      .filter(t => {
        const toAccount = accounts.find(a => a.id === t.toAccountId);
        return toAccount?.type === "investment";
      })
      .reduce((sum, t) => sum + t.amount, 0);

    // 4. Net Savings Transfers: Money moved to/from HYSA or Savings
    const savingsTransfers = monthTransactions
      .filter(t => t.type === "transfer")
      .filter(t => {
        const fromAccount = accounts.find(a => a.id === t.fromAccountId);
        const toAccount = accounts.find(a => a.id === t.toAccountId);
        const isSavingsAccount = (acc: Account | undefined) => 
          acc?.type === "hysa" || acc?.type === "savings";
        return isSavingsAccount(fromAccount) || isSavingsAccount(toAccount);
      })
      .reduce((sum, t) => {
        const fromAccount = accounts.find(a => a.id === t.fromAccountId);
        const toAccount = accounts.find(a => a.id === t.toAccountId);
        const isFromSavings = fromAccount?.type === "hysa" || fromAccount?.type === "savings";
        const isToSavings = toAccount?.type === "hysa" || toAccount?.type === "savings";
        
        // ADD amounts transferred INTO savings, SUBTRACT amounts transferred OUT
        if (isToSavings && !isFromSavings) return sum + t.amount; // Into savings
        if (isFromSavings && !isToSavings) return sum - t.amount; // Out of savings
        return sum; // Between savings accounts, net zero
      }, 0);

    // 5. Saving = (Income - Spending - Invest) + Net Savings Transfers
    const saving = (income - spending - invest) + savingsTransfers;

    // Previous surplus carryover
    const previousSurplus = surplusCarryovers
      .filter(sc => sc.toMonth === currentMonthKey && !sc.applied)
      .reduce((sum, sc) => sum + sc.amount, 0);

    return {
      income,
      spending,
      invest,
      saving,
      previousSurplus
    };
  }, [monthTransactions, accounts, surplusCarryovers, currentMonthKey]);

  const totalExpenses = monthTransactions
    .filter(t => t.type === "expense" && !isTransactionExcludedFromMonthlyBudget(t, categories))
    .reduce((sum, t) => sum + t.amount, 0);
  const offBudgetTotal = monthTransactions
    .filter(t => isTransactionExcludedFromMonthlyBudget(t, categories))
    .reduce((sum, t) => sum + t.amount, 0);
  const totalIncome = monthTransactions
    .filter(t => t.type === "income")
    .reduce((sum, t) => sum + t.amount, 0);
  const netBalance = totalIncome - totalExpenses;

  const sortedTransactions = [...monthTransactions].sort((a, b) => 
    b.date.localeCompare(a.date)
  );

  const filteredTransactions = useMemo(() => {
    const fixedCatIdSet = new Set(
      categories.filter(c => (c.categoryType ?? "flexible") === "fixed").map(c => c.id)
    );
    const recIds = new Set(recurringTransactions.map(r => r.id));

    return sortedTransactions.filter(t => {
      const isOffBudget = isTransactionExcludedFromMonthlyBudget(t, categories);
      if (txKindFilter === "off_budget") {
        if (!isOffBudget) return false;
      } else if (txKindFilter === "bills") {
        const isBill =
          t.type === "expense" &&
          !isOffBudget &&
          ((t.categoryId && fixedCatIdSet.has(t.categoryId)) || Boolean(t.recurringId && recIds.has(t.recurringId)));
        if (!isBill) return false;
      } else if (txKindFilter === "discretionary") {
        const isBill =
          t.type === "expense" &&
          ((t.categoryId && fixedCatIdSet.has(t.categoryId)) || Boolean(t.recurringId && recIds.has(t.recurringId)));
        if (t.type !== "expense" || isOffBudget || isBill) return false;
      } else if (txKindFilter === "income") {
        if (t.type !== "income") return false;
      } else if (txKindFilter === "transfers") {
        if (t.type !== "transfer" && t.type !== "credit_payment") return false;
      }

      if (txCategoryFilter === "all") return true;
      if (txCategoryFilter === "__uncategorized__") return !t.categoryId;
      if (txCategoryFilter === "__tax_withholding__") {
        return t.type === "transfer" && t.transferSubtype === "tax_withholding";
      }
      if (txCategoryFilter === "__investment_tba__") {
        return t.type === "transfer" && t.transferSubtype === "investment_tba";
      }
      return t.categoryId === txCategoryFilter;
    });
  }, [sortedTransactions, txCategoryFilter, txKindFilter, categories, recurringTransactions]);

  const uncategorizedExpenseTotal = useMemo(() => {
    return monthTransactions
      .filter(t => t.type === "expense" && !t.excludeFromBudget && !t.categoryId)
      .reduce((sum, t) => sum + t.amount, 0);
  }, [monthTransactions]);

  // Financial analytics
  const spendingAnalytics = useMemo(() => {
    return calculateDailySpendingRate(transactions, currentMonthKey, monthlyBudgetCategories, categories);
  }, [transactions, currentMonthKey, monthlyBudgetCategories, categories]);

  const accountBalances = useMemo(() => {
    return calculateAccountBalances(accounts, transactions);
  }, [accounts, transactions]);

  const liquidAssetsTotal = accountBalances
    .filter(acc => acc.type !== "credit")
    .reduce((sum, acc) => sum + acc.currentBalance, 0);
  
  const creditUsedTotal = accountBalances
    .filter(acc => acc.type === "credit")
    .reduce((sum, acc) => sum + Math.abs(acc.currentBalance), 0);

  const overspentCategories = useMemo(() => {
    return currentMonthCategories
      .map(cat => ({
        ...cat,
        spent: getCategoryTotal(transactions, cat.id, currentMonthKey),
        over: getCategoryTotal(transactions, cat.id, currentMonthKey) - cat.monthlyCap
      }))
      .filter(cat => cat.over > 0)
      .sort((a, b) => b.over - a.over);
  }, [currentMonthCategories, transactions, currentMonthKey]);

  // paceStatus superseded by overallFlexPace in the Hero Summary Strip

  // Credit card utilization alerts
  const creditCardAlerts = useMemo(() => {
    return accountBalances
      .filter(acc => acc.type === "credit" && acc.creditLimit)
      .map(acc => {
        const utilization = Math.abs(acc.currentBalance) / acc.creditLimit! * 100;
        const threshold = acc.creditUtilizationAlertThreshold || 10;
        return {
          account: acc,
          utilization,
          threshold,
          isOverThreshold: utilization > threshold
        };
      });
  }, [accountBalances]);

  // Negative balance alerts for liquid accounts
  const negativeBalanceAlerts = useMemo(() => {
    return accountBalances.filter(acc => 
      acc.type !== "credit" && acc.currentBalance < 0
    );
  }, [accountBalances]);

  // Get last updated timestamp for current month
  const lastUpdated = budgetMetadata?.lastUpdatedByMonth[currentMonthKey];
  const lastUpdatedFormatted = lastUpdated ? new Date(lastUpdated).toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric', 
    year: 'numeric' 
  }) : null;

  const handlePrevMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleReturnToToday = () => {
    const today = new Date();
    setCurrentMonth(new Date(today.getFullYear(), today.getMonth(), 1));
  };

  const isViewingCurrentMonth = getMonthKey(currentMonth) === getMonthKey(new Date());

  // ── Expected vs Actual Monthly Pillars & Pacing Math ──
  const monthElapsedInfo = useMemo(() => {
    const now = new Date();
    const y = currentMonth.getFullYear();
    const m = currentMonth.getMonth();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const currentMonthKeyNow = getMonthKey(now);
    const isPastMonth = currentMonthKey < currentMonthKeyNow;
    const isFutureMonth = currentMonthKey > currentMonthKeyNow;
    const dayOfMonth = isPastMonth ? daysInMonth : isFutureMonth ? 0 : now.getDate();
    const daysLeft = isPastMonth ? 0 : isFutureMonth ? daysInMonth : Math.max(1, daysInMonth - now.getDate() + 1);
    const elapsedPct = daysInMonth > 0 ? Math.min(100, Math.max(0, (dayOfMonth / daysInMonth) * 100)) : 0;
    return { daysInMonth, dayOfMonth, daysLeft, elapsedPct, isPastMonth, isFutureMonth };
  }, [currentMonth, currentMonthKey]);

  const isTaxTransaction = (t: BudgetTransaction): boolean => {
    const desc = (t.description || "").toLowerCase();
    const catName = t.categoryId ? (categories.find(c => c.id === t.categoryId)?.name || "").toLowerCase() : "";
    return desc.includes("tax") || desc.includes("withhold") || desc.includes("irs") || catName.includes("tax") || catName.includes("withhold");
  };

  const monthPlanTargets = useMemo(() => {
    return {
      expectedIncome: budgetMetadata?.expectedIncomeByMonth?.[currentMonthKey] ?? 0,
      expectedTax: budgetMetadata?.expectedTaxByMonth?.[currentMonthKey] ?? 0,
      expectedInvest: budgetMetadata?.expectedInvestByMonth?.[currentMonthKey] ?? 0,
      includePrevSurplus: Boolean(budgetMetadata?.includePreviousSurplusByMonth?.[currentMonthKey]),
      includePrevDeficit: Boolean(budgetMetadata?.includePreviousDeficitByMonth?.[currentMonthKey]),
    };
  }, [budgetMetadata, currentMonthKey]);

  const updateMonthPlanMeta = (patch: Partial<{
    expectedIncome: number;
    expectedTax: number;
    expectedInvest: number;
    includePrevSurplus: boolean;
    includePrevDeficit: boolean;
  }>) => {
    const base: BudgetMetadata = budgetMetadata ?? {
      lastUpdatedByMonth: {},
      lastBudgetUpdate: new Date().toISOString(),
    };
    const next: BudgetMetadata = {
      ...base,
      lastBudgetUpdate: new Date().toISOString(),
      expectedIncomeByMonth: {
        ...(base.expectedIncomeByMonth ?? {}),
        ...(patch.expectedIncome !== undefined ? { [currentMonthKey]: Math.max(0, patch.expectedIncome) } : {}),
      },
      expectedTaxByMonth: {
        ...(base.expectedTaxByMonth ?? {}),
        ...(patch.expectedTax !== undefined ? { [currentMonthKey]: Math.max(0, patch.expectedTax) } : {}),
      },
      expectedInvestByMonth: {
        ...(base.expectedInvestByMonth ?? {}),
        ...(patch.expectedInvest !== undefined ? { [currentMonthKey]: Math.max(0, patch.expectedInvest) } : {}),
      },
      includePreviousSurplusByMonth: {
        ...(base.includePreviousSurplusByMonth ?? {}),
        ...(patch.includePrevSurplus !== undefined ? { [currentMonthKey]: patch.includePrevSurplus } : {}),
      },
      includePreviousDeficitByMonth: {
        ...(base.includePreviousDeficitByMonth ?? {}),
        ...(patch.includePrevDeficit !== undefined ? { [currentMonthKey]: patch.includePrevDeficit } : {}),
      },
    };
    onUpdateBudgetMetadata(next);
  };

  // Chronological chained monthly net walk (zero recursion)
  const chainedMonthlyNets = useMemo(() => {
    const accountTypeById = new Map(accounts.map(a => [a.id, a.type]));
    const monthKeysSet = new Set<string>();
    monthKeysSet.add(currentMonthKey);

    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) {
        monthKeysSet.add(tx.date.slice(0, 7));
      }
    }
    for (const mk of Object.keys(budgetMetadata?.includePreviousSurplusByMonth ?? {})) {
      if (/^\d{4}-\d{2}$/.test(mk)) monthKeysSet.add(mk);
    }
    for (const mk of Object.keys(budgetMetadata?.includePreviousDeficitByMonth ?? {})) {
      if (/^\d{4}-\d{2}$/.test(mk)) monthKeysSet.add(mk);
    }

    const sortedKeys = [...monthKeysSet].sort();
    const earliestKey = sortedKeys[0] ?? currentMonthKey;
    const latestKey = sortedKeys[sortedKeys.length - 1] ?? currentMonthKey;
    const walkEndKey = latestKey > currentMonthKey ? latestKey : currentMonthKey;

    const toIdx = (mk: string) => {
      const [y, m] = mk.split("-").map(Number);
      return y * 12 + ((m || 1) - 1);
    };
    const fromIdx = (idx: number) => {
      const y = Math.floor(idx / 12);
      const m = (idx % 12) + 1;
      return `${y}-${String(m).padStart(2, "0")}`;
    };

    const txByMonth = new Map<string, BudgetTransaction[]>();
    for (const tx of transactions) {
      if (!tx.date || tx.date.length < 7) continue;
      const mk = tx.date.slice(0, 7);
      const list = txByMonth.get(mk);
      if (list) list.push(tx);
      else txByMonth.set(mk, [tx]);
    }

    const result = new Map<
      string,
      {
        standaloneNet: number;
        prevEffectiveNet: number;
        appliedCarryover: number;
        effectiveNet: number;
      }
    >();

    const startIdx = toIdx(earliestKey);
    const endIdx = toIdx(walkEndKey);
    let prevEffectiveNet = 0;

    for (let idx = startIdx; idx <= endIdx; idx++) {
      const mk = fromIdx(idx);
      const txs = txByMonth.get(mk) ?? [];

      let inc = 0;
      let exp = 0;
      let tax = 0;
      let inv = 0;

      for (const t of txs) {
        const amt = Number(t.amount) || 0;
        if (t.type === "income") {
          inc += amt;
        } else if (t.type === "transfer") {
          if (t.transferSubtype === "tax_withholding") {
            tax += amt;
          } else if (
            t.transferSubtype === "investment_tba" ||
            t.transferSubtype === "investment_other" ||
            (t.toAccountId && accountTypeById.get(t.toAccountId) === "investment")
          ) {
            inv += amt;
          }
        } else if (t.type === "expense") {
          if (isTransactionExcludedFromMonthlyBudget(t, categories)) continue;
          if (isTaxTransaction(t)) {
            tax += amt;
          } else {
            exp += amt;
          }
        }
      }

      const standaloneNet = inc - exp - tax - inv;
      const surplusOn = Boolean(budgetMetadata?.includePreviousSurplusByMonth?.[mk]);
      const deficitOn = Boolean(budgetMetadata?.includePreviousDeficitByMonth?.[mk]);

      let appliedCarryover = 0;
      if (prevEffectiveNet > 0 && surplusOn) {
        appliedCarryover = prevEffectiveNet;
      } else if (prevEffectiveNet < 0 && deficitOn) {
        appliedCarryover = prevEffectiveNet;
      }

      const effectiveNet = standaloneNet + appliedCarryover;
      result.set(mk, { standaloneNet, prevEffectiveNet, appliedCarryover, effectiveNet });
      prevEffectiveNet = effectiveNet;
    }

    return result;
  }, [transactions, accounts, budgetMetadata, currentMonthKey, categories]);

  const currentChainEntry = chainedMonthlyNets.get(currentMonthKey);
  const prevEffectiveNetForMonth = currentChainEntry?.prevEffectiveNet ?? 0;
  const prevMonthActualSurplus = prevEffectiveNetForMonth > 0 ? prevEffectiveNetForMonth : 0;
  const prevMonthActualDeficit = prevEffectiveNetForMonth < 0 ? Math.abs(prevEffectiveNetForMonth) : 0;

  const pillars = useMemo(() => {
    const offBudgetCats = currentMonthCategories.filter(c => Boolean(c.excludeFromBudget));
    const fixedCats = currentMonthCategories.filter(c => !c.excludeFromBudget && (c.categoryType ?? "flexible") === "fixed");
    const flexCats = currentMonthCategories.filter(c => !c.excludeFromBudget && (c.categoryType ?? "flexible") !== "fixed");

    const expectedFixed = fixedCats.reduce((s, c) => s + c.monthlyCap, 0);
    const expectedFlexible = flexCats.reduce((s, c) => s + c.monthlyCap, 0);

    const fixedCatIds = new Set(fixedCats.map(c => c.id));
    const accountTypeById = new Map(accounts.map(a => [a.id, a.type]));

    // Strictly mutually exclusive single-pass classification (zero double-counting)
    let rawIncome = 0;
    let actualFixed = 0;
    let actualFlexible = 0;
    let actualTax = 0;
    let actualInvest = 0;

    for (const t of monthTransactions) {
      const amt = Number(t.amount) || 0;
      if (t.type === "income") {
        rawIncome += amt;
        continue;
      }
      if (t.type === "transfer") {
        if (t.transferSubtype === "tax_withholding") {
          actualTax += amt;
        } else if (
          t.transferSubtype === "investment_tba" ||
          t.transferSubtype === "investment_other"
        ) {
          actualInvest += amt;
        } else if (t.toAccountId && accountTypeById.get(t.toAccountId) === "investment") {
          // Legacy transfer into an investment account without explicit transferSubtype
          actualInvest += amt;
        }
        // Standard transfers excluded from spending/tax/investment totals
        continue;
      }
      if (t.type === "credit_payment") {
        // Excluded from spending/tax/investment totals
        continue;
      }
      if (t.type === "expense") {
        if (isTransactionExcludedFromMonthlyBudget(t, categories)) continue;
        if (isTaxTransaction(t)) {
          actualTax += amt;
        } else if (t.categoryId && fixedCatIds.has(t.categoryId)) {
          actualFixed += amt;
        } else {
          actualFlexible += amt;
        }
      }
    }

    const rollover =
      (monthPlanTargets.includePrevSurplus ? prevMonthActualSurplus : 0) -
      (monthPlanTargets.includePrevDeficit ? prevMonthActualDeficit : 0);

    const baseExpectedIncome =
      monthPlanTargets.expectedIncome > 0 ? monthPlanTargets.expectedIncome : rawIncome;
    const expectedIncome = baseExpectedIncome + rollover;
    const actualIncome = rawIncome + rollover;

    const expectedTax = monthPlanTargets.expectedTax;
    const expectedInvest = monthPlanTargets.expectedInvest;

    const expectedNet = expectedIncome - expectedFixed - expectedFlexible - expectedTax - expectedInvest;
    const actualNet = actualIncome - actualFixed - actualFlexible - actualTax - actualInvest;
    const netDelta = actualNet - expectedNet;

    return {
      offBudgetCats,
      fixedCats,
      flexCats,
      expectedIncome,
      actualIncome,
      rollover,
      expectedFixed,
      actualFixed,
      expectedFlexible,
      actualFlexible,
      expectedTax,
      actualTax,
      expectedInvest,
      actualInvest,
      expectedNet,
      actualNet,
      netDelta,
    };
  }, [currentMonthCategories, monthTransactions, financialMetrics, monthPlanTargets, prevMonthActualSurplus, categories]);

  const getFlexPaceStatus = (spent: number, budget: number) => {
    if (budget <= 0) return { label: "No Cap", color: "#5B6570", status: "on-track" as const };
    const spentPct = (spent / budget) * 100;
    if (spent > budget) return { label: "Over Budget", color: "var(--warning)", status: "over-budget" as const };
    const diff = spentPct - monthElapsedInfo.elapsedPct;
    if (diff <= 5) return { label: "On Track", color: "#76ABAE", status: "on-track" as const };
    if (diff <= 15) return { label: "Watch", color: "#D99B43", status: "watch" as const };
    return { label: "Over Pace", color: "#3B6FD8", status: "over-pace" as const };
  };

  const getFixedBillStatus = (spent: number, budget: number) => {
    if (spent <= 0) return { label: "Pending", color: "#5B6570" };
    if (budget > 0 && spent >= budget * 0.99) return { label: "Paid", color: "#76ABAE" };
    return { label: "Partial", color: "#D99B43" };
  };

  const overallFlexPace = getFlexPaceStatus(pillars.actualFlexible, pillars.expectedFlexible);
  const overallFlexRemaining = pillars.expectedFlexible - pillars.actualFlexible;

  const getRecurringPeriodKey = (rec: RecurringTransaction): string => {
    if (rec.frequency === "weekly" || rec.frequency === "biweekly") {
      return computeRecurringDateForMonth(rec, currentMonthKey);
    }
    return currentMonthKey;
  };

  const isRecurringPostedForMonth = (rec: RecurringTransaction, periodKey = getRecurringPeriodKey(rec)): boolean => {
    if (rec.handledPeriods?.[periodKey] === "confirmed") return true;
    if (rec.postedMonths?.[periodKey]) return true;
    if (rec.frequency === "monthly" && rec.lastConfirmedMonth === currentMonthKey) return true;
    const normTitle = rec.title.trim().toLowerCase();
    return transactions.some(t => {
      const samePeriod =
        rec.frequency === "monthly" ? t.date.startsWith(currentMonthKey) : t.date === periodKey;
      if (!samePeriod) return false;
      if (t.recurringId === rec.id) return true;
      // Cross-check manually logged matching transaction in the same period
      return (
        normTitle.length > 0 &&
        t.type === rec.type &&
        (t.description || "").trim().toLowerCase() === normTitle &&
        Math.abs((Number(t.amount) || 0) - (Number(rec.amount) || 0)) < 0.01
      );
    });
  };

  const isRecurringSkippedForMonth = (rec: RecurringTransaction, periodKey = getRecurringPeriodKey(rec)): boolean => {
    if (rec.handledPeriods?.[periodKey] === "skipped") return true;
    if (rec.skippedMonths?.[currentMonthKey]) return true;
    return skippedRecurringIds.includes(`${rec.id}:${currentMonthKey}`);
  };

  const expectedBillsForMonth = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayDay = today.getDate();
    const maxD = daysInYearMonth(currentMonth.getFullYear(), currentMonth.getMonth() + 1);

    return recurringTransactions
      .filter(r => r.active && r.type === "expense")
      .map(rec => {
        const dueDateStr = computeRecurringDateForMonth(rec, currentMonthKey);
        const dueDayClamped =
          rec.frequency === "monthly"
            ? rec.dayOfMonth === -1
              ? maxD
              : Math.max(1, Math.min(maxD, rec.dayOfMonth || 1))
            : Number(dueDateStr.slice(8, 10)) || 1;
        const periodKey = getRecurringPeriodKey(rec);
        const posted = isRecurringPostedForMonth(rec, periodKey);
        const skipped = !posted && isRecurringSkippedForMonth(rec);
        let status: "posted" | "skipped" | "overdue" | "due_today" | "upcoming" = "upcoming";
        if (posted) status = "posted";
        else if (skipped) status = "skipped";
        else if (isViewingCurrentMonth && dueDayClamped < todayDay) status = "overdue";
        else if (isViewingCurrentMonth && dueDayClamped === todayDay) status = "due_today";
        return { rec, dueDateStr, dueDayClamped, periodKey, posted, skipped, status };
      })
      .sort((a, b) => a.dueDayClamped - b.dueDayClamped || a.rec.title.localeCompare(b.rec.title));
  }, [recurringTransactions, currentMonthKey, currentMonth, isViewingCurrentMonth, transactions, skippedRecurringIds]);

  const expectedBillsSummary = useMemo(() => {
    const total = expectedBillsForMonth.reduce((s, item) => s + item.rec.amount, 0);
    const postedCount = expectedBillsForMonth.filter(item => item.posted).length;
    const remaining = expectedBillsForMonth
      .filter(item => !item.posted && !item.skipped)
      .reduce((s, item) => s + item.rec.amount, 0);
    return { total, postedCount, remaining, count: expectedBillsForMonth.length };
  }, [expectedBillsForMonth]);

  const upcomingUnconfirmedBills = useMemo(() => {
    return expectedBillsForMonth.filter(item => !item.posted && !item.skipped).map(item => item.rec);
  }, [expectedBillsForMonth]);

  const upcomingUnconfirmedBillsTotal = useMemo(
    () => upcomingUnconfirmedBills.reduce((s, r) => s + r.amount, 0),
    [upcomingUnconfirmedBills]
  );

  const dueSoonRecurring = useMemo(() => {
    if (!isViewingCurrentMonth) return [];
    const todayDay = new Date().getDate();
    return recurringTransactions.filter(r => {
      if (!r.active) return false;
      if (isRecurringPostedForMonth(r)) return false;
      if (isRecurringSkippedForMonth(r)) return false;
      return r.dayOfMonth - todayDay <= 3;
    });
  }, [recurringTransactions, currentMonthKey, isViewingCurrentMonth, skippedRecurringIds, transactions]);

  const deficitCarryover = monthPlanTargets.includePrevDeficit ? prevMonthActualDeficit : 0;
  const safeToSpendPerDay =
    monthElapsedInfo.daysLeft > 0
      ? Math.max(0, (overallFlexRemaining - deficitCarryover - upcomingUnconfirmedBillsTotal) / monthElapsedInfo.daysLeft)
      : 0;

  const handleConfirmRecurring = (rec: RecurringTransaction) => {
    const periodKey = getRecurringPeriodKey(rec);
    const lockKey = `${rec.id}:${periodKey}`;
    if (postingRecurringKey === lockKey) return;
    if (isRecurringPostedForMonth(rec, periodKey)) return;

    setPostingRecurringKey(lockKey);
    const txDate = computeRecurringDateForMonth(rec, currentMonthKey);
    const newTxId = `rec-tx-${Date.now()}`;
    const isTransferOrInvest = rec.type === "transfer" || rec.type === "investment";
    const resolvedSubtype: TransferSubtype =
      rec.transferSubtype ??
      (rec.type === "investment" ? "investment_other" : "standard");
    const resolvedFlowType: FlowType =
      isTransferOrInvest
        ? resolvedSubtype === "investment_tba" || resolvedSubtype === "investment_other"
          ? "investing"
          : resolvedSubtype === "tax_withholding"
          ? "spending"
          : "saving"
        : rec.type === "income"
        ? "income"
        : "spending";

    const resolvedTxType: TransactionType = isTransferOrInvest
      ? "transfer"
      : rec.type === "income"
      ? "income"
      : "expense";

    onAddTransaction({
      id: newTxId,
      categoryId: isTransferOrInvest ? null : (rec.categoryId ?? null),
      amount: rec.amount,
      description: rec.title,
      date: txDate,
      type: resolvedTxType,
      accountId: rec.accountId || accounts[0]?.id || "",
      fromAccountId: isTransferOrInvest ? (rec.accountId || accounts[0]?.id || "") : undefined,
      toAccountId: isTransferOrInvest ? (rec.toAccountId || undefined) : undefined,
      transferSubtype: isTransferOrInvest ? resolvedSubtype : undefined,
      paymentMethod: "debit",
      isCreditPaid: true,
      flowType: resolvedFlowType,
      recurringId: rec.id,
    });
    const nextSkipped = { ...(rec.skippedMonths ?? {}) };
    delete nextSkipped[currentMonthKey];
    onSaveRecurring?.({
      ...rec,
      lastConfirmedMonth: rec.frequency === "monthly" ? currentMonthKey : rec.lastConfirmedMonth,
      postedMonths: { ...(rec.postedMonths ?? {}), [periodKey]: newTxId },
      skippedMonths: nextSkipped,
      handledPeriods: { ...(rec.handledPeriods ?? {}), [periodKey]: "confirmed" },
    });
    window.setTimeout(() => {
      setPostingRecurringKey(prev => (prev === lockKey ? null : prev));
    }, 400);
  };

  const handleSkipRecurring = (rec: RecurringTransaction) => {
    const periodKey = getRecurringPeriodKey(rec);
    if (onSaveRecurring) {
      onSaveRecurring({
        ...rec,
        skippedMonths: { ...(rec.skippedMonths ?? {}), [currentMonthKey]: true },
        handledPeriods: { ...(rec.handledPeriods ?? {}), [periodKey]: "skipped" },
      });
    } else {
      setSkippedRecurringIds(prev => [...prev, `${rec.id}:${currentMonthKey}`]);
    }
  };

  const handleUnskipRecurring = (rec: RecurringTransaction) => {
    const periodKey = getRecurringPeriodKey(rec);
    if (onSaveRecurring) {
      const nextSkipped = { ...(rec.skippedMonths ?? {}) };
      delete nextSkipped[currentMonthKey];
      const nextHandled = { ...(rec.handledPeriods ?? {}) };
      if (nextHandled[periodKey] === "skipped") delete nextHandled[periodKey];
      onSaveRecurring({ ...rec, skippedMonths: nextSkipped, handledPeriods: nextHandled });
    }
    setSkippedRecurringIds(prev => prev.filter(id => id !== `${rec.id}:${currentMonthKey}`));
  };

  const resetRecDraft = () => {
    setRecDraft({
      title: "",
      type: "expense",
      amount: "",
      accountId: accounts[0]?.id || "",
      toAccountId: "",
      transferSubtype: "standard",
      categoryId: "",
      dayOfMonth: "1",
      isLastDay: false,
      dayOfWeek: 5,
      startDate: new Date().toISOString().split("T")[0],
      frequency: "monthly",
    });
  };

  const handleSaveRecurringDraft = () => {
    if (!onSaveRecurring || !recDraft.title.trim()) return;
    const amt = Number(recDraft.amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    const isTransferOrInvest = recDraft.type === "transfer" || recDraft.type === "investment";
    const computedDayOfMonth = recDraft.isLastDay
      ? -1
      : Math.max(1, Math.min(31, Number(recDraft.dayOfMonth) || 1));
    const resolvedSubtype: TransferSubtype =
      recDraft.type === "investment"
        ? (recDraft.transferSubtype === "investment_tba" ? "investment_tba" : "investment_other")
        : recDraft.type === "transfer"
        ? recDraft.transferSubtype
        : "standard";
    onSaveRecurring({
      id: recDraft.id || `rec-${Date.now()}`,
      title: recDraft.title.trim(),
      type: recDraft.type,
      amount: amt,
      accountId: recDraft.accountId || accounts[0]?.id || "",
      toAccountId: isTransferOrInvest ? (recDraft.toAccountId || undefined) : undefined,
      transferSubtype: isTransferOrInvest ? resolvedSubtype : undefined,
      categoryId: isTransferOrInvest ? null : (recDraft.categoryId || null),
      dayOfMonth: computedDayOfMonth,
      dayOfWeek: recDraft.dayOfWeek,
      startDate: recDraft.startDate || undefined,
      frequency: recDraft.frequency,
      active: true,
    });
    resetRecDraft();
  };

  // Insights Panel derived data
  const varianceRows: VarianceRow[] = useMemo(() => {
    return currentMonthCategories
      .map(cat => {
        const actual = getCategoryTotal(transactions, cat.id, currentMonthKey);
        return {
          id: cat.monthlyId,
          name: cat.name,
          color: cat.color,
          categoryType: cat.categoryType ?? "flexible",
          expected: cat.monthlyCap,
          actual,
          variance: actual - cat.monthlyCap,
        };
      })
      .sort((a, b) => b.variance - a.variance);
  }, [currentMonthCategories, transactions, currentMonthKey]);

  const watchlist: WatchlistRow[] = useMemo(() => {
    return pillars.flexCats
      .map(cat => {
        const spent = getCategoryTotal(transactions, cat.id, currentMonthKey);
        if (cat.monthlyCap <= 0) return null;
        const st = getFlexPaceStatus(spent, cat.monthlyCap);
        if (st.status === "on-track") return null;
        const remaining = cat.monthlyCap - spent;
        const dailyCap = monthElapsedInfo.daysLeft > 0 ? Math.max(0, remaining / monthElapsedInfo.daysLeft) : 0;
        return {
          id: cat.monthlyId,
          name: cat.name,
          pctSpent: Math.round((spent / cat.monthlyCap) * 100),
          remaining,
          dailyCap,
          daysLeft: monthElapsedInfo.daysLeft,
          status: st.status,
        } as WatchlistRow;
      })
      .filter((x): x is WatchlistRow => x !== null)
      .sort((a, b) => b.pctSpent - a.pctSpent);
  }, [pillars.flexCats, transactions, currentMonthKey, monthElapsedInfo.daysLeft, monthElapsedInfo.elapsedPct]);

  const toAllocationMix = (inc: number, fixed: number, flex: number, tax: number, invest: number, net: number): AllocationMix => {
    if (inc <= 0) return { fixedPct: 0, flexiblePct: 0, taxPct: 0, investPct: 0, netPct: 0 };
    return {
      fixedPct: Math.max(0, Math.round((fixed / inc) * 100)),
      flexiblePct: Math.max(0, Math.round((flex / inc) * 100)),
      taxPct: Math.max(0, Math.round((tax / inc) * 100)),
      investPct: Math.max(0, Math.round((invest / inc) * 100)),
      netPct: Math.max(0, Math.round((net / inc) * 100)),
    };
  };

  const plannedMix = toAllocationMix(
    pillars.expectedIncome,
    pillars.expectedFixed,
    pillars.expectedFlexible,
    pillars.expectedTax,
    pillars.expectedInvest,
    pillars.expectedNet
  );
  const actualMix = toAllocationMix(
    pillars.actualIncome,
    pillars.actualFixed,
    pillars.actualFlexible,
    pillars.actualTax,
    pillars.actualInvest,
    pillars.actualNet
  );

  const creditSnapshot: CreditCardSnapshot = useMemo(() => {
    const creditAccounts = accountBalances.filter(a => a.type === "credit");
    const creditIds = new Set(creditAccounts.map(a => a.id));
    const totalChargesThisMonth = monthTransactions
      .filter(t => t.type === "expense" && (t.paymentMethod === "credit" || creditIds.has(t.accountId)))
      .reduce((s, t) => s + t.amount, 0);
    const totalPaymentsThisMonth = monthTransactions
      .filter(t => t.type === "credit_payment" || (t.type === "transfer" && t.toAccountId && creditIds.has(t.toAccountId)))
      .reduce((s, t) => s + t.amount, 0);
    const totalCurrentBalance = creditAccounts.reduce((s, a) => s + Math.abs(a.currentBalance), 0);
    const totalLimit = creditAccounts.reduce((s, a) => s + (a.creditLimit ?? 0), 0);
    const utilizationPct = totalLimit > 0 ? (totalCurrentBalance / totalLimit) * 100 : 0;
    return {
      totalChargesThisMonth,
      totalPaymentsThisMonth,
      totalCurrentBalance,
      totalLimit,
      utilizationPct,
      cardCount: creditAccounts.length,
    };
  }, [accountBalances, monthTransactions]);

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    onAddCategory({
      id: Date.now().toString(),
      name: newCategoryName.trim(),
      color: newCategoryColor,
      type: "expense",
      categoryType: newCategoryType,
      excludeFromBudget: newCategoryExcludeFromBudget || undefined,
    });
    setNewCategoryName("");
    setNewCategoryType("flexible");
    setNewCategoryExcludeFromBudget(false);
    setShowAddCategory(false);
  };

  const handleAddTransaction = () => {
    if (!newTransactionAmount || newTransactionAmount === "") return;
    
    const amount = Number(newTransactionAmount);
    if (isNaN(amount)) return;
    
    if (newTransactionType === "transfer") {
      const isTaxSingleAccount =
        newTransactionTransferSubtype === "tax_withholding" &&
        Boolean(newTransactionFromAccount) &&
        !newTransactionToAccount;

      if (!isTaxSingleAccount) {
        if (!newTransactionFromAccount || !newTransactionToAccount) return;
        if (newTransactionFromAccount === newTransactionToAccount) return;
      }

      const defaultDesc =
        newTransactionTransferSubtype === "tax_withholding"
          ? "Tax Withholding"
          : newTransactionTransferSubtype === "investment_tba"
          ? "Investment (TBA)"
          : newTransactionTransferSubtype === "investment_other"
          ? "Investment"
          : "";

      onAddTransaction({
        id: Date.now().toString(),
        categoryId: newTransactionCategory ? newTransactionCategory : null,
        amount: Number(newTransactionAmount),
        description: newTransactionDescription || defaultDesc,
        date: newTransactionDate,
        type: "transfer",
        accountId: newTransactionFromAccount,
        fromAccountId: newTransactionFromAccount,
        toAccountId: isTaxSingleAccount ? undefined : newTransactionToAccount,
        paymentMethod: "debit",
        isCreditPaid: true,
        flowType:
          newTransactionTransferSubtype === "investment_tba" ||
          newTransactionTransferSubtype === "investment_other"
            ? "investing"
            : "saving",
        transferSubtype: newTransactionTransferSubtype,
      });
      setNewTransactionTransferSubtype("standard");
    } else if (newTransactionType === "credit_payment") {
      // Credit payment validation: both accounts required and must differ
      if (!newTransactionFromAccount || !newTransactionToAccount) return;
      if (newTransactionFromAccount === newTransactionToAccount) return;
      
      const fromAccount = accounts.find(a => a.id === newTransactionFromAccount);
      const toAccount = accounts.find(a => a.id === newTransactionToAccount);
      
      // Validate that fromAccount is a liquid account and toAccount is a credit account
      if (!fromAccount || !toAccount) return;
      if (fromAccount.type === "credit" || toAccount.type !== "credit") return;
      
      onAddTransaction({
        id: Date.now().toString(),
        categoryId: null,
        amount: Number(newTransactionAmount),
        description: newTransactionDescription || "Credit Card Payment",
        date: newTransactionDate,
        type: "credit_payment",
        accountId: newTransactionFromAccount,
        fromAccountId: newTransactionFromAccount,
        toAccountId: newTransactionToAccount,
        paymentMethod: "debit",
        isCreditPaid: true,
        flowType: "saving",
      });
    } else {
      // For expense/income transactions
      if (!newTransactionAccount) return;
      
      const selectedAccount = accounts.find(a => a.id === newTransactionAccount);
      if (!selectedAccount) return;
      
      // Category is optional for both income and expense (null = Uncategorized)
      const categoryId = newTransactionCategory ? newTransactionCategory : null;
      
      // If credit account is selected for expense, automatically use credit_payment type
      if (newTransactionType === "expense" && selectedAccount.type === "credit") {
        // This is a credit card charge - reduce the credit balance (make it more negative)
        onAddTransaction({
          id: Date.now().toString(),
          categoryId: categoryId,
          amount: Number(newTransactionAmount),
          description: newTransactionDescription,
          date: newTransactionDate,
          type: "expense",
          accountId: newTransactionAccount,
          paymentMethod: "credit",
          isCreditPaid: false,
          flowType: newTransactionFlowType,
          excludeFromBudget: newTransactionExcludeFromBudget || undefined,
        });
      } else {
        // Normal expense/income transaction
        onAddTransaction({
          id: Date.now().toString(),
          categoryId: categoryId,
          amount: Number(newTransactionAmount),
          description: newTransactionDescription,
          date: newTransactionDate,
          type: newTransactionType,
          accountId: newTransactionAccount,
          paymentMethod: newTransactionPaymentMethod,
          isCreditPaid: newTransactionPaymentMethod !== "credit",
          flowType: newTransactionFlowType,
          excludeFromBudget: newTransactionType === "expense" ? (newTransactionExcludeFromBudget || undefined) : undefined,
        });
      }
    }
    
    // Reset all form state
    setNewTransactionAmount("");
    setNewTransactionDescription("");
    setNewTransactionCategory("");
    setNewTransactionType("expense");
    setNewTransactionDate(new Date().toISOString().split("T")[0]);
    setNewTransactionAccount("");
    setNewTransactionFromAccount("");
    setNewTransactionToAccount("");
    setNewTransactionPaymentMethod("debit");
    setNewTransactionFlowType("spending");
    setNewTransactionExcludeFromBudget(false);
    setNewTransactionStep(1); // Reset to step 1
    setShowAddTransaction(false);
  };

  const handleAddAccount = () => {
    if (!newAccountName.trim() || !newAccountBalance) return;
    onAddAccount({
      id: Date.now().toString(),
      name: newAccountName.trim(),
      type: newAccountType,
      currentBalance: Number(newAccountBalance),
      creditLimit: newAccountType === "credit" ? Number(newAccountCreditLimit) || undefined : undefined,
      statementCloseDay:
        newAccountType === "credit" && newAccountStatementCloseDay
          ? Math.max(1, Math.min(31, Number(newAccountStatementCloseDay)))
          : undefined,
      paymentDueDay:
        newAccountType === "credit" && newAccountPaymentDueDay
          ? Math.max(1, Math.min(31, Number(newAccountPaymentDueDay)))
          : undefined,
    });
    setNewAccountName("");
    setNewAccountBalance("");
    setNewAccountCreditLimit("");
    setNewAccountStatementCloseDay("");
    setNewAccountPaymentDueDay("");
    setShowAccounts(false);
  };

  const handleSaveCategoryGroupSet = () => {
    if (!newGroupSetName.trim() || currentMonthCategories.length === 0) return;
    onSaveCategoryGroupSet({
      id: Date.now().toString(),
      name: newGroupSetName.trim(),
      categories: currentMonthCategories.map(cat => ({
        name: cat.name,
        color: cat.color,
        monthlyCap: cat.monthlyCap,
        categoryType: cat.categoryType ?? "flexible",
        excludeFromBudget: cat.excludeFromBudget || undefined,
      })),
    });
    setNewGroupSetName("");
    setShowCategorySets(false);
  };

  const handleApplyCategoryGroupSet = (setId: string) => {
    onApplyCategoryGroupSet(setId);
    setShowCategorySets(false);
  };

  const handleAddCategoryToMonth = (categoryId: string, allocatedAmount: number) => {
    onAddMonthlyCategory({
      id: Date.now().toString(),
      categoryId,
      monthKey: currentMonthKey,
      allocatedAmount,
    });
  };

  const handleUpdateMonthlyCategory = (monthlyCatId: string, allocatedAmount: number) => {
    const monthlyCat = monthlyBudgetCategories.find(mc => mc.id === monthlyCatId);
    if (monthlyCat) {
      onUpdateMonthlyCategory({
        ...monthlyCat,
        allocatedAmount,
      });
    }
  };

  const handleRemoveFromMonth = (monthlyCatId: string) => {
    onRemoveMonthlyCategory(monthlyCatId);
  };

  const openEditTransaction = (tx: BudgetTransaction) => {
    setConfirmDeleteTx(false);
    setEditingTransaction({ ...tx });
  };

  const openEditAccount = (accountId: string) => {
    const liveAcc = accountBalances.find(a => a.id === accountId) ?? accounts.find(a => a.id === accountId);
    if (!liveAcc) return;
    setConfirmDeleteAccount(false);
    setEditingAccount({
      id: liveAcc.id,
      name: liveAcc.name,
      type: liveAcc.type,
      balanceInput: String(Number(liveAcc.currentBalance.toFixed(2))),
      creditLimitInput: liveAcc.creditLimit !== undefined ? String(liveAcc.creditLimit) : "",
      statementCloseDayInput: liveAcc.statementCloseDay !== undefined ? String(liveAcc.statementCloseDay) : "",
      paymentDueDayInput: liveAcc.paymentDueDay !== undefined ? String(liveAcc.paymentDueDay) : "",
      creditUtilizationAlertThreshold: liveAcc.creditUtilizationAlertThreshold,
    });
  };

  const handleSaveEditedAccount = () => {
    if (!editingAccount || !editingAccount.name.trim()) return;
    const rawAcc = accounts.find(a => a.id === editingAccount.id);
    if (!rawAcc) return;
    const desiredDisplayedBalance = Number(editingAccount.balanceInput);
    const safeDisplayedBalance = Number.isFinite(desiredDisplayedBalance) ? desiredDisplayedBalance : 0;

    // Recompute transaction net delta under the target account type so displayed balance matches user input cleanly
    const txDelta = calculateAccountBalances(
      [{ ...rawAcc, type: editingAccount.type, currentBalance: 0 }],
      transactions
    )[0].currentBalance;

    const nextBaseBalance = Number((safeDisplayedBalance - txDelta).toFixed(2));
    const parsedLimit = Number(editingAccount.creditLimitInput);

    onUpdateAccount({
      ...rawAcc,
      name: editingAccount.name.trim(),
      type: editingAccount.type,
      currentBalance: nextBaseBalance,
      creditLimit:
        editingAccount.type === "credit" && editingAccount.creditLimitInput.trim() !== "" && Number.isFinite(parsedLimit)
          ? parsedLimit
          : undefined,
      statementCloseDay:
        editingAccount.type === "credit" && editingAccount.statementCloseDayInput.trim() !== ""
          ? Math.max(1, Math.min(31, Number(editingAccount.statementCloseDayInput) || 1))
          : undefined,
      paymentDueDay:
        editingAccount.type === "credit" && editingAccount.paymentDueDayInput.trim() !== ""
          ? Math.max(1, Math.min(31, Number(editingAccount.paymentDueDayInput) || 1))
          : undefined,
      creditUtilizationAlertThreshold: editingAccount.creditUtilizationAlertThreshold,
    });
    setConfirmDeleteAccount(false);
    setEditingAccount(null);
  };

  const handleConfirmDeleteAccount = () => {
    if (!editingAccount) return;
    const targetId = editingAccount.id;
    onDeleteAccount(targetId);
    if (selectedAccountId === targetId) setSelectedAccountId(null);
    setConfirmDeleteAccount(false);
    setEditingAccount(null);
  };

  const handleUpdateTransaction = (updatedTransaction: BudgetTransaction) => {
    if (!updatedTransaction) return;
    // Account balances are derived dynamically via calculateAccountBalances(accounts, transactions),
    // so updating transactions once automatically removes old impact and applies new impact (no double-reversal).
    const cleanAmount = Math.max(0, Number(updatedTransaction.amount) || 0);
    let normalized: BudgetTransaction = { ...updatedTransaction, amount: cleanAmount };

    if (normalized.type === "transfer") {
      if (!normalized.fromAccountId || !normalized.toAccountId || normalized.fromAccountId === normalized.toAccountId) {
        return;
      }
      const toAcc = accounts.find(a => a.id === normalized.toAccountId);
      normalized = {
        ...normalized,
        categoryId: normalized.categoryId ? normalized.categoryId : null,
        accountId: normalized.fromAccountId,
        paymentMethod: "debit",
        isCreditPaid: true,
        flowType: toAcc?.type === "investment" ? "investing" : "saving",
      };
    } else if (normalized.type === "credit_payment") {
      if (!normalized.fromAccountId || !normalized.toAccountId || normalized.fromAccountId === normalized.toAccountId) {
        return;
      }
      normalized = {
        ...normalized,
        categoryId: null,
        accountId: normalized.fromAccountId,
        paymentMethod: "debit",
        isCreditPaid: true,
        flowType: "saving",
      };
    } else {
      if (!normalized.accountId) return;
      const acc = accounts.find(a => a.id === normalized.accountId);
      const isCreditExpense = normalized.type === "expense" && acc?.type === "credit";
      normalized = {
        ...normalized,
        categoryId: normalized.categoryId ? normalized.categoryId : null,
        fromAccountId: undefined,
        toAccountId: undefined,
        paymentMethod: isCreditExpense ? "credit" : acc?.type === "cash" ? "cash" : "debit",
        isCreditPaid: !isCreditExpense,
        flowType: normalized.type === "income" ? "income" : "spending",
        excludeFromBudget: normalized.type === "expense" ? Boolean(normalized.excludeFromBudget) : false,
      };
    }

    onUpdateTransaction(normalized);
    setConfirmDeleteTx(false);
    setEditingTransaction(null);
  };

  const handleDeleteTransactionWithReversal = (transactionId: string) => {
    const deletedTx = transactions.find(t => t.id === transactionId);
    if (deletedTx?.recurringId && onSaveRecurring) {
      const rec = recurringTransactions.find(r => r.id === deletedTx.recurringId);
      if (rec) {
        const nextPosted = { ...(rec.postedMonths ?? {}) };
        for (const [k, v] of Object.entries(nextPosted)) {
          if (v === transactionId) delete nextPosted[k];
        }
        const txMonth = deletedTx.date.slice(0, 7);
        onSaveRecurring({
          ...rec,
          postedMonths: nextPosted,
          lastConfirmedMonth: rec.lastConfirmedMonth === txMonth ? undefined : rec.lastConfirmedMonth,
        });
      }
    }
    // Deleting from transactions reverses its balance impact exactly once in calculateAccountBalances
    onDeleteTransaction(transactionId);
    setConfirmDeleteTx(false);
    setEditingTransaction(null);
  };

  const flowTypeColors: Record<FlowType, { bg: string; text: string; label: string }> = {
    spending: { bg: "rgba(59, 111, 216,.14)", text: "#3B6FD8", label: "Spending" },
    saving: { bg: "rgba(77,109,130,.16)", text: "#4D6D82", label: "Saving" },
    investing: { bg: "rgba(123,109,141,.16)", text: "#7B6D8D", label: "Investing" },
    income: { bg: "rgba(118,171,174,.18)", text: "#76ABAE", label: "Income" },
  };

  const paymentMethodIcons: Record<PaymentMethod, string> = {
    debit: "💳",
    credit: "🏦",
    cash: "💵"
  };

  // Get categories not yet added to current month
  const availableCategories = categories.filter(
    cat => !monthlyBudgetCategories.some(mc => mc.monthKey === currentMonthKey && mc.categoryId === cat.id)
  );

  const modalInputCls = "w-full rounded-xl px-4 py-3 text-[#303841] dark:text-[#EFE8DD] placeholder:text-[#5B6570]/65 dark:placeholder:text-[#9AA5B1]/65 text-sm outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C] focus:border-[#76ABAE]";

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header with Month Navigation */}
      <div className="px-4 md:px-2 pt-6 md:pt-2 pb-4 flex-shrink-0 border-b border-[var(--divider)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button onClick={handlePrevMonth} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.98] transition-all">
                <ChevronLeft size={15} />
              </button>
              <button onClick={handleNextMonth} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD] active:scale-[0.98] transition-all">
                <ChevronRight size={15} />
              </button>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Finance</p>
              <h1 className="text-[#303841] dark:text-[#EFE8DD] font-bold tracking-tight text-2xl md:text-3xl">
                {MONTH_NAMES[currentMonth.getMonth()]} {currentMonth.getFullYear()}
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* Direct main Budget workspace (Insights lives solely in the Insights tab) */}
            <button
              type="button"
              onClick={() => setShowRecurringModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
            >
              <Repeat size={12} className="text-[#7B6D8D]" /> Recurring
            </button>
            <button
              type="button"
              onClick={() => setShowPlanTargets(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]"
            >
              <Sliders size={12} className="text-[#76ABAE]" /> Targets
            </button>
            {!isViewingCurrentMonth && (
              <button
                onClick={handleReturnToToday}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE] active:scale-[0.98] transition-transform"
              >
                Today
              </button>
            )}
            {lastUpdatedFormatted && (
              <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)]">
                <Clock size={12} className="text-[#76ABAE]" />
                <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">{lastUpdatedFormatted}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Content Area */}
      <div className="flex-1 overflow-y-auto px-4 md:px-2 pb-4 md:pb-6" style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}>

        {false ? (
          <BudgetInsightsPanel
            monthLabel={`${MONTH_NAMES[currentMonth.getMonth()]} ${currentMonth.getFullYear()}`}
            varianceRows={varianceRows}
            watchlist={watchlist}
            plannedMix={plannedMix}
            actualMix={actualMix}
            plannedIncome={pillars.expectedIncome}
            actualIncome={pillars.actualIncome}
            creditSnapshot={creditSnapshot}
          />
        ) : (
        <>
        {/* 1-Tap Confirm Banner for Due/Upcoming Recurring Transactions */}
        {dueSoonRecurring.length > 0 && (
          <div className="pt-4 space-y-2">
            {dueSoonRecurring.map(rec => (
              <div
                key={rec.id}
                className="px-4 py-2.5 rounded-2xl border border-[#76ABAE]/40 bg-[#76ABAE]/12 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="font-semibold text-[#303841] dark:text-[#EFE8DD] tabular-nums">
                  {rec.dayOfMonth === new Date().getDate() ? "Due today:" : `Due day ${rec.dayOfMonth}:`}{" "}
                  <strong>{rec.title}</strong> ({formatUsdExact(rec.amount)}{" "}
                  {rec.type === "income"
                    ? "income"
                    : rec.type === "transfer"
                    ? "transfer"
                    : rec.type === "investment"
                    ? "investment"
                    : "bill"})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleConfirmRecurring(rec)}
                    className="px-3 py-1 rounded-full font-bold bg-[#76ABAE] text-white active:scale-[0.96]"
                  >
                    Confirm & Log
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSkipRecurring(rec)}
                    className="px-2.5 py-1 rounded-full font-semibold border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  >
                    Skip
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── CALM HERO SUMMARY STRIP ───────────────────────────────────────── */}
        <div className="py-6 border-b border-[var(--divider)] space-y-6">
          {/* Top Row: 2-part editorial split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            {/* Left: Hero Monthly Net */}
            <div className="lg:col-span-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  Monthly Net
                </p>
                <span
                  className="text-[11px] font-bold px-2.5 py-0.5 rounded-full tabular-nums privacy-blur"
                  style={{
                    backgroundColor: pillars.netDelta >= 0 ? "rgba(118,171,174,0.18)" : "rgba(91, 141, 239,0.20)",
                    color: pillars.netDelta >= 0 ? "#76ABAE" : "#5B8DEF",
                  }}
                >
                  {pillars.netDelta >= 0 ? `+${formatUsdExact(pillars.netDelta)} ahead` : `${formatUsdExact(pillars.netDelta)} behind`}
                </span>
                {prevMonthActualSurplus > 0 && (
                  <button
                    type="button"
                    onClick={() => updateMonthPlanMeta({ includePrevSurplus: !monthPlanTargets.includePrevSurplus })}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                      monthPlanTargets.includePrevSurplus
                        ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                        : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    <ArrowRight size={10} />
                    + Prev. surplus ({formatUsdExact(prevMonthActualSurplus)})
                  </button>
                )}
                {prevMonthActualDeficit > 0 && (
                  <button
                    type="button"
                    onClick={() => updateMonthPlanMeta({ includePrevDeficit: !monthPlanTargets.includePrevDeficit })}
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors ${
                      monthPlanTargets.includePrevDeficit
                        ? "bg-[#5B8DEF]/20 border-[#5B8DEF] text-[#5B8DEF]"
                        : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    <AlertTriangle size={10} />
                    Apply prev. deficit ({formatUsdExact(-prevMonthActualDeficit)})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-baseline gap-3">
                <p
                  className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums privacy-blur"
                  style={{ color: pillars.actualNet >= 0 ? "#76ABAE" : "var(--warning)" }}
                >
                  {formatUsdExact(pillars.actualNet)}
                </p>
                <span className="text-xs tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                  Expected {formatUsdExact(pillars.expectedNet)}
                </span>
              </div>
            </div>

            {/* Right: Safe to Spend + Integrated Discretionary Pace Bar */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      Safe to Spend
                    </p>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{ backgroundColor: `${overallFlexPace.color}1E`, color: overallFlexPace.color }}
                    >
                      {overallFlexPace.label}
                    </span>
                  </div>
                  <p className="text-2xl font-bold tracking-tight tabular-nums text-[#303841] dark:text-[#EFE8DD] privacy-blur">
                    {formatUsdExact(safeToSpendPerDay)}
                    <span className="text-xs font-medium text-[#5B6570] dark:text-[#9AA5B1] ml-1">/day</span>
                  </p>
                </div>
                <div className="text-right text-xs tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                  <span>Remaining </span>
                  <strong style={{ color: overallFlexRemaining >= 0 ? "#76ABAE" : "var(--warning)" }}>
                    {formatUsdExact(overallFlexRemaining)}
                  </strong>
                </div>
              </div>

              <div className="relative h-2.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-visible">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pillars.expectedFlexible > 0 ? Math.min(100, (pillars.actualFlexible / pillars.expectedFlexible) * 100) : 0}%`,
                    backgroundColor: overallFlexPace.color,
                  }}
                />
                {monthElapsedInfo.elapsedPct > 0 && monthElapsedInfo.elapsedPct < 100 && (
                  <div
                    className="absolute -top-1 -bottom-1 w-0.5 bg-[#303841] dark:bg-[#EFE8DD] rounded-full"
                    style={{ left: `${monthElapsedInfo.elapsedPct}%` }}
                    title={`Day ${monthElapsedInfo.dayOfMonth} of ${monthElapsedInfo.daysInMonth} — ${Math.round(monthElapsedInfo.elapsedPct)}% through month`}
                  />
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                <span className="privacy-blur">
                  {formatUsdExact(pillars.actualFlexible)} spent / {formatUsdExact(pillars.expectedFlexible)} budgeted
                </span>
                <span>
                  Day {monthElapsedInfo.dayOfMonth} of {monthElapsedInfo.daysInMonth} ({Math.round(monthElapsedInfo.elapsedPct)}%)
                </span>
              </div>
            </div>
          </div>

          {/* Bottom Row: 5-Column Hairline-Divided Metric Strip */}
          <div className="pt-5 border-t border-[var(--divider)] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-y-4 gap-x-5 lg:divide-x divide-[var(--divider)]">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                <TrendingUp size={13} className="text-[#76ABAE]" /> Income
              </div>
              <p className="text-lg font-bold tabular-nums text-[#76ABAE] privacy-blur">{formatUsdExact(pillars.actualIncome)}</p>
              <p className="text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                Exp. {formatUsdExact(pillars.expectedIncome)}
                {pillars.rollover > 0 ? ` (+${formatUsdExact(pillars.rollover)} roll)` : ""}
              </p>
            </div>

            <div className="space-y-1 lg:pl-5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                <Shield size={13} className="text-[#4D6D82]" /> Fixed Bills
              </div>
              <p className="text-lg font-bold tabular-nums text-[#4D6D82] dark:text-[#EFE8DD] privacy-blur">{formatUsdExact(pillars.actualFixed)}</p>
              <p className="text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                Exp. {formatUsdExact(pillars.expectedFixed)}
              </p>
            </div>

            <div className="space-y-1 lg:pl-5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                <TrendingDown size={13} className="text-[var(--accent-tint-fg)]" /> Discretionary
              </div>
              <p className="text-lg font-bold tabular-nums text-[var(--accent-tint-fg)] privacy-blur">{formatUsdExact(pillars.actualFlexible)}</p>
              <p className="text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                Exp. {formatUsdExact(pillars.expectedFlexible)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowPlanTargets(true)}
              className="space-y-1 lg:pl-5 text-left group"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  <Shield size={13} className="text-[#D99B43]" /> Tax Withhold
                </span>
                <span className="text-[10px] font-semibold text-[#D99B43] opacity-0 group-hover:opacity-100 transition-opacity">Edit</span>
              </div>
              <p className="text-lg font-bold tabular-nums text-[#D99B43] privacy-blur">
                {formatUsdExact(pillars.actualTax)}
              </p>
              <p className="text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                Target {formatUsdExact(pillars.expectedTax)}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setShowPlanTargets(true)}
              className="space-y-1 lg:pl-5 text-left group"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  <Target size={13} className="text-[#7B6D8D]" /> Investments
                </span>
                <span className="text-[10px] font-semibold text-[#7B6D8D] opacity-0 group-hover:opacity-100 transition-opacity">Edit</span>
              </div>
              <p className="text-lg font-bold tabular-nums text-[#7B6D8D] privacy-blur">
                {formatUsdExact(pillars.actualInvest)}
              </p>
              <p className="text-[11px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1] privacy-blur">
                Target {formatUsdExact(pillars.expectedInvest)}
              </p>
            </button>
          </div>
        </div>

        {/* Alerts Strip (Credit Utilization / Negative Balance / Over Budget) */}
        {(creditCardAlerts.some(a => a.isOverThreshold) || negativeBalanceAlerts.length > 0 || overspentCategories.length > 0) && (
          <div className="py-4 border-b border-[var(--divider)] space-y-2">
            {creditCardAlerts.filter(alert => alert.isOverThreshold).map(alert => (
              <div key={alert.account.id} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-[#D99B43] font-semibold">
                  <CreditCard size={13} /> Credit Utilization: {alert.account.name}
                </span>
                <span className="font-bold tabular-nums text-[#D99B43]">
                  {alert.utilization.toFixed(1)}% used (target: {alert.threshold}%)
                </span>
              </div>
            ))}
            {negativeBalanceAlerts.map(acc => (
              <div key={acc.id} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-[var(--accent-tint-fg)] font-semibold">
                  <AlertTriangle size={13} /> Negative Balance: {acc.name}
                </span>
                <span className="font-bold tabular-nums text-[var(--accent-tint-fg)]">${acc.currentBalance.toFixed(2)}</span>
              </div>
            ))}
            {overspentCategories.slice(0, 3).map(cat => (
              <div key={cat.monthlyId} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-[var(--accent-tint-fg)] font-semibold">
                  <AlertTriangle size={13} /> Over Budget: {cat.name}
                </span>
                <span className="font-bold tabular-nums text-[var(--accent-tint-fg)]">${cat.over.toFixed(2)} over</span>
              </div>
            ))}
          </div>
        )}

        {/* ─── FLUID 2-COLUMN WORKSPACE (CATEGORY BUDGETS + LEDGER | ACCOUNTS) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          {/* ── Right Sticky Side Rail: Accounts + Cash Flow Pace (order-2 on desktop) ── */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:order-2 lg:sticky lg:top-6 self-start lg:border-l lg:border-[var(--divider)] lg:pl-8 py-6 space-y-6">
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <Wallet size={16} className="text-[#76ABAE]" />
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Accounts</p>
                </div>
                <button onClick={() => setShowAccounts(true)} className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all">
                  <Plus size={12} className="text-[#76ABAE]" /> Manage
                </button>
              </div>

              {/* Liquid Assets & Credit Used */}
              <div className="grid grid-cols-2 gap-4 pb-4 border-b border-[var(--divider)]">
                <div>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">Liquid Assets</p>
                  <p className="font-bold tabular-nums text-base text-[#76ABAE] mt-0.5 privacy-blur">${liquidAssetsTotal.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">Credit Used</p>
                  <p className="font-bold tabular-nums text-base text-[var(--accent-tint-fg)] mt-0.5 privacy-blur">${creditUsedTotal.toFixed(2)}</p>
                </div>
              </div>

              {accounts.length === 0 ? (
                <div className="py-6 flex flex-col items-start gap-2.5">
                  <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No accounts added yet.</p>
                  <button onClick={() => setShowAccounts(true)} className="px-4 py-1.5 rounded-full font-semibold text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all">
                    + Add Account
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[var(--divider)]">
                  {accountBalances.slice(0, 6).map(account => {
                    const isNegative = account.type !== "credit" && account.currentBalance < 0;
                    const rawAcc = accounts.find(a => a.id === account.id);
                    const stmt =
                      account.type === "credit"
                        ? getActiveCreditStatement(rawAcc ?? account, account.currentBalance, transactions)
                        : null;
                    const stmtStatusColor =
                      stmt?.status === "paid"
                        ? "#76ABAE"
                        : stmt?.status === "overdue"
                        ? "#5B8DEF"
                        : "#D99B43";
                    const stmtDueLabel = stmt ? formatMonthDay(stmt.dueDate) : "";

                    const handlePayStatement = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      if (!stmt) return;
                      const defaultLiquid = accounts.find(a => a.type === "checking") ?? accounts.find(a => a.type !== "credit");
                      setNewTransactionType("credit_payment");
                      setNewTransactionStep(2);
                      setNewTransactionToAccount(account.id);
                      if (defaultLiquid) setNewTransactionFromAccount(defaultLiquid.id);
                      setNewTransactionAmount(stmt.remainingStatementDue.toFixed(2));
                      setNewTransactionDescription(`${account.name} Statement Payment`);
                      setNewTransactionDate(toLocalDateKey(new Date()));
                      setShowAddTransaction(true);
                    };

                    const handleToggleManualPaid = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      if (!stmt || !rawAcc) return;
                      const prevMap = rawAcc.paidBillMonths ?? {};
                      const nextPaid = !Boolean(prevMap[stmt.dueMonthKey]);
                      const nextMap = { ...prevMap };
                      if (nextPaid) nextMap[stmt.dueMonthKey] = true;
                      else delete nextMap[stmt.dueMonthKey];
                      onUpdateAccount({ ...rawAcc, paidBillMonths: nextMap });
                    };

                    return (
                      <div
                        key={account.id}
                        onClick={() => setSelectedAccountId(account.id)}
                        className="py-3 cursor-pointer group space-y-2"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{
                              backgroundColor: account.type === "credit" ? "#3B6FD8" :
                                             account.type === "investment" ? "#7B6D8D" :
                                             account.type === "hysa" ? "#76ABAE" :
                                             account.type === "savings" ? "#4D6D82" : "#76ABAE"
                            }} />
                            <span className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium group-hover:text-[#76ABAE] transition-colors truncate">{account.name}</span>
                            <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] capitalize">{account.type}</span>
                            {isNegative && <AlertTriangle size={12} className="text-[var(--accent-tint-fg)]" />}
                          </div>
                          <div className="flex items-center gap-2.5 flex-shrink-0">
                            <span className="text-sm font-bold tabular-nums privacy-blur" style={{ color: account.currentBalance >= 0 ? "#76ABAE" : "#3B6FD8" }}>
                              {account.currentBalance < 0 ? "-" : ""}${Math.abs(account.currentBalance).toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditAccount(account.id);
                              }}
                              aria-label={`Edit ${account.name}`}
                              className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
                            >
                              <MoreHorizontal size={12} />
                            </button>
                          </div>
                        </div>

                        {/* Hairline-Separated Statement Cycle Summary (Credit Cards) */}
                        {stmt && (
                          <div className="ml-4.5 pt-2 border-t border-[var(--divider)] space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums privacy-blur"
                                style={{ backgroundColor: `${stmtStatusColor}1F`, color: stmtStatusColor }}
                              >
                                {stmt.status === "paid"
                                  ? `✓ Due ${stmtDueLabel} · Paid`
                                  : stmt.status === "overdue"
                                  ? `Overdue · ${formatUsdExact(stmt.remainingStatementDue)} left (Due ${stmtDueLabel})`
                                  : stmt.status === "due_today"
                                  ? `Due today · ${formatUsdExact(stmt.remainingStatementDue)} left`
                                  : `Due ${stmtDueLabel} · ${formatUsdExact(stmt.remainingStatementDue)} left`}
                              </span>

                              <div className="flex items-center gap-1.5">
                                {stmt.remainingStatementDue > 0 && (
                                  <button
                                    type="button"
                                    onClick={handlePayStatement}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent-tint)] text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] transition-colors"
                                  >
                                    Pay Statement
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={handleToggleManualPaid}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] hover:border-[#76ABAE] transition-colors"
                                >
                                  {stmt.manuallyPaid ? "Undo" : "Mark Paid"}
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums privacy-blur">
                              <span>
                                Next statement (closes {formatMonthDay(stmt.nextCloseDate)}): {formatUsdExact(stmt.nextStatementBalance)}
                              </span>
                              {stmt.postClosePayments > 0 && stmt.status !== "paid" && (
                                <span>of {formatUsdExact(stmt.statementBalanceAtClose)} stmt</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {accounts.length > 6 && (
                    <button onClick={() => setShowAccounts(true)} className="w-full py-2.5 text-xs font-semibold text-[#76ABAE] text-left hover:underline">
                      +{accounts.length - 6} more accounts
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Compact Cash Flow Pace Readout */}
            <div className="pt-5 border-t border-[var(--divider)] space-y-2.5 text-xs tabular-nums">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Cash Flow Pace
              </p>
              <div className="flex items-center justify-between">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">Cash Net</span>
                <span className={`font-bold privacy-blur ${netBalance >= 0 ? "text-[#76ABAE]" : "text-[var(--accent-tint-fg)]"}`}>
                  ${netBalance.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">Daily Rate</span>
                <span className="font-bold text-[#303841] dark:text-[#EFE8DD] privacy-blur">
                  ${spendingAnalytics.current.toFixed(2)}/day
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5B6570] dark:text-[#9AA5B1]">Projected Spend</span>
                <span className={`font-bold privacy-blur ${spendingAnalytics.projected > spendingAnalytics.totalBudget && spendingAnalytics.totalBudget > 0 ? "text-[var(--accent-tint-fg)]" : "text-[#76ABAE]"}`}>
                  ${spendingAnalytics.projected.toFixed(2)}
                </span>
              </div>
            </div>
          </aside>

          {/* ── Left Primary Pane: Category Budgets + Transactions Ledger ── */}
          <div className="lg:col-span-7 xl:col-span-8 lg:order-1 divide-y divide-[var(--divider)]">
          {/* Category Budgets */}
          <div className="py-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Target size={16} className="text-[#7B6D8D]" />
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Category Budgets</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button onClick={() => setShowCategorySets(true)} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#303841] dark:hover:text-[#EFE8DD]" title="Category templates">
                  Templates
                </button>
                <button onClick={() => setShowManageCategories(true)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE]">
                  <Settings size={12} className="text-[#76ABAE]" /> Edit
                </button>
              </div>
            </div>

            {currentMonthCategories.length === 0 ? (
              <div className="py-6 flex flex-col items-start gap-2.5">
                <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1]">No categories assigned to this month.</p>
                <button onClick={() => setShowManageCategories(true)} className="px-4 py-1.5 rounded-full font-semibold text-xs bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all">
                  + Add Categories to Month
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Flexible Spending Group */}
                {pillars.flexCats.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] pb-1">
                      Flexible Spending
                    </p>
                    <div className="divide-y divide-[var(--divider)]">
                      {pillars.flexCats.map(cat => {
                        const spent = getCategoryTotal(transactions, cat.id, currentMonthKey);
                        const percent = cat.monthlyCap > 0 ? Math.min((spent / cat.monthlyCap) * 100, 100) : 0;
                        const remaining = cat.monthlyCap - spent;
                        const st = getFlexPaceStatus(spent, cat.monthlyCap);
                        const isExpanded = expandedCatId === cat.id;
                        const catTxs = sortedTransactions.filter(t => t.categoryId === cat.id && t.type === "expense");

                        return (
                          <div key={cat.monthlyId} className="py-3">
                            <button
                              type="button"
                              onClick={() => setExpandedCatId(isExpanded ? null : cat.id)}
                              className="w-full text-left space-y-1.5 group"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium truncate group-hover:text-[#76ABAE] transition-colors">
                                    {cat.name}
                                  </span>
                                  <span
                                    className="px-2 py-0.5 rounded-full text-[9px] font-bold flex-shrink-0"
                                    style={{ backgroundColor: `${st.color}1E`, color: st.color }}
                                  >
                                    {st.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-xs font-semibold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                                    {formatUsdExact(spent)} / {formatUsdExact(cat.monthlyCap)}
                                  </span>
                                  {isExpanded ? <ChevronUp size={13} className="text-[#5B6570]" /> : <ChevronDown size={13} className="text-[#5B6570]" />}
                                </div>
                              </div>
                              <div className="relative w-full h-2 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-visible">
                                <div
                                  className="h-2 rounded-full transition-all duration-500"
                                  style={{ width: `${percent}%`, backgroundColor: st.status === "over-budget" ? "var(--warning)" : cat.color }}
                                />
                                {monthElapsedInfo.elapsedPct > 0 && monthElapsedInfo.elapsedPct < 100 && (
                                  <div
                                    className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-[#303841]/75 dark:bg-[#EFE8DD]/75 rounded-full"
                                    style={{ left: `${monthElapsedInfo.elapsedPct}%` }}
                                  />
                                )}
                              </div>
                              <div className="flex items-center justify-between text-[10px] tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                                <span>{catTxs.length} transaction{catTxs.length === 1 ? "" : "s"}</span>
                                <span style={{ color: remaining >= 0 ? "#76ABAE" : "var(--warning)" }} className="font-semibold">
                                  {remaining >= 0 ? `${formatUsdExact(remaining)} left` : `${formatUsdExact(Math.abs(remaining))} over`}
                                </span>
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="mt-2.5 pl-4 border-l-2 border-[var(--divider)] space-y-1.5">
                                {catTxs.length === 0 ? (
                                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">No transactions this month.</p>
                                ) : (
                                  catTxs.map(tx => (
                                    <button
                                      key={tx.id}
                                      type="button"
                                      onClick={() => openEditTransaction(tx)}
                                      className="w-full flex items-center justify-between gap-2 text-[11px] py-1 hover:text-[#76ABAE] transition-colors text-left"
                                    >
                                      <span className="truncate text-[#5B6570] dark:text-[#9AA5B1]">
                                        {tx.date.slice(5)} · <strong className="text-[#303841] dark:text-[#EFE8DD]">{tx.description || "Expense"}</strong>
                                      </span>
                                      <span className="font-bold tabular-nums text-[var(--accent-tint-fg)] flex-shrink-0">
                                        ${tx.amount.toFixed(2)}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Fixed Bills Group (No Pace Tick — Paid / Partial / Pending) */}
                {pillars.fixedCats.length > 0 && (
                  <div className="space-y-1 pt-2 border-t border-[var(--divider)]">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] pb-1">
                      Fixed Bills
                    </p>
                    <div className="divide-y divide-[var(--divider)]">
                      {pillars.fixedCats.map(cat => {
                        const spent = getCategoryTotal(transactions, cat.id, currentMonthKey);
                        const percent = cat.monthlyCap > 0 ? Math.min((spent / cat.monthlyCap) * 100, 100) : 0;
                        const fst = getFixedBillStatus(spent, cat.monthlyCap);
                        const isExpanded = expandedCatId === cat.id;
                        const catTxs = sortedTransactions.filter(t => t.categoryId === cat.id && t.type === "expense");

                        return (
                          <div key={cat.monthlyId} className="py-3">
                            <button
                              type="button"
                              onClick={() => setExpandedCatId(isExpanded ? null : cat.id)}
                              className="w-full text-left space-y-1.5 group"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium truncate group-hover:text-[#76ABAE] transition-colors">
                                    {cat.name}
                                  </span>
                                  <span
                                    className="px-2 py-0.5 rounded-full text-[9px] font-bold flex-shrink-0"
                                    style={{ backgroundColor: `${fst.color}1E`, color: fst.color }}
                                  >
                                    {fst.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-xs font-semibold tabular-nums text-[#303841] dark:text-[#EFE8DD]">
                                    {formatUsdExact(spent)} / {formatUsdExact(cat.monthlyCap)}
                                  </span>
                                  {isExpanded ? <ChevronUp size={13} className="text-[#5B6570]" /> : <ChevronDown size={13} className="text-[#5B6570]" />}
                                </div>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-[#303841]/10 dark:bg-[#EFE8DD]/10 overflow-hidden">
                                <div
                                  className="h-1.5 rounded-full transition-all duration-500"
                                  style={{ width: `${percent}%`, backgroundColor: fst.color }}
                                />
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="mt-2.5 pl-4 border-l-2 border-[var(--divider)] space-y-1.5">
                                {catTxs.length === 0 ? (
                                  <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">No payments recorded yet.</p>
                                ) : (
                                  catTxs.map(tx => (
                                    <button
                                      key={tx.id}
                                      type="button"
                                      onClick={() => openEditTransaction(tx)}
                                      className="w-full flex items-center justify-between gap-2 text-[11px] py-1 hover:text-[#76ABAE] transition-colors text-left"
                                    >
                                      <span className="truncate text-[#5B6570] dark:text-[#9AA5B1]">
                                        {tx.date.slice(5)} · <strong className="text-[#303841] dark:text-[#EFE8DD]">{tx.description || "Bill"}</strong>
                                      </span>
                                      <span className="font-bold tabular-nums text-[#4D6D82] dark:text-[#EFE8DD] flex-shrink-0">
                                        ${tx.amount.toFixed(2)}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {uncategorizedExpenseTotal > 0 && (
                  <div className="py-3 border-t border-[var(--divider)] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-[#9AA5B1]" />
                      <span className="text-[#5B6570] dark:text-[#9AA5B1] text-sm font-medium truncate">
                        Uncategorized
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 flex-shrink-0">
                      <span className="text-xs font-semibold tabular-nums text-[#5B6570] dark:text-[#9AA5B1]">
                        {formatUsdExact(uncategorizedExpenseTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTxCategoryFilter("__uncategorized__")}
                        className="text-[11px] font-semibold text-[#76ABAE] hover:underline"
                      >
                        View
                      </button>
                    </div>
                  </div>
                )}

                {/* Off-Budget / Sinking Funds Group */}
                {pillars.offBudgetCats.length > 0 && (
                  <div className="pt-4 border-t border-[var(--divider)] space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] pb-1">
                      Off-Budget / Sinking Funds
                    </p>
                    <div className="divide-y divide-[var(--divider)]">
                      {pillars.offBudgetCats.map(cat => {
                        const spent = getRawCategoryTotal(transactions, cat.id, currentMonthKey);
                        const percent = cat.monthlyCap > 0 ? Math.min((spent / cat.monthlyCap) * 100, 100) : 0;
                        const isExpanded = expandedCatId === cat.id;
                        const catTxs = sortedTransactions.filter(t => t.categoryId === cat.id && t.type === "expense");
                        return (
                          <div key={cat.monthlyId} className="py-3">
                            <button
                              type="button"
                              onClick={() => setExpandedCatId(isExpanded ? null : cat.id)}
                              className="w-full text-left space-y-1.5 group"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="text-[var(--text-primary)] text-sm font-medium truncate group-hover:text-[#76ABAE] transition-colors">
                                    {cat.name}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#5B6570]/16 text-[#5B6570] dark:text-[#9AA5B1] flex-shrink-0">
                                    Off-Budget
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                  <span className="text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                                    {formatUsdExact(spent)} / {formatUsdExact(cat.monthlyCap)}
                                  </span>
                                  {isExpanded ? <ChevronUp size={13} className="text-[var(--text-secondary)]" /> : <ChevronDown size={13} className="text-[var(--text-secondary)]" />}
                                </div>
                              </div>
                              {cat.monthlyCap > 0 && (
                                <div className="h-1.5 rounded-full bg-[var(--divider)] overflow-hidden">
                                  <div
                                    className="h-full rounded-full transition-all"
                                    style={{ width: `${percent}%`, backgroundColor: cat.color }}
                                  />
                                </div>
                              )}
                            </button>
                            {isExpanded && (
                              <div className="mt-2.5 pl-4 space-y-1.5 divide-y divide-[var(--divider)]/60">
                                {catTxs.length === 0 ? (
                                  <p className="text-[11px] text-[var(--text-secondary)] py-1">No transactions logged yet.</p>
                                ) : (
                                  catTxs.map(t => (
                                    <button
                                      key={t.id}
                                      type="button"
                                      onClick={() => openEditTransaction(t)}
                                      className="w-full py-1.5 flex items-center justify-between gap-2 text-xs text-left hover:text-[#76ABAE]"
                                    >
                                      <span className="truncate">{t.description || cat.name}</span>
                                      <span className="tabular-nums font-semibold">{formatUsdExact(t.amount)}</span>
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

        {/* ─── EXPECTED BILLS PANEL (Current Selected Month) ──────────────── */}
        <div className="py-5 border-b border-[var(--divider)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                Expected Bills
              </p>
              <p className="text-xs text-[#5B6570] dark:text-[#9AA5B1] tabular-nums mt-0.5 privacy-blur">
                {expectedBillsSummary.count === 0
                  ? "No recurring bills scheduled yet"
                  : `${formatUsdExact(expectedBillsSummary.total)} total · ${formatUsdExact(expectedBillsSummary.remaining)} remaining (${expectedBillsSummary.postedCount} of ${expectedBillsSummary.count} posted)`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowRecurringModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.97] transition-all"
            >
              <Plus size={12} className="text-[#76ABAE]" /> Add Recurring Bill
            </button>
          </div>

          {expectedBillsForMonth.length > 0 && (
            <div className="divide-y divide-[var(--divider)]">
              {expectedBillsForMonth.map(({ rec, dueDateStr, status }) => {
                const cat = rec.categoryId ? categories.find(c => c.id === rec.categoryId) : undefined;
                const acc = accounts.find(a => a.id === rec.accountId);
                return (
                  <div
                    key={rec.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-sm font-medium truncate ${
                            status === "skipped"
                              ? "line-through text-[#5B6570] dark:text-[#9AA5B1]"
                              : "text-[#303841] dark:text-[#EFE8DD]"
                          }`}
                        >
                          {rec.title}
                        </span>
                        {cat && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{ backgroundColor: `${cat.color}1F`, color: cat.color }}
                          >
                            {cat.name}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {formatMonthDay(dueDateStr)}
                        {acc ? ` · ${acc.name}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-sm font-bold tabular-nums text-[#303841] dark:text-[#EFE8DD] privacy-blur">
                        {formatUsdExact(rec.amount)}
                      </span>

                      {status === "posted" && (
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#76ABAE]/18 text-[#76ABAE]">
                          Posted ✓
                        </span>
                      )}
                      {status === "skipped" && (
                        <>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#5B6570]/15 text-[#5B6570] dark:text-[#9AA5B1]">
                            Skipped
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUnskipRecurring(rec)}
                            className="text-[10px] font-semibold text-[#76ABAE] hover:underline"
                          >
                            Undo
                          </button>
                        </>
                      )}
                      {(status === "upcoming" || status === "due_today" || status === "overdue") && (
                        <>
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={{
                              backgroundColor:
                                status === "overdue"
                                  ? "rgba(91, 141, 239,0.20)"
                                  : status === "due_today"
                                  ? "rgba(217,155,67,0.20)"
                                  : "rgba(91,101,112,0.14)",
                              color:
                                status === "overdue"
                                  ? "#5B8DEF"
                                  : status === "due_today"
                                  ? "#D99B43"
                                  : "#5B6570",
                            }}
                          >
                            {status === "overdue" ? "Overdue" : status === "due_today" ? "Due Today" : "Upcoming"}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleConfirmRecurring(rec)}
                            className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#76ABAE] text-white active:scale-95 transition-transform"
                          >
                            {rec.type === "transfer" ? "Post Transfer" : rec.type === "investment" ? "Post Invest" : rec.type === "income" ? "Post Income" : "Post Bill"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSkipRecurring(rec)}
                            className="px-2 py-1 rounded-full text-[10px] font-semibold border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                          >
                            Skip
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ─── UNIFIED TRANSACTIONS LIST ────────────────────────────────────── */}
        <div className="py-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">Transactions</p>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={txCategoryFilter}
                onChange={e => setTxCategoryFilter(e.target.value)}
                aria-label="Filter transactions by category"
                className="rounded-full px-3 py-1.5 text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] outline-none focus:border-[#76ABAE]"
              >
                <option value="all">All Categories</option>
                <option value="__uncategorized__">Uncategorized</option>
                <option value="__tax_withholding__">Tax Withholdings</option>
                <option value="__investment_tba__">TBA Investments</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <button onClick={() => setShowAddTransaction(true)} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-bold active:scale-[0.98] transition-all">
                <Plus size={13} /> Add Transaction
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mb-4">
            {(
              [
                { id: "all", label: "All" },
                { id: "bills", label: "Bills" },
                { id: "discretionary", label: "Discretionary" },
                { id: "off_budget", label: "Off-Budget" },
                { id: "income", label: "Income" },
                { id: "transfers", label: "Transfers / Credit" },
              ] as const
            ).map(pill => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setTxKindFilter(pill.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  txKindFilter === pill.id
                    ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                    : "bg-[#F7F3EC] dark:bg-[#26303D] border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          {offBudgetTotal > 0 && (
            <button
              type="button"
              onClick={() => setTxKindFilter(prev => (prev === "off_budget" ? "all" : "off_budget"))}
              className="mb-3 text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] tabular-nums transition-colors"
            >
              Off-budget expenses this month: <span className="font-semibold">{formatUsdExact(offBudgetTotal)}</span> (excluded from Monthly Net)
            </button>
          )}

          {filteredTransactions.length === 0 ? (
            <div className="py-10 flex flex-col items-start gap-2.5">
              <p className="text-sm text-[#5B6570] dark:text-[#9AA5B1]">
                {sortedTransactions.length === 0
                  ? "No transactions logged for this month yet."
                  : "No transactions match the selected category filter."}
              </p>
              {sortedTransactions.length === 0 ? (
                <button onClick={() => setShowAddTransaction(true)} className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD] hover:border-[#76ABAE] active:scale-[0.98] transition-all">
                  + Log First Transaction
                </button>
              ) : (
                <button onClick={() => setTxCategoryFilter("all")} className="px-4 py-2 rounded-full text-xs font-semibold bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#76ABAE]">
                  Show All Categories
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider)]">
              {filteredTransactions.map(t => {
                const category = t.categoryId ? categories.find(c => c.id === t.categoryId) : undefined;
                const account = accounts.find(a => a.id === t.accountId);
                const isExpense = t.type === "expense";
                const isTransfer = t.type === "transfer";
                const flowStyle = flowTypeColors[t.flowType];
                const fromAccount = isTransfer ? accounts.find(a => a.id === t.fromAccountId) : undefined;
                const toAccount = isTransfer ? accounts.find(a => a.id === t.toAccountId) : undefined;

                return (
                  <div
                    key={t.id}
                    onClick={() => openEditTransaction(t)}
                    className="py-3.5 flex items-center justify-between gap-4 cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: isTransfer ? "rgba(77,109,130,.15)" : isExpense ? "rgba(59, 111, 216,.12)" : "rgba(118,171,174,.18)" }}>
                        {isTransfer ? (
                          <ArrowRight size={15} className="text-[#4D6D82]" />
                        ) : isExpense ? (
                          <TrendingDown size={15} className="text-[var(--accent-tint-fg)]" />
                        ) : (
                          <TrendingUp size={15} className="text-[#76ABAE]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium truncate group-hover:text-[#76ABAE] transition-colors">
                          {isTransfer
                            ? `${fromAccount?.name || "From"} → ${toAccount?.name || "To"}`
                            : (t.description || (isExpense ? "Expense" : "Income"))}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          {category ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[10px] font-medium text-[#5B6570] dark:text-[#9AA5B1]">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: category.color }} />
                              {category.name}
                            </span>
                          ) : (t.type === "expense" || t.type === "income") && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[10px] font-medium text-[#5B6570]/80 dark:text-[#9AA5B1]/80">
                              Uncategorized
                            </span>
                          )}
                          {isExpense && (() => {
                            const rowOffBudget = isTransactionExcludedFromMonthlyBudget(t, categories);
                            const rowIsBill = (category?.categoryType ?? "flexible") === "fixed" || Boolean(t.recurringId);
                            return (
                              <span
                                className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                style={
                                  rowOffBudget
                                    ? { backgroundColor: "rgba(91,101,112,0.16)", color: "#5B6570" }
                                    : rowIsBill
                                    ? { backgroundColor: "rgba(77,109,130,0.16)", color: "#4D6D82" }
                                    : { backgroundColor: "rgba(59, 111, 216,0.12)", color: "#3B6FD8" }
                                }
                              >
                                {rowOffBudget ? "Off-Budget" : rowIsBill ? "Bill" : "Discretionary"}
                              </span>
                            );
                          })()}
                          {!isTransfer && account && (
                            <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                              {paymentMethodIcons[t.paymentMethod]} {account.name}
                            </span>
                          )}
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                            style={
                              isTransfer
                                ? t.transferSubtype === "tax_withholding"
                                  ? { backgroundColor: "rgba(217,155,67,.18)", color: "#D99B43" }
                                  : t.transferSubtype === "investment_tba" || t.transferSubtype === "investment_other"
                                  ? { backgroundColor: "rgba(123,109,141,.20)", color: "#7B6D8D" }
                                  : { backgroundColor: "rgba(118,171,174,.18)", color: "#76ABAE" }
                                : { backgroundColor: flowStyle.bg, color: flowStyle.text }
                            }
                          >
                            {isTransfer
                              ? t.transferSubtype === "tax_withholding"
                                ? "Tax Withhold"
                                : t.transferSubtype === "investment_tba"
                                ? "Invest · TBA"
                                : t.transferSubtype === "investment_other"
                                ? "Invest"
                                : "Transfer"
                              : flowStyle.label}
                          </span>
                          {!isTransfer && t.paymentMethod === "credit" && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold" style={{
                              backgroundColor: t.isCreditPaid ? "rgba(118,171,174,.18)" : "rgba(217,155,67,.18)",
                              color: t.isCreditPaid ? "#76ABAE" : "#D99B43",
                            }}>
                              {t.isCreditPaid ? "Paid" : "Unpaid"}
                            </span>
                          )}
                          <span className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">{formatDisplayDate(t.date)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 flex-shrink-0">
                      <span className="font-bold tabular-nums text-sm" style={{ color: isTransfer ? "#4D6D82" : isExpense ? "#3B6FD8" : "#76ABAE" }}>
                        {isExpense ? "-" : ""}${t.amount.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditTransaction(t);
                        }}
                        aria-label={`Edit ${t.description || "transaction"}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[#F7F3EC] dark:bg-[#26303D] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
                      >
                        <MoreHorizontal size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
          </div>{/* /Left Primary Pane */}
        </div>{/* /2-Column Workspace */}
        </>
        )}
      </div>

      {typeof document !== "undefined" && createPortal(
      <>
      {/* Plan Targets Modal (Expected Income, Tax Withholdings, Investments) */}
      {showPlanTargets && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowPlanTargets(false)}>
          <div className="w-full md:max-w-md rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">
                Monthly Plan Targets · {MONTH_NAMES[currentMonth.getMonth()]}
              </h3>
              <button
                type="button"
                onClick={() => setShowPlanTargets(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              >
                <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#76ABAE] mb-1">
                  Expected Income ($)
                </p>
                <input
                  type="number"
                  min={0}
                  className={modalInputCls}
                  placeholder="Defaults to actual income if blank"
                  value={monthPlanTargets.expectedIncome || ""}
                  onChange={e => updateMonthPlanMeta({ expectedIncome: Number(e.target.value) || 0 })}
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#D99B43] mb-1">
                  Tax Withholding Target ($)
                </p>
                <input
                  type="number"
                  min={0}
                  className={modalInputCls}
                  placeholder="Monthly amount set aside for taxes (e.g. 600)"
                  value={monthPlanTargets.expectedTax || ""}
                  onChange={e => updateMonthPlanMeta({ expectedTax: Number(e.target.value) || 0 })}
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7B6D8D] mb-1">
                  Investment Target ($)
                </p>
                <input
                  type="number"
                  min={0}
                  className={modalInputCls}
                  placeholder="TBA / brokerage / retirement contributions (e.g. 500)"
                  value={monthPlanTargets.expectedInvest || ""}
                  onChange={e => updateMonthPlanMeta({ expectedInvest: Number(e.target.value) || 0 })}
                />
              </div>

              {/* Live Expected Monthly Net Breakdown */}
              <div className="pt-3 border-t border-[var(--divider)] space-y-1.5 text-xs tabular-nums">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                  Expected Monthly Net Preview
                </p>
                <div className="flex justify-between text-[#76ABAE]">
                  <span>Expected Income</span>
                  <span className="font-semibold">{formatUsdExact(pillars.expectedIncome)}</span>
                </div>
                <div className="flex justify-between text-[#4D6D82] dark:text-[#9AA5B1]">
                  <span>− Fixed Bills</span>
                  <span>{formatUsdExact(-pillars.expectedFixed)}</span>
                </div>
                <div className="flex justify-between text-[var(--accent-tint-fg)]">
                  <span>− Discretionary</span>
                  <span>{formatUsdExact(-pillars.expectedFlexible)}</span>
                </div>
                <div className="flex justify-between text-[#D99B43]">
                  <span>− Tax Withholding</span>
                  <span>{formatUsdExact(-pillars.expectedTax)}</span>
                </div>
                <div className="flex justify-between text-[#7B6D8D]">
                  <span>− Investments</span>
                  <span>{formatUsdExact(-pillars.expectedInvest)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[var(--divider)] text-sm font-bold text-[#303841] dark:text-[#EFE8DD]">
                  <span>Expected Net</span>
                  <span style={{ color: pillars.expectedNet >= 0 ? "#76ABAE" : "var(--warning)" }}>
                    {formatUsdExact(pillars.expectedNet)}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowPlanTargets(false)}
              className="w-full py-3 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Recurring Bills, Paychecks & Subscriptions Modal */}
      {showRecurringModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm"
          onClick={() => setShowRecurringModal(false)}
        >
          <div
            className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Repeat size={15} className="text-[#7B6D8D]" />
                <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">
                  Recurring Bills, Transfers &amp; Investments
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRecurringModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              >
                <X size={13} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            {recurringTransactions.length > 0 && (
              <div className="divide-y divide-[var(--divider)] border-y border-[var(--divider)]">
                {recurringTransactions.map(r => (
                  <div key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className={`font-semibold truncate ${r.active ? "text-[#303841] dark:text-[#EFE8DD]" : "line-through text-[#5B6570]"}`}>
                        {r.title}
                      </p>
                      <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] tabular-nums">
                        {r.type === "income"
                          ? "Income"
                          : r.type === "transfer"
                          ? "Transfer"
                          : r.type === "investment"
                          ? "Investment"
                          : "Expense"} · ${r.amount.toFixed(2)} · {formatRecurringBadge(r)} · Next {fmtShortDate(computeNextDueDate(r))}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => handleConfirmRecurring(r)}
                        className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/28"
                      >
                        Post Now
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRecDraft({
                            id: r.id,
                            title: r.title,
                            type: r.type,
                            amount: String(r.amount),
                            accountId: r.accountId || "",
                            toAccountId: r.toAccountId || "",
                            transferSubtype: r.transferSubtype || (r.type === "investment" ? "investment_other" : "standard"),
                            categoryId: r.categoryId || "",
                            dayOfMonth: r.dayOfMonth === -1 ? "1" : String(r.dayOfMonth || 1),
                            isLastDay: r.dayOfMonth === -1,
                            dayOfWeek: r.dayOfWeek ?? 5,
                            startDate: r.startDate || new Date().toISOString().split("T")[0],
                            frequency: r.frequency,
                          })
                        }
                        className="px-2.5 py-1 rounded-full text-[10px] font-semibold border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D]"
                      >
                        Edit
                      </button>
                      {onSaveRecurring && (
                        <button
                          type="button"
                          onClick={() => onSaveRecurring({ ...r, active: !r.active })}
                          className="px-2.5 py-1 rounded-full text-[10px] font-semibold border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D]"
                        >
                          {r.active ? "Pause" : "Resume"}
                        </button>
                      )}
                      {onDeleteRecurring && (
                        <button
                          type="button"
                          onClick={() => onDeleteRecurring(r.id)}
                          className="px-2 py-1 rounded-full text-[10px] font-semibold text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)]"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                  {recDraft.id ? "Edit Recurring Item" : "Add Recurring Item"}
                </p>
                {recDraft.id && (
                  <button
                    type="button"
                    onClick={resetRecDraft}
                    className="text-[11px] font-semibold text-[#5B6570] hover:text-[#303841] dark:hover:text-[#EFE8DD]"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ["expense", "Expense", "#5B8DEF"],
                    ["income", "Income", "#76ABAE"],
                    ["transfer", "Transfer", "#4D6D82"],
                    ["investment", "Investment", "#7B6D8D"],
                  ] as const
                ).map(([tp, lbl, clr]) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() =>
                      setRecDraft(d => ({
                        ...d,
                        type: tp,
                        transferSubtype:
                          tp === "investment"
                            ? (d.transferSubtype === "investment_tba" ? "investment_tba" : "investment_other")
                            : tp === "transfer"
                            ? d.transferSubtype
                            : "standard",
                      }))
                    }
                    className="py-1.5 rounded-full text-xs font-semibold border transition-colors"
                    style={
                      recDraft.type === tp
                        ? { backgroundColor: `${clr}22`, borderColor: clr, color: clr }
                        : { borderColor: "var(--divider)", color: "var(--text-secondary)" }
                    }
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <input
                className={modalInputCls}
                placeholder={
                  recDraft.type === "investment"
                    ? "Title (e.g. Roth IRA, 401k, Brokerage)"
                    : recDraft.type === "transfer"
                    ? "Title (e.g. Savings Transfer, Tax Withholding)"
                    : "Title (e.g. Rent, Paycheck, Spotify)"
                }
                value={recDraft.title}
                onChange={e => setRecDraft(d => ({ ...d, title: e.target.value }))}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.01"
                  className={modalInputCls}
                  placeholder="Amount ($)"
                  value={recDraft.amount}
                  onChange={e => setRecDraft(d => ({ ...d, amount: e.target.value }))}
                />
                <select
                  className={modalInputCls}
                  value={recDraft.frequency}
                  onChange={e =>
                    setRecDraft(d => ({
                      ...d,
                      frequency: e.target.value as "monthly" | "biweekly" | "weekly" | "yearly",
                    }))
                  }
                >
                  <option value="monthly">Monthly</option>
                  <option value="biweekly">Biweekly</option>
                  <option value="weekly">Weekly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>

              {/* Dynamic Recurrence Day Controls */}
              {recDraft.frequency === "monthly" && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                      Recurs on
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#303841] dark:text-[#EFE8DD] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={recDraft.isLastDay}
                        onChange={e => setRecDraft(d => ({ ...d, isLastDay: e.target.checked }))}
                        className="accent-[#76ABAE]"
                      />
                      Last day of month
                    </label>
                  </div>
                  {!recDraft.isLastDay && (
                    <input
                      type="number"
                      min={1}
                      max={31}
                      className={`${modalInputCls} [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`}
                      placeholder="Day of month (1-31)"
                      value={recDraft.dayOfMonth}
                      onChange={e => setRecDraft(d => ({ ...d, dayOfMonth: e.target.value }))}
                    />
                  )}
                </div>
              )}

              {(recDraft.frequency === "weekly" || recDraft.frequency === "biweekly") && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1]">
                    Day of Week
                  </p>
                  <div className="grid grid-cols-7 gap-1.5">
                    {WEEKDAY_PILLS.map((lbl, idx) => {
                      const active = recDraft.dayOfWeek === idx;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setRecDraft(d => ({ ...d, dayOfWeek: idx }))}
                          className={`py-2 rounded-full text-xs font-bold border transition-colors ${
                            active
                              ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white"
                              : "border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#5B6570] dark:text-[#9AA5B1]"
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>
                  {recDraft.frequency === "biweekly" && (
                    <CustomDatePicker
                      label="Starting / Next Date"
                      value={recDraft.startDate}
                      onChange={val => setRecDraft(d => ({ ...d, startDate: val }))}
                    />
                  )}
                </div>
              )}

              {recDraft.frequency === "yearly" && (
                <CustomDatePicker
                  label="Yearly Date"
                  value={recDraft.startDate}
                  onChange={val => setRecDraft(d => ({ ...d, startDate: val }))}
                />
              )}

              {/* Live Human-Readable Preview */}
              <p className="text-[11px] font-medium text-[#76ABAE] bg-[#76ABAE]/10 rounded-lg px-3 py-1.5">
                {formatRecurringPreview({
                  id: "preview",
                  title: recDraft.title,
                  type: recDraft.type,
                  amount: Number(recDraft.amount) || 0,
                  accountId: recDraft.accountId,
                  dayOfMonth: recDraft.isLastDay ? -1 : Number(recDraft.dayOfMonth) || 1,
                  dayOfWeek: recDraft.dayOfWeek,
                  startDate: recDraft.startDate,
                  frequency: recDraft.frequency,
                  active: true,
                })}
              </p>

              {recDraft.type === "transfer" || recDraft.type === "investment" ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      className={modalInputCls}
                      value={recDraft.accountId}
                      onChange={e => setRecDraft(d => ({ ...d, accountId: e.target.value }))}
                    >
                      <option value="">From Account</option>
                      {accounts.filter(a => a.type !== "credit").map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                    <select
                      className={modalInputCls}
                      value={recDraft.toAccountId}
                      onChange={e => setRecDraft(d => ({ ...d, toAccountId: e.target.value }))}
                    >
                      <option value="">To Account</option>
                      {accounts.filter(a => a.id !== recDraft.accountId).map(a => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                  </div>
                  <select
                    className={modalInputCls}
                    value={recDraft.transferSubtype}
                    onChange={e =>
                      setRecDraft(d => ({ ...d, transferSubtype: e.target.value as TransferSubtype }))
                    }
                  >
                    {recDraft.type === "investment" ? (
                      <>
                        <option value="investment_tba">Investment (TBA)</option>
                        <option value="investment_other">Investment (Other)</option>
                      </>
                    ) : (
                      <>
                        <option value="standard">Standard Transfer</option>
                        <option value="tax_withholding">Tax Withholding</option>
                      </>
                    )}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <select
                    className={modalInputCls}
                    value={recDraft.accountId}
                    onChange={e => setRecDraft(d => ({ ...d, accountId: e.target.value }))}
                  >
                    <option value="">Default Account</option>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                  <select
                    className={modalInputCls}
                    value={recDraft.categoryId}
                    onChange={e => setRecDraft(d => ({ ...d, categoryId: e.target.value }))}
                  >
                    <option value="">None (Uncategorized)</option>
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={handleSaveRecurringDraft}
                className="w-full py-3 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)]"
              >
                {recDraft.id ? "Save Changes" : "+ Save Recurring Item"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODALS ─────────────────────────────────────────────────────────── */}
      
      {/* Add Category Modal */}
      {showAddCategory && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowAddCategory(false)}>
          <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">New Category</h3>
            <input className={modalInputCls} placeholder="Category name" value={newCategoryName} onChange={e => setNewCategoryName(e.target.value)} autoFocus />
            <div>
              <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold uppercase tracking-wider mb-2">Color</p>
              <div className="flex flex-wrap gap-2">
                {["#76ABAE", "#7B6D8D", "#4D6D82", "#3B6FD8", "#5B8DEF", "#D99B43", "#5B6570", "#303841"].map(c => (
                  <button key={c} onClick={() => setNewCategoryColor(c)} className="w-8 h-8 rounded-full" style={{ backgroundColor: c, outline: newCategoryColor === c ? "3px solid #76ABAE" : "none", outlineOffset: 2 }} />
                ))}
              </div>
            </div>
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] cursor-pointer">
              <input
                type="checkbox"
                checked={newCategoryExcludeFromBudget}
                onChange={e => setNewCategoryExcludeFromBudget(e.target.checked)}
                className="mt-0.5 rounded accent-[var(--accent-primary)]"
              />
              <span className="text-xs leading-relaxed">
                <span className="font-semibold text-[var(--text-primary)] block">
                  Exclude from monthly budget
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Tracks spending under this category, but excludes its budget and expenses from Monthly Net, Safe-to-Spend, and Rollover.
                </span>
              </span>
            </label>
            <button onClick={handleAddCategory} className="w-full py-3.5 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all duration-200 active:scale-[0.98]">Add Category</button>
          </div>
        </div>
      )}

      {/* Add Transaction Modal */}
      {showAddTransaction && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => { setShowAddTransaction(false); setNewTransactionStep(1); }}>
          <div className="w-full max-w-lg rounded-t-3xl md:rounded-2xl overflow-y-auto max-h-[85vh] md:max-h-[90vh] p-6 space-y-4 glass-modal md:mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">New Transaction</h3>
            
            {/* Step 1: Transaction Type Selection */}
            {newTransactionStep === 1 && (
              <>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold">Step 1: Select Transaction Type</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button 
                    onClick={() => { setNewTransactionType("expense"); setNewTransactionStep(2); }}
                    className="p-4 rounded-xl text-left border border-[var(--divider)] bg-[var(--accent-tint)] hover:border-[var(--accent-primary)]/30 transition-all"
                  >
                    <TrendingDown size={22} className="text-[var(--accent-tint-fg)] mb-2" />
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm">Expense</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-[11px]">Money spent</p>
                  </button>
                  <button 
                    onClick={() => { setNewTransactionType("income"); setNewTransactionStep(2); }}
                    className="p-4 rounded-xl text-left border border-[var(--divider)] bg-[#76ABAE]/15 hover:border-[#76ABAE]/50 transition-all"
                  >
                    <TrendingUp size={22} className="text-[#76ABAE] mb-2" />
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm">Income</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-[11px]">Money received</p>
                  </button>
                  <button 
                    onClick={() => { setNewTransactionType("transfer"); setNewTransactionStep(2); }}
                    className="p-4 rounded-xl text-left border border-[var(--divider)] bg-[#4D6D82]/15 hover:border-[#4D6D82]/50 transition-all"
                  >
                    <ArrowRight size={22} className="text-[#4D6D82] mb-2" />
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm">Transfer / Invest</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-[11px]">Between accounts</p>
                  </button>
                  <button 
                    onClick={() => { setNewTransactionType("credit_payment"); setNewTransactionStep(2); }}
                    className="p-4 rounded-xl text-left border border-[var(--divider)] bg-[#7B6D8D]/15 hover:border-[#7B6D8D]/50 transition-all"
                  >
                    <CreditCard size={22} className="text-[#7B6D8D] mb-2" />
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-sm">Credit Payment</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-[11px]">Pay credit card</p>
                  </button>
                </div>
              </>
            )}

            {/* Step 2: Type-Specific Form */}
            {newTransactionStep === 2 && (
              <>
                <div className="flex items-center justify-between">
                  <button 
                    onClick={() => setNewTransactionStep(1)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                  >
                    <ChevronLeft size={14} />
                    Back
                  </button>
                  <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold">
                    {newTransactionType === "expense" && "Expense Details"}
                    {newTransactionType === "income" && "Income Details"}
                    {newTransactionType === "transfer" && "Transfer / Invest Details"}
                    {newTransactionType === "credit_payment" && "Credit Payment Details"}
                  </p>
                </div>

                {/* Amount and Description (common to all types) */}
                <input 
                  type="number" 
                  className={modalInputCls}
                  placeholder="Amount ($)" 
                  value={newTransactionAmount} 
                  onChange={e => setNewTransactionAmount(e.target.value)} 
                  autoFocus 
                />
                <input 
                  className={modalInputCls}
                  placeholder="Description (optional)" 
                  value={newTransactionDescription} 
                  onChange={e => setNewTransactionDescription(e.target.value)} 
                />

                {/* Income Form */}
                {newTransactionType === "income" && (
                  <>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Destination Account</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts
                          .filter(acc => ["checking", "savings", "hysa", "cash"].includes(acc.type))
                          .map(acc => (
                            <button 
                              key={acc.id} 
                              onClick={() => setNewTransactionAccount(acc.id)} 
                              className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                              style={{ 
                                backgroundColor: newTransactionAccount === acc.id ? "rgba(118,171,174,.22)" : "transparent", 
                                color: newTransactionAccount === acc.id ? "#76ABAE" : "var(--text-secondary)" 
                              }}
                            >
                              {acc.name}
                            </button>
                          ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Category (optional)</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setNewTransactionCategory("")}
                          className="col-span-2 py-2 rounded-full text-xs font-semibold border border-[var(--divider)]"
                          style={{
                            backgroundColor: !newTransactionCategory ? "rgba(118,171,174,.18)" : "transparent",
                            borderColor: !newTransactionCategory ? "#76ABAE" : "var(--divider)",
                            color: !newTransactionCategory ? "#76ABAE" : "var(--text-secondary)",
                          }}
                        >
                          None (Uncategorized)
                        </button>
                        {currentMonthCategories.filter(cat => cat.type === "income").map(cat => (
                          <button 
                            key={cat.monthlyId} 
                            onClick={() => setNewTransactionCategory(cat.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionCategory === cat.id ? `${cat.color}22` : "transparent", 
                              color: newTransactionCategory === cat.id ? cat.color : "var(--text-secondary)" 
                            }}
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Expense Form */}
                {newTransactionType === "expense" && (
                  <>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Account</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts.map(acc => (
                          <button 
                            key={acc.id} 
                            onClick={() => setNewTransactionAccount(acc.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionAccount === acc.id ? "rgba(59, 111, 216,.18)" : "transparent", 
                              color: newTransactionAccount === acc.id ? "#3B6FD8" : "var(--text-secondary)" 
                            }}
                          >
                            {acc.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Category (optional)</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setNewTransactionCategory("")}
                          className="col-span-2 py-2 rounded-full text-xs font-semibold border border-[var(--divider)]"
                          style={{
                            backgroundColor: !newTransactionCategory ? "rgba(118,171,174,.18)" : "transparent",
                            borderColor: !newTransactionCategory ? "#76ABAE" : "var(--divider)",
                            color: !newTransactionCategory ? "#76ABAE" : "var(--text-secondary)",
                          }}
                        >
                          None (Uncategorized)
                        </button>
                        {currentMonthCategories.filter(cat => cat.type === "expense").map(cat => (
                          <button 
                            key={cat.monthlyId} 
                            onClick={() => setNewTransactionCategory(cat.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionCategory === cat.id ? `${cat.color}22` : "transparent", 
                              color: newTransactionCategory === cat.id ? cat.color : "var(--text-secondary)" 
                            }}
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(() => {
                      const amt = Number(newTransactionAmount);
                      const selCat = newTransactionCategory
                        ? categories.find(c => c.id === newTransactionCategory)
                        : undefined;
                      const selMonthCat = selCat
                        ? currentMonthCategories.find(c => c.id === selCat.id)
                        : undefined;
                      const isOffBudget = Boolean(newTransactionExcludeFromBudget || selCat?.excludeFromBudget);
                      if (!Number.isFinite(amt) || amt <= 0 || !selCat || !selMonthCat || isOffBudget) return null;
                      const spentBefore = getCategoryTotal(transactions, selCat.id, currentMonthKey);
                      const spentAfter = spentBefore + amt;
                      const cap = selMonthCat.monthlyCap;
                      const pct = cap > 0 ? Math.round((spentAfter / cap) * 100) : 0;
                      const isOver = cap > 0 && spentAfter > cap;
                      const afterDaily = monthElapsedInfo.daysLeft > 0
                        ? Math.max(0, (safeToSpendPerDay * monthElapsedInfo.daysLeft - amt) / monthElapsedInfo.daysLeft)
                        : 0;
                      return (
                        <div className="px-3 py-2 rounded-xl border border-[var(--divider)] bg-[var(--surface)] text-[11px] tabular-nums space-y-0.5">
                          <p className={isOver ? "font-semibold text-[var(--warning)]" : "text-[var(--text-primary)]"}>
                            {isOver
                              ? `Pushes ${selCat.name} ${formatUsdExact(spentAfter - cap)} over budget (${formatUsdExact(spentAfter)} / ${formatUsdExact(cap)})`
                              : cap > 0
                              ? `Pushes ${selCat.name} to ${pct}% (${formatUsdExact(spentAfter)} / ${formatUsdExact(cap)}) · ${monthElapsedInfo.daysLeft}d left`
                              : `${selCat.name} total becomes ${formatUsdExact(spentAfter)}`}
                          </p>
                          {safeToSpendPerDay > 0 && monthElapsedInfo.daysLeft > 0 && (
                            <p className="text-[var(--text-secondary)]">
                              Safe-to-Spend: {formatUsdExact(safeToSpendPerDay)} → {formatUsdExact(afterDaily)}/day
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {(() => {
                      const selCat = newTransactionCategory
                        ? categories.find(c => c.id === newTransactionCategory)
                        : undefined;
                      const lockedByCat = Boolean(selCat?.excludeFromBudget);
                      return (
                        <label className={`flex items-start gap-2.5 p-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] ${lockedByCat ? "opacity-80" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            checked={lockedByCat || newTransactionExcludeFromBudget}
                            disabled={lockedByCat}
                            onChange={e => setNewTransactionExcludeFromBudget(e.target.checked)}
                            className="mt-0.5 rounded accent-[var(--accent-primary)]"
                          />
                          <span className="text-xs leading-relaxed">
                            <span className="font-semibold text-[var(--text-primary)] block">
                              Exclude from monthly budget
                            </span>
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {lockedByCat
                                ? `Automatically excluded from monthly budget because '${selCat?.name}' is an off-budget category.`
                                : "Deducts from account balance, but won't count toward monthly spending, category limits, or Monthly Net."}
                            </span>
                          </span>
                        </label>
                      );
                    })()}
                  </>
                )}

                {/* Transfer Form */}
                {newTransactionType === "transfer" && (
                  <>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Transfer Type</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            ["standard", "Standard Transfer", "#76ABAE"],
                            ["tax_withholding", "Tax Withholding", "#D99B43"],
                            ["investment_tba", "Investment (TBA)", "#7B6D8D"],
                            ["investment_other", "Investment (Other)", "#7B6D8D"],
                          ] as const
                        ).map(([sub, lbl, clr]) => {
                          const active = newTransactionTransferSubtype === sub;
                          return (
                            <button
                              key={sub}
                              type="button"
                              onClick={() => setNewTransactionTransferSubtype(sub)}
                              className="py-2 px-2.5 rounded-full text-[11px] font-semibold border transition-colors"
                              style={{
                                backgroundColor: active ? `${clr}24` : "transparent",
                                borderColor: active ? clr : "var(--divider)",
                                color: active ? clr : "var(--text-secondary)",
                              }}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Transfer From (Source)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts
                          .filter(acc => acc.type !== "credit")
                          .map(acc => (
                            <button 
                              key={acc.id} 
                              onClick={() => setNewTransactionFromAccount(acc.id)} 
                              className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                              style={{ 
                                backgroundColor: newTransactionFromAccount === acc.id ? "rgba(118,171,174,.22)" : "transparent", 
                                color: newTransactionFromAccount === acc.id ? "#76ABAE" : "var(--text-secondary)",
                                opacity: newTransactionToAccount === acc.id ? 0.4 : 1
                              }}
                            >
                              {acc.name}
                            </button>
                          ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Transfer To (Destination)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts
                          .filter(acc => acc.type !== "credit")
                          .map(acc => (
                            <button 
                              key={acc.id} 
                              onClick={() => setNewTransactionToAccount(acc.id)} 
                              className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                              style={{ 
                                backgroundColor: newTransactionToAccount === acc.id ? "rgba(118,171,174,.22)" : "transparent", 
                                color: newTransactionToAccount === acc.id ? "#76ABAE" : "var(--text-secondary)",
                                opacity: newTransactionFromAccount === acc.id ? 0.4 : 1
                              }}
                            >
                              {acc.name}
                            </button>
                          ))}
                      </div>
                      {newTransactionFromAccount && newTransactionToAccount && newTransactionFromAccount === newTransactionToAccount && (
                        <p className="text-[var(--accent-tint-fg)] mt-2 text-xs font-semibold">From and To accounts must be different</p>
                      )}
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Tag (optional)</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setNewTransactionCategory("")}
                          className="col-span-2 py-2 rounded-full text-xs font-semibold border border-[var(--divider)]"
                          style={{
                            backgroundColor: !newTransactionCategory ? "rgba(118,171,174,.18)" : "transparent",
                            borderColor: !newTransactionCategory ? "#76ABAE" : "var(--divider)",
                            color: !newTransactionCategory ? "#76ABAE" : "var(--text-secondary)",
                          }}
                        >
                          None (Uncategorized)
                        </button>
                        {currentMonthCategories.map(cat => (
                          <button 
                            key={cat.monthlyId} 
                            onClick={() => setNewTransactionCategory(cat.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionCategory === cat.id ? `${cat.color}22` : "transparent", 
                              color: newTransactionCategory === cat.id ? cat.color : "var(--text-secondary)" 
                            }}
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Credit Payment Form */}
                {newTransactionType === "credit_payment" && (
                  <>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Pay From (Liquid Account)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts.filter(acc => acc.type !== "credit").map(acc => (
                          <button 
                            key={acc.id} 
                            onClick={() => setNewTransactionFromAccount(acc.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionFromAccount === acc.id ? "rgba(123,109,141,.22)" : "transparent", 
                              color: newTransactionFromAccount === acc.id ? "#7B6D8D" : "var(--text-secondary)" 
                            }}
                          >
                            {acc.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Pay To (Credit Account)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {accounts.filter(acc => acc.type === "credit").map(acc => (
                          <button 
                            key={acc.id} 
                            onClick={() => setNewTransactionToAccount(acc.id)} 
                            className="py-2.5 rounded-full text-xs font-semibold border border-[var(--divider)]"
                            style={{ 
                              backgroundColor: newTransactionToAccount === acc.id ? "rgba(123,109,141,.22)" : "transparent", 
                              color: newTransactionToAccount === acc.id ? "#7B6D8D" : "var(--text-secondary)" 
                            }}
                          >
                            {acc.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Date and Submit */}
                <CustomDatePicker value={newTransactionDate} onChange={setNewTransactionDate} />
                <button 
                  onClick={handleAddTransaction} 
                  className="w-full py-3.5 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all duration-200 active:scale-[0.98]"
                >
                  Add Transaction
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {showManageCategories && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowManageCategories(false)}>
          <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Manage Categories — {MONTH_NAMES[currentMonth.getMonth()]} {currentMonth.getFullYear()}</h3>
            
            {/* Add new category to global library */}
            <div className="space-y-2">
              <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold">Create New Category</p>
              <div className="flex gap-2">
                <input 
                  className={modalInputCls}
                  placeholder="Category name" 
                  value={newCategoryName} 
                  onChange={e => setNewCategoryName(e.target.value)} 
                  autoFocus 
                />
                <button 
                  onClick={handleAddCategory}
                  className="px-4 py-2 rounded-full text-white font-bold text-xs bg-[var(--accent-primary)] disabled:opacity-40"
                  disabled={!newCategoryName.trim()}
                >
                  Create
                </button>
              </div>
              <div className="flex gap-2">
                {(["fixed", "flexible"] as const).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setNewCategoryType(t)}
                    className={`flex-1 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      newCategoryType === t
                        ? "bg-[#76ABAE]/18 border-[#76ABAE] text-[#76ABAE]"
                        : "border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    }`}
                  >
                    {t === "fixed" ? "Bill" : "Discretionary"}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                Bills are tracked in Fixed Bills without mid-month pace warnings; Discretionary tracks daily spending pace.
              </p>
            </div>

            {/* Available categories to add */}
            {availableCategories.length > 0 && (
              <div className="space-y-2">
                <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold">Add to Month</p>
                <div className="divide-y divide-[var(--divider)] max-h-64 overflow-y-auto">
                  {availableCategories.map(cat => (
                    <div key={cat.id} className="flex items-center justify-between py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                        <span className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{cat.name}</span>
                      </div>
                      <button 
                        onClick={() => handleAddCategoryToMonth(cat.id, 0)}
                        className="px-3 py-1 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE]"
                      >
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Currently assigned categories */}
            {currentMonthCategories.length > 0 && (
              <div className="space-y-2">
                <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs font-semibold">Currently Assigned</p>
                <div className="divide-y divide-[var(--divider)] max-h-64 overflow-y-auto">
                  {currentMonthCategories.map(cat => (
                    <div key={cat.monthlyId} className="flex items-center justify-between py-2.5 gap-3">
                      <div className="flex items-center gap-2 flex-1">
                        <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color }} />
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{cat.name}</p>
                            {onUpdateCategory && (
                              <div className="flex items-center gap-1.5 flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateCategory({
                                      id: cat.id,
                                      name: cat.name,
                                      color: cat.color,
                                      type: cat.type,
                                      categoryType: cat.categoryType ?? "flexible",
                                      icon: cat.icon,
                                      excludeFromBudget: !cat.excludeFromBudget,
                                    });
                                  }}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${
                                    cat.excludeFromBudget
                                      ? "bg-[#5B6570]/20 border-[#5B6570]/50 text-[#303841] dark:text-[#EFE8DD]"
                                      : "border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#5B6570] dark:text-[#9AA5B1]"
                                  }`}
                                >
                                  {cat.excludeFromBudget ? "Off-Budget" : "On-Budget"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextType = (cat.categoryType ?? "flexible") === "fixed" ? "flexible" : "fixed";
                                    onUpdateCategory({
                                      id: cat.id,
                                      name: cat.name,
                                      color: cat.color,
                                      type: cat.type,
                                      categoryType: nextType,
                                      icon: cat.icon,
                                      excludeFromBudget: cat.excludeFromBudget,
                                    });
                                  }}
                                  className="px-2 py-0.5 rounded-full text-[10px] font-bold border border-[var(--divider)] bg-[#F7F3EC] dark:bg-[#26303D] text-[#5B6570] dark:text-[#9AA5B1] hover:border-[#76ABAE] hover:text-[#76ABAE]"
                                >
                                  {(cat.categoryType ?? "flexible") === "fixed" ? "Bill" : "Discretionary"}
                                </button>
                              </div>
                            )}
                          </div>
                          <input 
                            type="number" 
                            className="mt-1 w-full rounded-xl px-3 py-1.5 text-[#303841] dark:text-[#EFE8DD] text-xs outline-none border border-[var(--divider)] bg-[#EFE8DD] dark:bg-[#1B222C]"
                            placeholder="Budget ($)"
                            value={cat.monthlyCap || ""}
                            onChange={e => handleUpdateMonthlyCategory(cat.monthlyId, Number(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                      <button 
                        onClick={() => handleRemoveFromMonth(cat.monthlyId)}
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[var(--accent-tint)] text-[var(--accent-tint-fg)]"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button onClick={() => setShowManageCategories(false)} className="w-full py-3 rounded-full font-semibold text-sm bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#303841] dark:text-[#EFE8DD]">
              Done
            </button>
          </div>
        </div>
      )}

      {/* Category Group Sets Modal */}
      {showCategoryGroupSets && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowCategorySets(false)}>
          <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Category Group Sets</h3>
            
            {categoryGroupSets.length > 0 && (
              <div className="divide-y divide-[var(--divider)] max-h-64 overflow-y-auto">
                {categoryGroupSets.map(set => (
                  <div key={set.id} className="flex items-center justify-between py-2.5">
                    <div className="flex-1">
                      <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium">{set.name}</p>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs">{set.categories.length} categories</p>
                    </div>
                    <button 
                      onClick={() => handleApplyCategoryGroupSet(set.id)}
                      className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[#76ABAE]/18 text-[#76ABAE]"
                    >
                      Apply
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--divider)]">
              <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-3 text-xs font-semibold">Save Current Categories as Template</p>
              <input 
                className={`${modalInputCls} mb-3`}
                placeholder="Template name (e.g., 'Monthly Essentials')" 
                value={newGroupSetName} 
                onChange={e => setNewGroupSetName(e.target.value)} 
                autoFocus 
              />
              <button 
                onClick={handleSaveCategoryGroupSet} 
                className="w-full py-3.5 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] disabled:opacity-40" 
                disabled={currentMonthCategories.length === 0}
              >
                Save Template ({currentMonthCategories.length} categories)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accounts Modal */}
      {showAccounts && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setShowAccounts(false)}>
          <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Manage Accounts</h3>
            
            {accounts.length > 0 && (
              <div className="divide-y divide-[var(--divider)] max-h-48 overflow-y-auto">
                {accountBalances.map(account => (
                  <div
                    key={account.id}
                    onClick={() => openEditAccount(account.id)}
                    className="flex items-center justify-between py-2.5 cursor-pointer group"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium group-hover:text-[#76ABAE] transition-colors truncate">{account.name}</p>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs capitalize">{account.type}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm tabular-nums" style={{ color: account.currentBalance >= 0 ? "#76ABAE" : "#3B6FD8" }}>
                        ${account.currentBalance.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditAccount(account.id);
                        }}
                        aria-label={`Edit ${account.name}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
                      >
                        <MoreHorizontal size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-[var(--divider)]">
              <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-3 text-xs font-semibold">Add New Account</p>
              <input className={`${modalInputCls} mb-2`} placeholder="Account name" value={newAccountName} onChange={e => setNewAccountName(e.target.value)} autoFocus />
              <div className="mb-2">
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Type</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["checking", "savings", "cash", "credit", "investment", "hysa"] as Account["type"][]).map(type => (
                    <button key={type} onClick={() => setNewAccountType(type)} className="py-2 rounded-full text-xs font-semibold capitalize border border-[var(--divider)]" style={{ backgroundColor: newAccountType === type ? "rgba(118,171,174,.22)" : "transparent", color: newAccountType === type ? "#76ABAE" : "var(--text-secondary)" }}>
                      {type}
                    </button>
                  ))}
                </div>
              </div>
              <input type="number" className={`${modalInputCls} mb-2`} placeholder="Current balance ($)" value={newAccountBalance} onChange={e => setNewAccountBalance(e.target.value)} />
              {newAccountType === "credit" && (
                <div className="space-y-2 mb-3">
                  <input type="number" className={modalInputCls} placeholder="Credit limit ($)" value={newAccountCreditLimit} onChange={e => setNewAccountCreditLimit(e.target.value)} />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      className={modalInputCls}
                      value={newAccountStatementCloseDay}
                      onChange={e => setNewAccountStatementCloseDay(e.target.value)}
                      aria-label="Statement close day"
                    >
                      <option value="">Close day (opt.)</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                        <option key={day} value={day}>Closes {ordinal(day)}</option>
                      ))}
                    </select>
                    <select
                      className={modalInputCls}
                      value={newAccountPaymentDueDay}
                      onChange={e => setNewAccountPaymentDueDay(e.target.value)}
                      aria-label="Payment due day"
                    >
                      <option value="">Due day (opt.)</option>
                      {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                        <option key={day} value={day}>Due {ordinal(day)}</option>
                      ))}
                    </select>
                  </div>
                  {newAccountStatementCloseDay && newAccountPaymentDueDay && (
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] px-1">
                      Charges through the {ordinal(Number(newAccountStatementCloseDay))} are due on the {ordinal(Number(newAccountPaymentDueDay))}{Number(newAccountPaymentDueDay) < Number(newAccountStatementCloseDay) ? " of the next month" : " of the same month"}.
                    </p>
                  )}
                </div>
              )}
              <button onClick={handleAddAccount} className="w-full py-3.5 rounded-full text-white font-bold text-sm bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] transition-all duration-200 active:scale-[0.98]">Add Account</button>
            </div>
          </div>
        </div>
      )}

      {/* Account Detail Modal */}
      {(() => {
        const selectedAccount = selectedAccountId ? accountBalances.find(a => a.id === selectedAccountId) ?? null : null;
        if (!selectedAccount) return null;
        const accountTransactions = transactions
          .filter(t => t.accountId === selectedAccount.id || t.fromAccountId === selectedAccount.id || t.toAccountId === selectedAccount.id)
          .sort((a, b) => b.date.localeCompare(a.date));

        return (
          <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm" onClick={() => setSelectedAccountId(null)}>
            <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]" onClick={e => e.stopPropagation()}>
              <div className="flex justify-center md:hidden">
                <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Account Details</h3>
                <button onClick={() => setSelectedAccountId(null)} className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]">
                  <X size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
                </button>
              </div>

              {/* Account Info */}
              <div className="py-3 border-y border-[var(--divider)]">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <p className="text-[#303841] dark:text-[#EFE8DD] font-bold text-lg">{selectedAccount.name}</p>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs capitalize">{selectedAccount.type}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-lg tabular-nums" style={{ color: selectedAccount.currentBalance >= 0 ? "#76ABAE" : "#3B6FD8" }}>
                      ${selectedAccount.currentBalance.toFixed(2)}
                    </p>
                    {selectedAccount.type === "credit" && selectedAccount.creditLimit && (
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs tabular-nums">Limit: ${selectedAccount.creditLimit.toFixed(2)}</p>
                    )}
                  </div>
                </div>
                
                {/* Negative Balance Warning */}
                {selectedAccount.type !== "credit" && selectedAccount.currentBalance < 0 && (
                  <div className="mt-2 p-2.5 rounded-xl bg-[var(--accent-tint)] border border-[var(--accent-primary)]/30">
                    <div className="flex items-center gap-2">
                      <AlertTriangle size={15} className="text-[var(--accent-tint-fg)]" />
                      <p className="font-semibold text-xs text-[var(--accent-tint-fg)]">Warning: Account balance is under $0.</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Account Transactions */}
              <div>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-2 text-xs font-semibold uppercase tracking-wider">Transactions</p>
                <div className="divide-y divide-[var(--divider)] max-h-64 overflow-y-auto">
                  {accountTransactions.map(t => {
                    const isExpense = t.type === "expense";
                    const isTransfer = t.type === "transfer";
                    const isCreditPayment = t.type === "credit_payment";
                    const category = t.categoryId ? categories.find(c => c.id === t.categoryId) : undefined;
                    const isIncomingHere =
                      t.type === "income" ||
                      ((isTransfer || isCreditPayment) && t.toAccountId === selectedAccount.id);

                    return (
                      <div
                        key={t.id}
                        onClick={() => openEditTransaction(t)}
                        className="py-2.5 flex items-center justify-between gap-3 cursor-pointer group"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-[#303841] dark:text-[#EFE8DD] text-sm font-medium group-hover:text-[#76ABAE] transition-colors truncate">
                            {isTransfer ? "Transfer" : isCreditPayment ? "Credit Payment" : t.description || (isExpense ? "Expense" : "Income")}
                          </p>
                          <p className="text-[#5B6570] dark:text-[#9AA5B1] text-xs tabular-nums flex items-center gap-1.5 flex-wrap">
                            <span>{t.date}</span>
                            {(t.type === "expense" || t.type === "income") && (
                              <span>
                                · {category ? category.name : "Uncategorized"}
                              </span>
                            )}
                            {isExpense && isTransactionExcludedFromMonthlyBudget(t, categories) && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#5B6570]/16 text-[#5B6570] dark:text-[#9AA5B1]">
                                Off-Budget
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <span className="font-bold text-sm tabular-nums" style={{ color: isIncomingHere ? "#76ABAE" : "#3B6FD8" }}>
                            {isIncomingHere ? "+" : "-"}${t.amount.toFixed(2)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditTransaction(t);
                            }}
                            aria-label={`Edit ${t.description || "transaction"}`}
                            className="w-7 h-7 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1] hover:text-[#76ABAE] transition-colors"
                          >
                            <MoreHorizontal size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {accountTransactions.length === 0 && (
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] text-center py-4 text-xs">No transactions yet</p>
                  )}
                </div>
              </div>

              {/* Edit Account Button */}
              <button 
                type="button"
                onClick={() => openEditAccount(selectedAccount.id)}
                className="w-full py-3 rounded-full font-semibold text-sm bg-[#76ABAE]/18 text-[#76ABAE] hover:bg-[#76ABAE]/25 transition-colors"
              >
                Edit Account
              </button>
            </div>
          </div>
        );
      })()}

      {/* Edit Account Modal */}
      {editingAccount && (
        <div
          className="fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm"
          onClick={() => {
            setConfirmDeleteAccount(false);
            setEditingAccount(null);
          }}
        >
          <div
            className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-center md:hidden">
              <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
            </div>
            <div className="flex items-center justify-between">
              <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Edit Account</h3>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAccount(false);
                  setEditingAccount(null);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
              >
                <X size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Account Name</p>
                <input
                  className={modalInputCls}
                  value={editingAccount.name}
                  onChange={e => setEditingAccount({ ...editingAccount, name: e.target.value })}
                  placeholder="Account name"
                  autoFocus
                />
              </div>

              <div>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Account Type</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["checking", "savings", "cash", "credit", "investment", "hysa"] as Account["type"][]).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setEditingAccount({ ...editingAccount, type })}
                      className="py-2 rounded-full text-xs font-semibold capitalize border border-[var(--divider)]"
                      style={{
                        backgroundColor: editingAccount.type === type ? "rgba(118,171,174,.22)" : "transparent",
                        borderColor: editingAccount.type === type ? "#76ABAE" : "var(--divider)",
                        color: editingAccount.type === type ? "#76ABAE" : "var(--text-secondary)",
                      }}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                  Current Balance ($)
                </p>
                <input
                  type="number"
                  step="0.01"
                  className={modalInputCls}
                  value={editingAccount.balanceInput}
                  onChange={e => setEditingAccount({ ...editingAccount, balanceInput: e.target.value })}
                />
                {editingAccount.type === "credit" && (
                  <p className="mt-1 text-[11px] text-[#5B6570] dark:text-[#9AA5B1]">
                    Credit card balances are stored as negative when carrying a balance (e.g., -250.00).
                  </p>
                )}
              </div>

              {editingAccount.type === "credit" && (
                <div>
                  <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                    Credit Limit ($)
                  </p>
                  <input
                    type="number"
                    step="0.01"
                    className={modalInputCls}
                    placeholder="Optional credit limit"
                    value={editingAccount.creditLimitInput}
                    onChange={e => setEditingAccount({ ...editingAccount, creditLimitInput: e.target.value })}
                  />
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                        Statement Close Day
                      </label>
                      <select
                        className={modalInputCls}
                        value={editingAccount.statementCloseDayInput}
                        onChange={e => setEditingAccount({ ...editingAccount, statementCloseDayInput: e.target.value })}
                      >
                        <option value="">Not set</option>
                        {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                          <option key={day} value={day}>Closes {ordinal(day)}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#5B6570] dark:text-[#9AA5B1] mb-1">
                        Payment Due Day
                      </label>
                      <select
                        className={modalInputCls}
                        value={editingAccount.paymentDueDayInput}
                        onChange={e => setEditingAccount({ ...editingAccount, paymentDueDayInput: e.target.value })}
                      >
                        <option value="">Not set</option>
                        {Array.from({ length: 31 }, (_, i) => i + 1).map(day => (
                          <option key={day} value={day}>Due {ordinal(day)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {editingAccount.statementCloseDayInput && editingAccount.paymentDueDayInput && (
                    <p className="text-[11px] text-[#5B6570] dark:text-[#9AA5B1] mt-1.5">
                      Charges through the {ordinal(Number(editingAccount.statementCloseDayInput))} are due on the {ordinal(Number(editingAccount.paymentDueDayInput))}{Number(editingAccount.paymentDueDayInput) < Number(editingAccount.statementCloseDayInput) ? " of the next month" : " of the same month"}.
                    </p>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!editingAccount.name.trim()}
              onClick={handleSaveEditedAccount}
              className="w-full py-3.5 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 transition-all duration-200 active:scale-[0.98]"
            >
              Save Changes
            </button>

            {/* Clearly separated safe 2-step delete */}
            <div className="pt-3 border-t border-[var(--divider)]">
              {!confirmDeleteAccount ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAccount(true)}
                  className="w-full py-2.5 rounded-full text-xs font-semibold border border-[var(--accent-primary)]/30 text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] transition-colors"
                >
                  Delete Account
                </button>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-center text-[var(--accent-tint-fg)]">
                    Delete {editingAccount.name || "this account"}? This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="flex-1 py-2.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDeleteAccount}
                      className="flex-1 py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Transaction Modal */}
      {editingTransaction && (() => {
        const isTransfer = editingTransaction.type === "transfer";
        const isCreditPayment = editingTransaction.type === "credit_payment";
        const isIncome = editingTransaction.type === "income";
        const isExpense = editingTransaction.type === "expense";

        const relevantCategories = categories.filter(c =>
          isIncome ? c.type === "income" : c.type === "expense"
        );
        const canSaveTx =
          (Number(editingTransaction.amount) || 0) > 0 &&
          (isTransfer || isCreditPayment
            ? Boolean(
                editingTransaction.fromAccountId &&
                  editingTransaction.toAccountId &&
                  editingTransaction.fromAccountId !== editingTransaction.toAccountId
              )
            : Boolean(editingTransaction.accountId));

        return (
          <div
            className="fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto pt-8 sm:pt-14 p-4 sm:p-6 bg-black/50 dark:bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setConfirmDeleteTx(false);
              setEditingTransaction(null);
            }}
          >
            <div
              className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl p-6 space-y-4 glass-modal md:mx-4 overflow-y-auto max-h-[85vh]"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex justify-center md:hidden">
                <div className="w-10 h-1 rounded-full bg-[#303841]/20 dark:bg-[#EFE8DD]/20" />
              </div>
              <div className="flex items-center justify-between">
                <h3 className="text-[#303841] dark:text-[#EFE8DD] font-bold text-base tracking-tight">Edit Transaction</h3>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteTx(false);
                    setEditingTransaction(null);
                  }}
                  className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)]"
                >
                  <X size={14} className="text-[#5B6570] dark:text-[#9AA5B1]" />
                </button>
              </div>

              {/* Transaction Type Selector */}
              <div>
                <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Type</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: "expense", label: "Expense" },
                      { id: "income", label: "Income" },
                      { id: "transfer", label: "Transfer" },
                      { id: "credit_payment", label: "Credit Pay" },
                    ] as { id: TransactionType; label: string }[]
                  ).map(opt => {
                    const active = editingTransaction.type === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setEditingTransaction(prev => {
                            if (!prev) return null;
                            if (opt.id === "transfer" || opt.id === "credit_payment") {
                              return {
                                ...prev,
                                type: opt.id,
                                fromAccountId: prev.fromAccountId || prev.accountId || accounts.find(a => a.type !== "credit")?.id || "",
                                toAccountId:
                                  prev.toAccountId ||
                                  (opt.id === "credit_payment"
                                    ? accounts.find(a => a.type === "credit")?.id || ""
                                    : accounts.find(a => a.id !== (prev.fromAccountId || prev.accountId))?.id || ""),
                              };
                            }
                            return {
                              ...prev,
                              type: opt.id,
                              accountId: prev.accountId || prev.fromAccountId || accounts[0]?.id || "",
                            };
                          });
                        }}
                        className="py-2 rounded-full text-xs font-semibold border transition-colors"
                        style={{
                          backgroundColor: active ? "rgba(118,171,174,.22)" : "transparent",
                          borderColor: active ? "#76ABAE" : "var(--divider)",
                          color: active ? "#76ABAE" : "var(--text-secondary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Form Fields */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Amount ($)</p>
                    <input
                      type="number"
                      step="0.01"
                      className={modalInputCls}
                      value={editingTransaction.amount}
                      onChange={e =>
                        setEditingTransaction({ ...editingTransaction, amount: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div>
                    <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Date</p>
                    <CustomDatePicker
                      value={editingTransaction.date}
                      onChange={val => setEditingTransaction({ ...editingTransaction, date: val })}
                    />
                  </div>
                </div>

                <div>
                  <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">Description</p>
                  <input
                    className={modalInputCls}
                    value={editingTransaction.description}
                    onChange={e => setEditingTransaction({ ...editingTransaction, description: e.target.value })}
                    placeholder="Description"
                  />
                </div>

                {/* Account selectors */}
                {isTransfer || isCreditPayment ? (
                  <div className="space-y-3">
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                        From Account
                      </p>
                      <select
                        value={editingTransaction.fromAccountId || ""}
                        onChange={e =>
                          setEditingTransaction({ ...editingTransaction, fromAccountId: e.target.value })
                        }
                        className={modalInputCls}
                      >
                        <option value="">Select source account</option>
                        {accounts.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.type})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                        {isCreditPayment ? "To Credit Card" : "To Account"}
                      </p>
                      <select
                        value={editingTransaction.toAccountId || ""}
                        onChange={e =>
                          setEditingTransaction({ ...editingTransaction, toAccountId: e.target.value })
                        }
                        className={modalInputCls}
                      >
                        <option value="">Select destination account</option>
                        {accounts
                          .filter(acc => acc.id !== editingTransaction.fromAccountId)
                          .filter(acc => (isCreditPayment ? acc.type === "credit" : true))
                          .map(acc => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name} ({acc.type})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                        Account
                      </p>
                      <select
                        value={editingTransaction.accountId || ""}
                        onChange={e =>
                          setEditingTransaction({ ...editingTransaction, accountId: e.target.value })
                        }
                        className={modalInputCls}
                      >
                        <option value="">Select account</option>
                        {accounts.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.type})
                          </option>
                        ))}
                      </select>
                    </div>

                    {(isExpense || isIncome) && (
                      <div>
                        <p className="text-[#5B6570] dark:text-[#9AA5B1] mb-1.5 text-xs font-semibold uppercase tracking-wider">
                          Category (optional)
                        </p>
                        <select
                          value={editingTransaction.categoryId || ""}
                          onChange={e =>
                            setEditingTransaction({ ...editingTransaction, categoryId: e.target.value || null })
                          }
                          className={modalInputCls}
                        >
                          <option value="">None (Uncategorized)</option>
                          {relevantCategories.map(cat => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {isExpense && (() => {
                      const editCat = editingTransaction.categoryId
                        ? categories.find(c => c.id === editingTransaction.categoryId)
                        : undefined;
                      const lockedByCat = Boolean(editCat?.excludeFromBudget);
                      return (
                        <label className={`flex items-start gap-2.5 p-3 rounded-xl border border-[var(--divider)] bg-[var(--surface)] ${lockedByCat ? "opacity-80" : "cursor-pointer"}`}>
                          <input
                            type="checkbox"
                            checked={lockedByCat || Boolean(editingTransaction.excludeFromBudget)}
                            disabled={lockedByCat}
                            onChange={e =>
                              setEditingTransaction({
                                ...editingTransaction,
                                excludeFromBudget: e.target.checked,
                              })
                            }
                            className="mt-0.5 rounded accent-[var(--accent-primary)]"
                          />
                          <span className="text-xs leading-relaxed">
                            <span className="font-semibold text-[var(--text-primary)] block">
                              Exclude from monthly budget
                            </span>
                            <span className="text-[11px] text-[var(--text-secondary)]">
                              {lockedByCat
                                ? `Automatically excluded from monthly budget because '${editCat?.name}' is an off-budget category.`
                                : "Deducts from account balance, but won't count toward monthly spending, category limits, or Monthly Net."}
                            </span>
                          </span>
                        </label>
                      );
                    })()}
                  </>
                )}
              </div>

              <button
                type="button"
                disabled={!canSaveTx}
                onClick={() => handleUpdateTransaction(editingTransaction)}
                className="w-full py-3.5 rounded-full font-bold text-sm text-white bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 transition-all duration-200 active:scale-[0.98]"
              >
                Save Changes
              </button>

              {/* Separated 2-step safe delete */}
              <div className="pt-3 border-t border-[var(--divider)]">
                {!confirmDeleteTx ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTx(true)}
                    className="w-full py-2.5 rounded-full text-xs font-semibold border border-[var(--accent-primary)]/30 text-[var(--accent-tint-fg)] hover:bg-[var(--accent-tint)] transition-colors"
                  >
                    Delete Transaction
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-center text-[var(--accent-tint-fg)]">
                      Delete this transaction? Account balances will adjust once.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTx(false)}
                        className="flex-1 py-2.5 rounded-full text-xs font-semibold bg-[#EFE8DD] dark:bg-[#1B222C] border border-[var(--divider)] text-[#5B6570] dark:text-[#9AA5B1]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTransactionWithReversal(editingTransaction.id)}
                        className="flex-1 py-2.5 rounded-full text-xs font-bold bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      </>,
      document.body
      )}

    </div>
  );
}