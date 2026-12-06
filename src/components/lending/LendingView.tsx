import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  HandCoins,
  Plus,
  Search,
  Pencil,
  Trash2,
  Wallet,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { useBusiness } from '../../context/BusinessContext';
import { Loan, LoanStatus } from '../../types';
import {
  formatMoneyCompact,
  getDaysUntilDue,
  getLoanInterestBreakdown,
  getTodayDateString,
  roundMoney,
} from '../../utils/loanMath';
import { LoanModal } from './LoanModal';
import { LoanRepaymentModal } from './LoanRepaymentModal';

type FilterTab = 'all' | LoanStatus;

export const LendingView: React.FC = () => {
  const {
    loans,
    overdueLoansCount,
    dueSoonLoansCount,
    profile,
    permissions,
    language,
    deleteLoan,
  } = useBusiness();

  const isPt = language === 'pt';
  const canManageLoans = Boolean(permissions.canManageLoans);
  const currency = profile.currency || 'MT';
  const todayKey = getTodayDateString();

  const [statusFilter, setStatusFilter] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(8);

  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [repayingLoan, setRepayingLoan] = useState<Loan | null>(null);
  const [loanToDelete, setLoanToDelete] = useState<Loan | null>(null);
  const [restoreAccountsOnDelete, setRestoreAccountsOnDelete] = useState(false);

  const listContainerRef = useRef<HTMLDivElement | null>(null);

  // Dynamically size page rows so the list fits the viewport without vertical scrollbars
  useEffect(() => {
    const el = listContainerRef.current;
    if (!el) return;

    const recalc = () => {
      const rect = el.getBoundingClientRect();
      const isDesktop = window.innerWidth >= 768;
      const headerHeight = isDesktop ? 34 : 0;
      const rowHeight = isDesktop ? 48 : 58;
      const available = Math.max(0, rect.height - headerHeight - 4);
      const fit = Math.max(2, Math.floor(available / rowHeight));
      setItemsPerPage(fit);
    };

    recalc();
    const observer = new ResizeObserver(recalc);
    observer.observe(el);
    window.addEventListener('resize', recalc);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', recalc);
    };
  }, []);

  const counts = useMemo(() => {
    let active = 0;
    let dueSoon = 0;
    let overdue = 0;
    let paid = 0;
    let activePrincipal = 0;
    let earnedInterest = 0;
    let pendingInterest = 0;
    let totalRepaid = 0;
    let totalBalance = 0;

    for (const l of loans) {
      totalRepaid += l.amountPaid;
      const ib = getLoanInterestBreakdown(l);
      earnedInterest += ib.earnedInterest;
      pendingInterest += ib.pendingInterest;
      if (l.status === 'paid') {
        paid += 1;
      } else {
        activePrincipal += l.principal;
        totalBalance += l.balance;
        if (l.status === 'overdue') overdue += 1;
        else if (l.status === 'due_soon') dueSoon += 1;
        else active += 1;
      }
    }

    return {
      all: loans.length,
      active,
      due_soon: dueSoon,
      overdue,
      paid,
      activePrincipal: roundMoney(activePrincipal),
      earnedInterest: roundMoney(earnedInterest),
      pendingInterest: roundMoney(pendingInterest),
      totalRepaid: roundMoney(totalRepaid),
      totalBalance: roundMoney(totalBalance),
    };
  }, [loans]);

  const filteredLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const statusPriority: Record<LoanStatus, number> = {
      overdue: 0,
      due_soon: 1,
      active: 2,
      paid: 3,
    };

    return loans
      .filter((l) => {
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (!q) return true;
        return (
          l.borrowerName.toLowerCase().includes(q) ||
          l.loanNumber.toLowerCase().includes(q) ||
          (l.borrowerPhone || '').toLowerCase().includes(q) ||
          (l.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const pDiff = statusPriority[a.status] - statusPriority[b.status];
        if (pDiff !== 0) return pDiff;
        if (a.status !== 'paid') return a.dueDate.localeCompare(b.dueDate);
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [loans, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLoans.length / itemsPerPage));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const visibleLoans = useMemo(() => {
    const start = (safePage - 1) * itemsPerPage;
    return filteredLoans.slice(start, start + itemsPerPage);
  }, [filteredLoans, safePage, itemsPerPage]);

  const renderDueText = (loan: Loan) => {
    if (loan.status === 'paid') {
      return { text: isPt ? 'Liquidado' : 'Settled', cls: 'text-emerald-600' };
    }
    const days = getDaysUntilDue(loan.dueDate, todayKey);
    if (days < 0) {
      return {
        text: isPt ? `${Math.abs(days)}d atraso` : `${Math.abs(days)}d late`,
        cls: 'text-rose-600 font-semibold',
      };
    }
    if (days === 0) {
      return {
        text: isPt ? 'Vence hoje' : 'Due today',
        cls: 'text-amber-600 font-semibold',
      };
    }
    if (days <= 3) {
      return {
        text: isPt ? `${days}d rest.` : `${days}d left`,
        cls: 'text-amber-600 font-medium',
      };
    }
    return {
      text: isPt ? `${days}d rest.` : `${days}d left`,
      cls: 'text-slate-400',
    };
  };

  const renderStatusText = (status: LoanStatus) => {
    if (status === 'overdue') {
      return { label: isPt ? 'Atrasado' : 'Overdue', cls: 'text-rose-600 font-semibold' };
    }
    if (status === 'due_soon') {
      return { label: isPt ? 'A Vencer' : 'Due Soon', cls: 'text-amber-600 font-semibold' };
    }
    if (status === 'paid') {
      return { label: isPt ? 'Pago' : 'Paid', cls: 'text-emerald-600 font-semibold' };
    }
    return { label: isPt ? 'Ativo' : 'Active', cls: 'text-indigo-600 font-semibold' };
  };

  const filterTabs: { id: FilterTab; label: string; count: number; accent?: string }[] = [
    { id: 'all', label: isPt ? 'Todos' : 'All', count: counts.all },
    { id: 'active', label: isPt ? 'Ativos' : 'Active', count: counts.active },
    {
      id: 'due_soon',
      label: isPt ? 'A Vencer' : 'Due Soon',
      count: counts.due_soon,
      accent: counts.due_soon > 0 ? 'text-amber-600' : undefined,
    },
    {
      id: 'overdue',
      label: isPt ? 'Atraso' : 'Overdue',
      count: counts.overdue,
      accent: counts.overdue > 0 ? 'text-rose-600' : undefined,
    },
    { id: 'paid', label: isPt ? 'Pagos' : 'Paid', count: counts.paid },
  ];

  const loanHasLinkedAccount = (l: Loan | null) =>
    Boolean(l && (l.accountId || (l.payments || []).some((p) => Boolean(p.accountId))));

  const handleOpenDelete = (loan: Loan) => {
    setLoanToDelete(loan);
    setRestoreAccountsOnDelete(false);
  };

  const handleConfirmDelete = () => {
    if (!loanToDelete) return;
    deleteLoan(loanToDelete.id, restoreAccountsOnDelete);
    setLoanToDelete(null);
  };

  const startIdx = filteredLoans.length === 0 ? 0 : (safePage - 1) * itemsPerPage + 1;
  const endIdx = Math.min(filteredLoans.length, safePage * itemsPerPage);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2 sm:gap-3 overflow-hidden">
      {/* Compact Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
            {isPt ? 'Empréstimos' : 'Loans'}
          </h1>
          {(overdueLoansCount > 0 || dueSoonLoansCount > 0) && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] tabular-nums whitespace-nowrap">
              <span className="text-slate-300">·</span>
              {overdueLoansCount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('overdue')}
                  className="text-rose-600 font-semibold hover:underline cursor-pointer"
                >
                  {overdueLoansCount} {isPt ? 'atrasado(s)' : 'overdue'}
                </button>
              )}
              {overdueLoansCount > 0 && dueSoonLoansCount > 0 && (
                <span className="text-slate-300">·</span>
              )}
              {dueSoonLoansCount > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('due_soon')}
                  className="text-amber-600 font-semibold hover:underline cursor-pointer"
                >
                  {dueSoonLoansCount} {isPt ? 'a vencer' : 'due soon'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-1 sm:flex-initial justify-end min-w-0">
          <div className="relative flex-1 sm:w-52 max-w-xs min-w-[110px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isPt ? 'Pesquisar...' : 'Search borrower...'}
              className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 text-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {canManageLoans && (
            <button
              type="button"
              onClick={() => {
                setEditingLoan(null);
                setIsLoanModalOpen(true);
              }}
              className="h-8 px-2.5 sm:px-3.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isPt ? 'Novo' : 'New Loan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Single-Surface Card */}
      <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden shadow-2xs">
        {/* Compact 4-Metric KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-slate-200 shrink-0 bg-slate-50/70">
          <div className="px-3 py-2 border-r border-b sm:border-b-0 border-slate-200/80 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              {isPt ? 'Emprestado' : 'Active Lent'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums truncate mt-0.5">
              {formatMoneyCompact(counts.activePrincipal, currency)}
            </div>
          </div>
          <div className="px-3 py-2 sm:border-r border-b sm:border-b-0 border-slate-200/80 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              {isPt ? 'Juro Ganho' : 'Interest Earned'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-emerald-700 tabular-nums truncate mt-0.5">
              {formatMoneyCompact(counts.earnedInterest, currency)}
            </div>
            {counts.pendingInterest > 0 && (
              <div className="text-[10px] text-indigo-600 tabular-nums truncate">
                +{formatMoneyCompact(counts.pendingInterest, currency)} {isPt ? 'pendente' : 'pending'}
              </div>
            )}
          </div>
          <div className="px-3 py-2 border-r border-slate-200/80 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              {isPt ? 'Recuperado' : 'Total Repaid'}
            </div>
            <div className="text-xs sm:text-sm font-bold text-emerald-700 tabular-nums truncate mt-0.5">
              {formatMoneyCompact(counts.totalRepaid, currency)}
            </div>
          </div>
          <div className="px-3 py-2 min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">
              {isPt ? 'Saldo Pendente' : 'Balance Due'}
            </div>
            <div
              className={`text-xs sm:text-sm font-bold tabular-nums truncate mt-0.5 ${
                counts.overdue > 0 ? 'text-rose-700' : 'text-slate-900'
              }`}
            >
              {formatMoneyCompact(counts.totalBalance, currency)}
            </div>
          </div>
        </div>

        {/* Filter Tabs Row */}
        <div className="grid grid-cols-5 sm:flex sm:items-center gap-0.5 sm:gap-1 px-1.5 sm:px-3 border-b border-slate-200 shrink-0 bg-white">
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`relative py-2 px-1 sm:px-2.5 text-[10px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate text-center ${
                  active
                    ? 'text-indigo-700'
                    : tab.accent || 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>{tab.label}</span>
                <span className="ml-1 text-[9px] sm:text-[10px] tabular-nums opacity-75">
                  {tab.count}
                </span>
                {active && (
                  <span className="absolute bottom-0 left-1 right-1 sm:left-2 sm:right-2 h-0.5 bg-indigo-600 rounded-full" />
                )}
              </button>
            );
          })}
        </div>

        {/* Zero-Scroll Responsive List / Table Area */}
        <div ref={listContainerRef} className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {filteredLoans.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <HandCoins className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-xs font-semibold text-slate-700">
                {loans.length === 0
                  ? isPt
                    ? 'Sem empréstimos registados'
                    : 'No loans recorded yet'
                  : isPt
                  ? 'Nenhum resultado encontrado'
                  : 'No matching loans'}
              </p>
              {loans.length === 0 && canManageLoans && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingLoan(null);
                    setIsLoanModalOpen(true);
                  }}
                  className="mt-2.5 h-8 px-3.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isPt ? 'Registar Empréstimo' : 'Add First Loan'}</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table (md+) */}
              <div className="hidden md:block w-full overflow-hidden">
                <table className="w-full table-fixed border-collapse text-left">
                  <thead>
                    <tr className="h-[34px] border-b border-slate-200 bg-slate-50/60 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <th className="px-3 w-[21%]">{isPt ? 'Mutuário' : 'Borrower'}</th>
                      <th className="px-2 w-[11%] text-right">{isPt ? 'Principal' : 'Principal'}</th>
                      <th className="px-2 w-[12%] text-right">{isPt ? 'Juro' : 'Interest'}</th>
                      <th className="px-2 w-[10%] text-right">{isPt ? 'Total' : 'Total Due'}</th>
                      <th className="px-2 w-[10%] text-right">{isPt ? 'Pago' : 'Repaid'}</th>
                      <th className="px-2 w-[11%] text-right">{isPt ? 'Saldo' : 'Balance'}</th>
                      <th className="px-2 w-[10%]">{isPt ? 'Vence' : 'Due'}</th>
                      <th className="px-2 w-[7%]">{isPt ? 'Estado' : 'Status'}</th>
                      <th className="px-3 w-[8%] text-right">{isPt ? 'Ações' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleLoans.map((loan) => {
                      const due = renderDueText(loan);
                      const st = renderStatusText(loan.status);
                      const ib = getLoanInterestBreakdown(loan);
                      const rateMeta =
                        loan.interestType === 'monthly'
                          ? `${loan.interestRate}%/m × ${loan.termMonths || 1}`
                          : `${loan.interestRate}%`;
                      const rowBg =
                        loan.status === 'overdue'
                          ? 'bg-rose-50/35 hover:bg-rose-50/60'
                          : loan.status === 'due_soon'
                          ? 'bg-amber-50/30 hover:bg-amber-50/55'
                          : 'hover:bg-slate-50/80';
                      const subMeta = [loan.loanNumber, loan.borrowerPhone, loan.notes]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <tr key={loan.id} className={`h-[48px] transition-colors ${rowBg}`}>
                          <td className="px-3 min-w-0">
                            <div className="font-semibold text-slate-900 truncate">
                              {loan.borrowerName}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate tabular-nums">
                              {subMeta}
                            </div>
                          </td>
                          <td className="px-2 text-right tabular-nums">
                            <div className="text-slate-800 font-medium truncate">
                              {formatMoneyCompact(loan.principal, currency)}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {rateMeta}
                            </div>
                          </td>
                          <td className="px-2 text-right tabular-nums">
                            <div
                              className={`font-semibold truncate ${
                                loan.status === 'paid' ? 'text-emerald-700' : 'text-indigo-700'
                              }`}
                            >
                              +{formatMoneyCompact(ib.totalInterest, currency)}
                            </div>
                            <div
                              className={`text-[10px] truncate ${
                                ib.earnedInterest > 0 ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                            >
                              {loan.status === 'paid'
                                ? isPt
                                  ? 'Ganho'
                                  : 'Earned'
                                : ib.earnedInterest > 0
                                ? `${formatMoneyCompact(ib.earnedInterest, currency)} ${isPt ? 'ganho' : 'earned'}`
                                : isPt
                                ? 'Pendente'
                                : 'Pending'}
                            </div>
                          </td>
                          <td className="px-2 text-right font-medium text-slate-900 tabular-nums truncate">
                            {formatMoneyCompact(loan.totalDue, currency)}
                          </td>
                          <td className="px-2 text-right text-emerald-700 font-medium tabular-nums truncate">
                            {formatMoneyCompact(loan.amountPaid, currency)}
                          </td>
                          <td
                            className={`px-2 text-right font-bold tabular-nums truncate ${
                              loan.balance > 0
                                ? loan.status === 'overdue'
                                  ? 'text-rose-700'
                                  : 'text-slate-900'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatMoneyCompact(loan.balance, currency)}
                          </td>
                          <td className="px-2 tabular-nums">
                            <div className="text-[11px] text-slate-700 truncate">
                              {loan.dueDate}
                            </div>
                            <div className={`text-[10px] truncate ${due.cls}`}>{due.text}</div>
                          </td>
                          <td className={`px-2 text-[11px] whitespace-nowrap ${st.cls}`}>
                            {st.label}
                          </td>
                          <td className="px-3">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setRepayingLoan(loan)}
                                className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
                                title={
                                  canManageLoans
                                    ? isPt
                                      ? 'Pagamentos'
                                      : 'Repayments'
                                    : isPt
                                    ? 'Ver histórico'
                                    : 'View history'
                                }
                                aria-label={isPt ? 'Pagamentos' : 'Repayments'}
                              >
                                <Wallet className="w-3.5 h-3.5" />
                              </button>
                              {canManageLoans && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingLoan(loan);
                                      setIsLoanModalOpen(true);
                                    }}
                                    className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-md cursor-pointer"
                                    title={isPt ? 'Editar' : 'Edit'}
                                    aria-label={isPt ? 'Editar' : 'Edit'}
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenDelete(loan)}
                                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                    title={isPt ? 'Eliminar' : 'Delete'}
                                    aria-label={isPt ? 'Eliminar' : 'Delete'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Compact Rows (< md) */}
              <div className="md:hidden divide-y divide-slate-100 overflow-hidden">
                {visibleLoans.map((loan) => {
                  const due = renderDueText(loan);
                  const st = renderStatusText(loan.status);
                  const ib = getLoanInterestBreakdown(loan);
                  const rowBg =
                    loan.status === 'overdue'
                      ? 'bg-rose-50/35'
                      : loan.status === 'due_soon'
                      ? 'bg-amber-50/30'
                      : 'bg-white';

                  return (
                    <div
                      key={loan.id}
                      className={`h-[58px] px-3 flex items-center justify-between gap-2 ${rowBg}`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {loan.borrowerName}
                          </span>
                          <span className="text-slate-300 text-[10px]">·</span>
                          <span className={`text-[10px] shrink-0 ${st.cls}`}>{st.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 truncate tabular-nums mt-0.5">
                          <span className={ib.earnedInterest > 0 ? 'text-emerald-700 font-medium' : 'text-indigo-600 font-medium'}>
                            {loan.status === 'paid'
                              ? `+${formatMoneyCompact(ib.totalInterest, currency)} ${isPt ? 'ganho' : 'earned'}`
                              : ib.earnedInterest > 0
                              ? `${formatMoneyCompact(ib.earnedInterest, currency)}/${formatMoneyCompact(ib.totalInterest, currency)} ${isPt ? 'juro' : 'int'}`
                              : `+${formatMoneyCompact(ib.totalInterest, currency)} ${isPt ? 'juro' : 'int'}`}
                          </span>{' '}
                          · {loan.dueDate} <span className={due.cls}>({due.text})</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right tabular-nums mr-0.5">
                          <div
                            className={`text-xs font-bold ${
                              loan.balance > 0
                                ? loan.status === 'overdue'
                                  ? 'text-rose-700'
                                  : 'text-slate-900'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatMoneyCompact(loan.balance, currency)}
                          </div>
                          <div className="text-[9px] text-slate-400">
                            {isPt ? 'de' : 'of'} {formatMoneyCompact(loan.totalDue, currency)}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setRepayingLoan(loan)}
                          className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
                          aria-label={isPt ? 'Pagamentos' : 'Repayments'}
                        >
                          <Wallet className="w-3.5 h-3.5" />
                        </button>
                        {canManageLoans && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLoan(loan);
                                setIsLoanModalOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-md cursor-pointer"
                              aria-label={isPt ? 'Editar' : 'Edit'}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDelete(loan)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                              aria-label={isPt ? 'Eliminar' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Compact Pagination Footer */}
        {filteredLoans.length > 0 && (
          <div className="flex items-center justify-between px-3 py-1.5 border-t border-slate-200 bg-slate-50/70 text-[11px] text-slate-500 shrink-0 tabular-nums">
            <span>
              {startIdx}–{endIdx} {isPt ? 'de' : 'of'} {filteredLoans.length}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-6 px-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer inline-flex items-center"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-semibold text-slate-700">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-6 px-1.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer inline-flex items-center"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Loan Modal */}
      {canManageLoans && (
        <LoanModal
          isOpen={isLoanModalOpen}
          onClose={() => {
            setIsLoanModalOpen(false);
            setEditingLoan(null);
          }}
          loanToEdit={editingLoan}
        />
      )}

      {/* Repayments Modal */}
      <LoanRepaymentModal
        loan={repayingLoan}
        onClose={() => setRepayingLoan(null)}
      />

      {/* In-app Delete Confirmation Modal */}
      {loanToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="fixed inset-0" onClick={() => setLoanToDelete(null)} />
          <div className="relative z-10 w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isPt ? 'Eliminar empréstimo?' : 'Delete loan?'}
            </h3>
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{loanToDelete.borrowerName}</span> ·{' '}
              <span className="tabular-nums">{loanToDelete.loanNumber}</span> ·{' '}
              <span className="tabular-nums">
                {formatMoneyCompact(loanToDelete.totalDue, currency)}
              </span>
            </p>

            {loanHasLinkedAccount(loanToDelete) && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={restoreAccountsOnDelete}
                  onChange={(e) => setRestoreAccountsOnDelete(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  {isPt
                    ? 'Reverter saldo nas contas associadas'
                    : 'Reverse linked account balances'}
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLoanToDelete(null)}
                className="h-8 px-3 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {isPt ? 'Cancelar' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-8 px-3.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
              >
                {isPt ? 'Eliminar' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
