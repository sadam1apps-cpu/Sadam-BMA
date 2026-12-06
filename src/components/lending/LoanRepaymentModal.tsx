import React, { useEffect, useMemo, useState } from 'react';
import { X, Trash2, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useBusiness } from '../../context/BusinessContext';
import { Loan } from '../../types';
import {
  formatMoneyCompact,
  getLoanInterestBreakdown,
  getPaymentInterestShare,
  getTodayDateString,
  MAX_LOAN_PAYMENTS,
  roundMoney,
} from '../../utils/loanMath';

interface LoanRepaymentModalProps {
  loan: Loan | null;
  onClose: () => void;
}

const HISTORY_PAGE_SIZE = 4;

export const LoanRepaymentModal: React.FC<LoanRepaymentModalProps> = ({
  loan,
  onClose,
}) => {
  const {
    loans,
    accounts,
    profile,
    permissions,
    language,
    recordLoanRepayment,
    removeLoanPayment,
  } = useBusiness();

  const isPt = language === 'pt';
  const canManageLoans = Boolean(permissions.canManageLoans);
  const currency = profile.currency || 'MT';

  // Always read the latest loan state so history updates immediately
  const liveLoan = useMemo(
    () => (loan ? loans.find((l) => l.id === loan.id) || loan : null),
    [loan, loans]
  );

  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [accountId, setAccountId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!loan) return;
    setAmount(loan.balance > 0 ? String(roundMoney(loan.balance)) : '');
    setDate(getTodayDateString());
    setAccountId(loan.accountId || '');
    setNote('');
    setError('');
    setPage(1);
  }, [loan?.id]);

  if (!liveLoan) return null;

  const payments = [...(liveLoan.payments || [])].reverse();
  const totalPages = Math.max(1, Math.ceil(payments.length / HISTORY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visiblePayments = payments.slice(
    (safePage - 1) * HISTORY_PAGE_SIZE,
    safePage * HISTORY_PAGE_SIZE
  );
  const canAddMore = (liveLoan.payments?.length || 0) < MAX_LOAN_PAYMENTS;

  const accountNameById = new Map(accounts.map((a) => [a.id, a.name]));

  const handleRecord = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = roundMoney(parseFloat(amount) || 0);
    if (numAmount <= 0) {
      setError(isPt ? 'Informe um valor válido.' : 'Enter a valid amount.');
      return;
    }
    if (!canAddMore) {
      setError(
        isPt
          ? `Limite de ${MAX_LOAN_PAYMENTS} pagamentos atingido.`
          : `Maximum ${MAX_LOAN_PAYMENTS} payments reached.`
      );
      return;
    }

    const ok = recordLoanRepayment(liveLoan.id, {
      amount: numAmount,
      date: date || getTodayDateString(),
      accountId: accountId || undefined,
      note: note.trim().slice(0, 200) || undefined,
    });

    if (ok) {
      const nextBalance = roundMoney(Math.max(0, liveLoan.balance - numAmount));
      setAmount(nextBalance > 0 ? String(nextBalance) : '');
      setNote('');
      setError('');
      setPage(1);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate">{liveLoan.borrowerName}</h2>
            <p className="text-[11px] text-slate-400 truncate tabular-nums">
              {liveLoan.loanNumber} · {isPt ? 'Vence' : 'Due'} {liveLoan.dueDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer shrink-0"
            aria-label={isPt ? 'Fechar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-figure hairline summary */}
        {(() => {
          const ib = getLoanInterestBreakdown(liveLoan);
          return (
            <div className="grid grid-cols-4 divide-x divide-slate-200 bg-slate-50 border-b border-slate-200 text-center py-2">
              <div className="px-1.5 min-w-0">
                <div className="text-[9px] font-semibold uppercase text-slate-500 truncate">
                  {isPt ? 'Total' : 'Total Due'}
                </div>
                <div className="text-[11px] font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                  {formatMoneyCompact(liveLoan.totalDue, currency)}
                </div>
              </div>
              <div className="px-1.5 min-w-0">
                <div className="text-[9px] font-semibold uppercase text-slate-500 truncate">
                  {isPt ? 'Juro' : 'Interest'}
                </div>
                <div className="text-[11px] font-bold text-indigo-700 tabular-nums mt-0.5 truncate">
                  +{formatMoneyCompact(ib.totalInterest, currency)}
                </div>
                <div className="text-[9px] text-emerald-600 tabular-nums truncate">
                  {liveLoan.status === 'paid'
                    ? isPt
                      ? 'Ganho'
                      : 'Earned'
                    : `${formatMoneyCompact(ib.earnedInterest, currency)} ${isPt ? 'ganho' : 'made'}`}
                </div>
              </div>
              <div className="px-1.5 min-w-0">
                <div className="text-[9px] font-semibold uppercase text-slate-500 truncate">
                  {isPt ? 'Pago' : 'Repaid'}
                </div>
                <div className="text-[11px] font-bold text-emerald-700 tabular-nums mt-0.5 truncate">
                  {formatMoneyCompact(liveLoan.amountPaid, currency)}
                </div>
              </div>
              <div className="px-1.5 min-w-0">
                <div className="text-[9px] font-semibold uppercase text-slate-500 truncate">
                  {isPt ? 'Saldo' : 'Balance'}
                </div>
                <div
                  className={`text-[11px] font-bold tabular-nums mt-0.5 truncate ${
                    liveLoan.balance > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatMoneyCompact(liveLoan.balance, currency)}
                </div>
              </div>
            </div>
          );
        })()}

        <div className="p-3.5 sm:p-4 space-y-3">
          {liveLoan.balance > 0 ? (
            canManageLoans ? (
            <form onSubmit={handleRecord} className="space-y-2.5">
              {error && (
                <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
                  {error}
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {isPt ? 'Valor do Pagamento' : 'Payment Amount'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAmount(String(roundMoney(liveLoan.balance / 2)))}
                      className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      50%
                    </button>
                    <span className="text-slate-300 text-[10px]">·</span>
                    <button
                      type="button"
                      onClick={() => setAmount(String(roundMoney(liveLoan.balance)))}
                      className="text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      {isPt ? 'Total' : 'Full'}
                    </button>
                  </div>
                </div>
                <div className="flex items-center h-8 bg-white border border-slate-200 rounded-lg focus-within:ring-2 focus-within:ring-indigo-500/30 focus-within:border-indigo-500 overflow-hidden">
                  <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-50 border-r border-slate-200 h-full flex items-center shrink-0">
                    {currency}
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full h-full px-2 text-xs font-semibold tabular-nums text-slate-900 focus:outline-none bg-transparent"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    {isPt ? 'Data' : 'Date'}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-8 px-2 text-xs tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                    {isPt ? 'Depositar em' : 'Deposit Account'}
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-800"
                  >
                    <option value="">{isPt ? 'Apenas registar' : 'Track only'}</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={200}
                  placeholder={isPt ? 'Nota opcional...' : 'Optional note...'}
                  className="flex-1 min-w-0 h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                />
                <button
                  type="submit"
                  className="h-8 px-3.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isPt ? 'Registar' : 'Record Pay'}
                </button>
              </div>
            </form>
            ) : null
          ) : (
            <div className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{isPt ? 'Empréstimo liquidado' : 'Loan fully repaid'}</span>
            </div>
          )}

          {/* Compact paginated repayment history */}
          <div className="border-t border-slate-200 pt-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {isPt ? 'Histórico' : 'Repayments'} ({payments.length})
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1 text-[10px] text-slate-500 tabular-nums">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span>
                    {safePage}/{totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-0.5 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {payments.length === 0 ? (
              <p className="text-[11px] text-slate-400 text-center py-3">
                {isPt ? 'Nenhum pagamento registado.' : 'No repayments recorded yet.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {visiblePayments.map((p) => {
                  const accName = p.accountId ? accountNameById.get(p.accountId) : '';
                  const intShare = getPaymentInterestShare(p.amount, liveLoan);
                  const intLabel =
                    intShare > 0
                      ? `${formatMoneyCompact(intShare, currency)} ${isPt ? 'juro' : 'int.'}`
                      : '';
                  const subParts = [p.date, intLabel, accName, p.note].filter(Boolean).join(' · ');
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-emerald-700 tabular-nums">
                          +{formatMoneyCompact(p.amount, currency)}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate tabular-nums">
                          {subParts}
                        </div>
                      </div>
                      {canManageLoans && (
                        <button
                          type="button"
                          onClick={() => removeLoanPayment(liveLoan.id, p.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer shrink-0"
                          title={isPt ? 'Remover pagamento' : 'Remove payment'}
                          aria-label={isPt ? 'Remover pagamento' : 'Remove payment'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            {isPt ? 'Fechar' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
