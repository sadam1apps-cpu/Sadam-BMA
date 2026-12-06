import { Loan, LoanInterestType, LoanPayment, LoanStatus } from '../types';
import { formatDateOnly } from './dateFormat';

export const LOAN_DUE_SOON_DAYS = 3;
export const MAX_LOAN_PAYMENTS = 100;

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Signed whole-day difference: (dueDate - todayDate).
 * Negative = overdue days, 0 = due today, positive = days remaining.
 */
export function getDaysUntilDue(dueDate: string, todayDate = getTodayDateString()): number {
  const cleanDue = formatDateOnly(dueDate);
  if (!cleanDue || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDue)) return 0;
  const [dy, dm, dd] = cleanDue.split('-').map(Number);
  const [ty, tm, td] = todayDate.split('-').map(Number);
  const dueUtc = Date.UTC(dy, dm - 1, dd);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((dueUtc - todayUtc) / 86_400_000);
}

/**
 * Estimates calendar months (minimum 0.5, exact integer when start/due match calendar months).
 */
export function estimateTermMonths(startDate: string, dueDate: string): number {
  const cleanStart = formatDateOnly(startDate);
  const cleanDue = formatDateOnly(dueDate);
  if (!cleanStart || !cleanDue) return 1;
  const diffDays = getDaysUntilDue(cleanDue, cleanStart);
  if (diffDays <= 0) return 1;

  const [sy, sm, sd] = cleanStart.split('-').map(Number);
  const [dy, dm, dd] = cleanDue.split('-').map(Number);
  const wholeMonthDiff = (dy - sy) * 12 + (dm - sm);
  if (wholeMonthDiff >= 1) {
    const lastDayOfDueMonth = new Date(Date.UTC(dy, dm, 0)).getUTCDate();
    if (dd === sd || (sd > lastDayOfDueMonth && dd === lastDayOfDueMonth)) {
      return wholeMonthDiff;
    }
  }

  return Math.max(0.1, Math.round((diffDays / 30) * 10) / 10);
}

/**
 * Adds whole or fractional months to a YYYY-MM-DD date with end-of-month clamping.
 */
export function addMonthsToDate(dateStr: string, months: number): string {
  const clean = formatDateOnly(dateStr) || getTodayDateString();
  if (!Number.isFinite(months) || months <= 0) return clean;
  const [y, m, d] = clean.split('-').map(Number);
  const wholeMonths = Math.floor(months);
  const fracDays = Math.round((months - wholeMonths) * 30);

  const totalZeroMonths = (m - 1) + wholeMonths;
  const targetYear = y + Math.floor(totalZeroMonths / 12);
  const targetMonth = (totalZeroMonths % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);

  const dt = new Date(Date.UTC(targetYear, targetMonth - 1, clampedDay + fracDays));
  return dt.toISOString().slice(0, 10);
}

export function addDaysToDate(dateStr: string, days: number): string {
  const clean = formatDateOnly(dateStr) || getTodayDateString();
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function normalizeLoanPayments(raw: unknown, fallbackDate: string): LoanPayment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry: any, idx: number) => {
      const amount = roundMoney(Math.max(0, Number(entry.amount) || 0));
      const cleanDate = formatDateOnly(entry.date || fallbackDate) || fallbackDate;
      const item: LoanPayment = {
        id:
          entry.id !== undefined && entry.id !== null && String(entry.id).trim()
            ? String(entry.id).trim().slice(0, 128)
            : `lpay-${Date.now()}-${idx}`,
        amount,
        date: cleanDate.slice(0, 20),
      };
      const accountId = entry.accountId ? String(entry.accountId).trim().slice(0, 128) : '';
      if (accountId) item.accountId = accountId;
      const note = entry.note ? String(entry.note).trim().slice(0, 200) : '';
      if (note) item.note = note;
      return item;
    })
    .filter((p) => p.amount > 0)
    .slice(0, MAX_LOAN_PAYMENTS);
}

export function computeLoanMetrics(params: {
  principal: number;
  interestRate: number;
  interestType: LoanInterestType;
  termMonths?: number;
  amountPaid: number;
  dueDate: string;
  todayDate?: string;
}): {
  principal: number;
  interestRate: number;
  interestType: LoanInterestType;
  termMonths: number;
  interestAmount: number;
  totalDue: number;
  amountPaid: number;
  balance: number;
  status: LoanStatus;
} {
  const principal = roundMoney(Math.max(0, Number(params.principal) || 0));
  const interestRate = roundMoney(Math.min(1000, Math.max(0, Number(params.interestRate) || 0)));
  const interestType: LoanInterestType = params.interestType === 'monthly' ? 'monthly' : 'flat';
  const rawMonths = Number(params.termMonths);
  const termMonths =
    interestType === 'monthly'
      ? Math.min(600, Math.max(0.1, Number.isFinite(rawMonths) && rawMonths > 0 ? roundMoney(rawMonths) : 1))
      : 1;

  const multiplier = interestType === 'monthly' ? termMonths : 1;
  const interestAmount = roundMoney(principal * (interestRate / 100) * multiplier);
  const totalDue = roundMoney(principal + interestAmount);
  const amountPaid = roundMoney(Math.max(0, Number(params.amountPaid) || 0));
  const balance = roundMoney(Math.max(0, totalDue - amountPaid));

  let status: LoanStatus = 'active';
  if (balance <= 0.009) {
    status = 'paid';
  } else {
    const daysLeft = getDaysUntilDue(params.dueDate, params.todayDate);
    if (daysLeft < 0) {
      status = 'overdue';
    } else if (daysLeft <= LOAN_DUE_SOON_DAYS) {
      status = 'due_soon';
    } else {
      status = 'active';
    }
  }

  return {
    principal,
    interestRate,
    interestType,
    termMonths,
    interestAmount,
    totalDue,
    amountPaid,
    balance,
    status,
  };
}

