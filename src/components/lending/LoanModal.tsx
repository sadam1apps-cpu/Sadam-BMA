import React, { useEffect, useMemo, useState } from 'react';
import { X, HandCoins } from 'lucide-react';
import { useBusiness } from '../../context/BusinessContext';
import { Loan, LoanInterestType } from '../../types';
import {
  addDaysToDate,
  addMonthsToDate,
  computeLoanMetrics,
  estimateTermMonths,
  formatMoneyCompact,
  getTodayDateString,
} from '../../utils/loanMath';

interface LoanModalProps {
  isOpen: boolean;
  onClose: () => void;
  loanToEdit?: Loan | null;
}

export const LoanModal: React.FC<LoanModalProps> = ({
  isOpen,
  onClose,
  loanToEdit,
}) => {
  const {
    profile,
    customers,
    accounts,
    language,
    addLoan,
    updateLoan,
  } = useBusiness();

  const isPt = language === 'pt';
  const currency = profile.currency || 'MT';

  const [borrowerId, setBorrowerId] = useState('');
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerPhone, setBorrowerPhone] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('10');
  const [interestType, setInterestType] = useState<LoanInterestType>('flat');
  const [termMonths, setTermMonths] = useState('1');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [dueDate, setDueDate] = useState(addDaysToDate(getTodayDateString(), 30));
  const [accountId, setAccountId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (loanToEdit) {
      setBorrowerId(loanToEdit.borrowerId || '');
      setBorrowerName(loanToEdit.borrowerName || '');
      setBorrowerPhone(loanToEdit.borrowerPhone || '');
      setPrincipal(String(loanToEdit.principal));
      setInterestRate(String(loanToEdit.interestRate));
      setInterestType(loanToEdit.interestType || 'flat');
      setTermMonths(String(loanToEdit.termMonths || estimateTermMonths(loanToEdit.startDate, loanToEdit.dueDate)));
      setStartDate(loanToEdit.startDate || getTodayDateString());
      setDueDate(loanToEdit.dueDate || addDaysToDate(getTodayDateString(), 30));
      setAccountId(loanToEdit.accountId || '');
      setNotes(loanToEdit.notes || '');
    } else {
      const today = getTodayDateString();
      setBorrowerId('');
      setBorrowerName('');
      setBorrowerPhone('');
      setPrincipal('');
      setInterestRate('10');
      setInterestType('flat');
      setTermMonths('1');
      setStartDate(today);
      setDueDate(addDaysToDate(today, 30));
      setAccountId('');
      setNotes('');
    }
  }, [isOpen, loanToEdit]);

  const preview = useMemo(() => {
    return computeLoanMetrics({
      principal: parseFloat(principal) || 0,
      interestRate: parseFloat(interestRate) || 0,
      interestType,
      termMonths: parseFloat(termMonths) || 1,
      amountPaid: loanToEdit?.amountPaid || 0,
      dueDate,
    });
  }, [principal, interestRate, interestType, termMonths, dueDate, loanToEdit]);

  if (!isOpen) return null;

  const handleSelectCustomer = (selectedId: string) => {
    setBorrowerId(selectedId);
    if (!selectedId) return;
    const customer = customers.find((c) => c.id === selectedId);
    if (customer) {
      setBorrowerName(customer.name);
      setBorrowerPhone(customer.phone || '');
    }
  };

  const handleStartDateChange = (nextStart: string) => {
    setStartDate(nextStart);
    if (interestType === 'monthly' && nextStart) {
      const parsedMonths = parseFloat(termMonths);
      if (Number.isFinite(parsedMonths) && parsedMonths > 0 && parsedMonths <= 600) {
        setDueDate(addMonthsToDate(nextStart, parsedMonths));
      }
    }
  };

  const handleDueDateChange = (nextDue: string) => {
    setDueDate(nextDue);
    if (interestType === 'monthly' && startDate && nextDue) {
      setTermMonths(String(estimateTermMonths(startDate, nextDue)));
    }
  };

  const handleMonthsChange = (rawValue: string) => {
    setTermMonths(rawValue);
    const parsedMonths = parseFloat(rawValue);
    if (startDate && Number.isFinite(parsedMonths) && parsedMonths > 0 && parsedMonths <= 600) {
      setDueDate(addMonthsToDate(startDate, parsedMonths));
    }
  };

  const handleInterestTypeChange = (nextType: LoanInterestType) => {
    setInterestType(nextType);
    if (nextType === 'monthly') {
      const estimated = estimateTermMonths(startDate, dueDate);
      setTermMonths(String(estimated));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = borrowerName.trim();
    const numPrincipal = parseFloat(principal);
    const numRate = parseFloat(interestRate);
    const numMonths = parseFloat(termMonths);

    if (!cleanName) {
      setError(isPt ? 'Informe o nome do mutuário.' : 'Enter borrower name.');
      return;
    }
    if (!Number.isFinite(numPrincipal) || numPrincipal <= 0) {
      setError(isPt ? 'Informe um valor principal válido.' : 'Enter a valid principal amount.');
      return;
    }
    if (!Number.isFinite(numRate) || numRate < 0 || numRate > 1000) {
      setError(isPt ? 'Taxa de juro deve ser entre 0 e 1000%.' : 'Interest rate must be 0–1000%.');
      return;
    }
    if (!dueDate) {
      setError(isPt ? 'Selecione a data de vencimento.' : 'Select a due date.');
      return;
    }
    if (interestType === 'monthly' && (!Number.isFinite(numMonths) || numMonths <= 0 || numMonths > 600)) {
      setError(isPt ? 'Informe meses válidos.' : 'Enter valid months.');
      return;
    }

    const payload = {
      borrowerId: borrowerId || undefined,
      borrowerName: cleanName.slice(0, 160),
      borrowerPhone: borrowerPhone.trim().slice(0, 60) || undefined,
      principal: numPrincipal,
      interestRate: numRate,
      interestType,
      termMonths: interestType === 'monthly' ? numMonths : 1,
      startDate: startDate || getTodayDateString(),
      dueDate,
      accountId: accountId || '',
      notes: notes.trim().slice(0, 400) || undefined,
    };

    if (loanToEdit) {
      updateLoan(loanToEdit.id, payload);
    } else {
      addLoan(payload);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
          <div className="flex items-center gap-2 min-w-0">
            <HandCoins className="w-4 h-4 text-indigo-400 shrink-0" />
            <h2 className="text-sm font-bold truncate">
              {loanToEdit
                ? isPt
                  ? `Editar Empréstimo · ${loanToEdit.loanNumber}`
                  : `Edit Loan · ${loanToEdit.loanNumber}`
                : isPt
                ? 'Novo Empréstimo'
                : 'New Loan'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white rounded-lg cursor-pointer"
            aria-label={isPt ? 'Fechar' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-3.5 sm:p-4 space-y-2.5">
          {error && (
            <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
              {error}
            </div>
          )}

          {customers.length > 0 && (
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Cliente (Opcional)' : 'Saved Customer (Optional)'}
              </label>
              <select
                value={borrowerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="w-full h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-800"
              >
                <option value="">
                  {isPt ? '— Mutuário manual —' : '— Custom borrower —'}
                </option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}{c.phone ? ` (${c.phone})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Nome *' : 'Borrower Name *'}
              </label>
              <input
                type="text"
                value={borrowerName}
                onChange={(e) => {
                  setBorrowerName(e.target.value);
                  if (borrowerId) setBorrowerId('');
                }}
                maxLength={160}
                placeholder={isPt ? 'Nome completo' : 'Full name'}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Telefone' : 'Phone'}
              </label>
              <input
                type="text"
                value={borrowerPhone}
                onChange={(e) => setBorrowerPhone(e.target.value)}
                maxLength={60}
                placeholder="+258 ..."
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Valor Principal *' : 'Principal *'}
              </label>
              <div className="flex items-center h-8 bg-white border border-slate-200 rounded-lg focus-within:ring-2 focus-within:ring-indigo-500/30 focus-within:border-indigo-500 overflow-hidden">
                <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-50 border-r border-slate-200 h-full flex items-center shrink-0">
                  {currency}
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                  placeholder="0.00"
                  className="w-full h-full px-2 text-xs font-semibold tabular-nums text-slate-900 focus:outline-none bg-transparent"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Juro (%)' : 'Interest (%)'}
              </label>
              <div className="flex items-center h-8 bg-white border border-slate-200 rounded-lg focus-within:ring-2 focus-within:ring-indigo-500/30 focus-within:border-indigo-500 overflow-hidden">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="1000"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  className="w-full h-full px-2 text-xs font-semibold tabular-nums text-slate-900 focus:outline-none bg-transparent"
                  required
                />
                <span className="px-2 text-[10px] font-bold text-slate-500 bg-slate-50 border-l border-slate-200 h-full flex items-center shrink-0">
                  %
                </span>
              </div>
            </div>
          </div>

          <div className={`grid gap-2.5 ${interestType === 'monthly' ? 'grid-cols-3' : 'grid-cols-1'}`}>
            <div className={interestType === 'monthly' ? 'col-span-2' : ''}>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Tipo de Juro' : 'Interest Mode'}
              </label>
              <div className="grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200 h-8">
                <button
                  type="button"
                  onClick={() => handleInterestTypeChange('flat')}
                  className={`text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    interestType === 'flat'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isPt ? 'Fixo (Total)' : 'Flat (Total)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleInterestTypeChange('monthly')}
                  className={`text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    interestType === 'monthly'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {isPt ? 'Mensal' : 'Monthly'}
                </button>
              </div>
            </div>

            {interestType === 'monthly' && (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  {isPt ? 'Meses' : 'Months'}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.1"
                  max="600"
                  value={termMonths}
                  onChange={(e) => handleMonthsChange(e.target.value)}
                  className="w-full h-8 px-2 text-xs font-semibold tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                  required
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Data Início' : 'Start Date'}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full h-8 px-2 text-xs tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Vencimento *' : 'Due Date *'}
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => handleDueDateChange(e.target.value)}
                className="w-full h-8 px-2 text-xs tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Conta Origem' : 'Source Account'}
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-800"
              >
                <option value="">
                  {isPt ? 'Apenas registar' : 'Track only'}
                </option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatMoneyCompact(acc.balance, currency)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                {isPt ? 'Nota / Garantia' : 'Note / Collateral'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={400}
                placeholder={isPt ? 'Opcional' : 'Optional'}
                className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
              />
            </div>
          </div>

          {/* Compact Live Summary */}
          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div className="text-slate-600 tabular-nums">
              {isPt ? 'Juro' : 'Interest'}:{' '}
              <span className="font-semibold text-slate-900">
                {formatMoneyCompact(preview.interestAmount, currency)}
              </span>
            </div>
            <div className="text-slate-600 tabular-nums">
              {isPt ? 'Total a Pagar' : 'Total Due'}:{' '}
              <span className="font-bold text-indigo-700">
                {formatMoneyCompact(preview.totalDue, currency)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {isPt ? 'Cancelar' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="h-8 px-4 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {loanToEdit
                ? isPt
                  ? 'Guardar'
                  : 'Save Changes'
                : isPt
                ? 'Criar Empréstimo'
                : 'Create Loan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