export function normalizeLoanRecord(raw: any, todayDate = getTodayDateString()): Loan {
  const nowIso = new Date().toISOString();
  const startDate = (formatDateOnly(raw?.startDate || raw?.createdAt || todayDate) || todayDate).slice(0, 20);
  const dueDate = (formatDateOnly(raw?.dueDate || addDaysToDate(startDate, 30)) || addDaysToDate(startDate, 30)).slice(0, 20);
  const payments = normalizeLoanPayments(raw?.payments, startDate);
  const rawPaid = roundMoney(Math.max(0, Number(raw?.amountPaid) || 0));
  const effectivePaid = Array.isArray(raw?.payments)
    ? roundMoney(payments.reduce((sum, p) => sum + p.amount, 0))
    : rawPaid;

  const metrics = computeLoanMetrics({
    principal: Number(raw?.principal) || 0,
    interestRate: Number(raw?.interestRate) || 0,
    interestType: raw?.interestType === 'monthly' ? 'monthly' : 'flat',
    termMonths: raw?.termMonths,
    amountPaid: effectivePaid,
    dueDate,
    todayDate,
  });

  const loan: Loan = {
    id:
      raw?.id !== undefined && raw?.id !== null && String(raw.id).trim()
        ? String(raw.id).trim().slice(0, 128)
        : `loan-${Date.now()}`,
    loanNumber:
      raw?.loanNumber !== undefined && raw?.loanNumber !== null
        ? String(raw.loanNumber).trim().slice(0, 60)
        : '',
    borrowerName:
      raw?.borrowerName !== undefined && raw?.borrowerName !== null
        ? String(raw.borrowerName).trim().slice(0, 160)
        : '',
    principal: metrics.principal,
    interestRate: metrics.interestRate,
    interestType: metrics.interestType,
    termMonths: metrics.termMonths,
    interestAmount: metrics.interestAmount,
    totalDue: metrics.totalDue,
    amountPaid: metrics.amountPaid,
    balance: metrics.balance,
    startDate,
    dueDate,
    status: metrics.status,
    payments,
    createdAt: String(raw?.createdAt || nowIso).slice(0, 60),
    updatedAt: String(raw?.updatedAt || raw?.createdAt || nowIso).slice(0, 60),
  };

  const borrowerId = raw?.borrowerId ? String(raw.borrowerId).trim().slice(0, 128) : '';
  if (borrowerId) loan.borrowerId = borrowerId;

  const borrowerPhone = raw?.borrowerPhone ? String(raw.borrowerPhone).trim().slice(0, 60) : '';
  if (borrowerPhone) loan.borrowerPhone = borrowerPhone;

  const accountId = raw?.accountId ? String(raw.accountId).trim().slice(0, 128) : '';
  if (accountId) loan.accountId = accountId;

  const notes = raw?.notes ? String(raw.notes).trim().slice(0, 400) : '';
  if (notes) loan.notes = notes;

  return loan;
}

export function formatMoneyCompact(amount: number, currency: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Computes proportional interest earned so far vs pending interest for a loan.
 * Paid loans realize 100% of their interest; partial repayments realize interest
 * proportionally to (amountPaid / totalDue).
 */
export function getLoanInterestBreakdown(loan: Pick<Loan, 'interestAmount' | 'totalDue' | 'amountPaid' | 'balance' | 'status'>): {
  totalInterest: number;
  earnedInterest: number;
  pendingInterest: number;
} {
  const totalInterest = roundMoney(Math.max(0, Number(loan.interestAmount) || 0));
  if (totalInterest <= 0) {
    return { totalInterest: 0, earnedInterest: 0, pendingInterest: 0 };
  }
  if (loan.status === 'paid' || loan.balance <= 0.009) {
    return { totalInterest, earnedInterest: totalInterest, pendingInterest: 0 };
  }
  const totalDue = Math.max(0, Number(loan.totalDue) || 0);
  const amountPaid = Math.max(0, Number(loan.amountPaid) || 0);
  if (totalDue <= 0 || amountPaid <= 0) {
    return { totalInterest, earnedInterest: 0, pendingInterest: totalInterest };
  }
  const earnedInterest = roundMoney(Math.min(totalInterest, amountPaid * (totalInterest / totalDue)));
  const pendingInterest = roundMoney(Math.max(0, totalInterest - earnedInterest));
  return { totalInterest, earnedInterest, pendingInterest };
}

/**
 * Computes the proportional interest share inside an individual repayment installment.
 */
export function getPaymentInterestShare(
  paymentAmount: number,
  loan: Pick<Loan, 'interestAmount' | 'totalDue'>
): number {
  const totalInterest = Math.max(0, Number(loan.interestAmount) || 0);
  const totalDue = Math.max(0, Number(loan.totalDue) || 0);
  const amount = Math.max(0, Number(paymentAmount) || 0);
  if (totalInterest <= 0 || totalDue <= 0 || amount <= 0) return 0;
  return roundMoney(Math.min(totalInterest, amount * (totalInterest / totalDue)));
}

