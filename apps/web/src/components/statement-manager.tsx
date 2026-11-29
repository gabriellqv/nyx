'use client';

import React, { useState, useMemo } from 'react';
import type { AccountResponse, TransferResponse } from '@nyx/contracts';
import {
  ReceiptIcon,
  SearchIcon,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  PrinterIcon,
  CloseIcon,
  CheckIcon,
  ShieldCheckIcon,
} from './icons';
import { useI18n } from '../lib/i18n';

interface StatementManagerProps {
  accounts: AccountResponse[];
  transfers: TransferResponse[];
}

export function StatementManager({
  accounts = [],
  transfers = [],
}: StatementManagerProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();

  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id ?? 'all');
  const [periodFilter, setPeriodFilter] = useState<'all' | '7d' | '30d' | 'month'>('all');
  const [flowFilter, setFlowFilter] = useState<'all' | 'inflow' | 'outflow'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Transaction for Receipt Modal
  const [selectedTx, setSelectedTx] = useState<TransferResponse | null>(null);

  // Filtered transactions calculation
  const filteredTransfers = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(startOfToday.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(startOfToday.getTime() - 30 * 24 * 60 * 60 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    return (transfers ?? []).filter(tx => {
      // 1. Account filter
      if (selectedAccountId !== 'all') {
        const involvesAccount =
          tx.sourceAccountId === selectedAccountId || tx.destinationAccountId === selectedAccountId;
        if (!involvesAccount) return false;
      }

      // 2. Period filter
      const txDate = new Date(tx.createdAt);
      if (periodFilter === '7d' && txDate < sevenDaysAgo) return false;
      if (periodFilter === '30d' && txDate < thirtyDaysAgo) return false;
      if (periodFilter === 'month' && txDate < startOfMonth) return false;

      // 3. Flow filter
      const primaryAccount =
        selectedAccountId !== 'all' ? selectedAccountId : (accounts[0]?.id ?? '');
      const isInflow = tx.destinationAccountId === primaryAccount;
      if (flowFilter === 'inflow' && !isInflow) return false;
      if (flowFilter === 'outflow' && isInflow) return false;

      // 4. Search text
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const desc = (tx.description ?? '').toLowerCase();
        const id = tx.id.toLowerCase();
        const src = tx.sourceAccountId.toLowerCase();
        const dst = tx.destinationAccountId.toLowerCase();
        return (
          desc.includes(query) || id.includes(query) || src.includes(query) || dst.includes(query)
        );
      }

      return true;
    });
  }, [transfers, selectedAccountId, periodFilter, flowFilter, searchQuery, accounts]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header and Filter Toolbar */}
      <div className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center text-nyx-highlight">
              <ReceiptIcon size={20} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-nyx-text">{t.statement.title}</h2>
              <p className="text-xs text-nyx-muted mt-0.5">{t.statement.subtitle}</p>
            </div>
          </div>

          {/* Account Filter */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-nyx-muted font-mono whitespace-nowrap">
              {t.statement.accountFilterLabel}
            </span>
            <select
              value={selectedAccountId}
              onChange={e => setSelectedAccountId(e.target.value)}
              className="h-8 px-2.5 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text font-mono focus:border-nyx-highlight focus:outline-none"
            >
              <option value="all">{t.statement.allAccountsOption}</option>
              {accounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.accountNumber} ({formatMoney(acc.balance, acc.currency)})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-nyx-border/60">
          {/* Search Box */}
          <div className="relative">
            <SearchIcon size={14} className="absolute left-3 top-2.5 text-nyx-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t.statement.searchPlaceholder}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:border-nyx-highlight focus:outline-none"
            />
          </div>

          {/* Period Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="text-xs text-nyx-muted font-mono shrink-0 mr-1">
              {t.statement.periodFilterLabel}
            </span>
            <button
              type="button"
              onClick={() => setPeriodFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition shrink-0 ${
                periodFilter === 'all'
                  ? 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.allPeriods}
            </button>
            <button
              type="button"
              onClick={() => setPeriodFilter('7d')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition shrink-0 ${
                periodFilter === '7d'
                  ? 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.last7Days}
            </button>
            <button
              type="button"
              onClick={() => setPeriodFilter('30d')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition shrink-0 ${
                periodFilter === '30d'
                  ? 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.last30Days}
            </button>
            <button
              type="button"
              onClick={() => setPeriodFilter('month')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition shrink-0 ${
                periodFilter === 'month'
                  ? 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.thisMonth}
            </button>
          </div>

          {/* Flow Filter */}
          <div className="flex items-center gap-1.5 justify-start md:justify-end">
            <span className="text-xs text-nyx-muted font-mono shrink-0 mr-1">
              {t.statement.flowFilterLabel}
            </span>
            <button
              type="button"
              onClick={() => setFlowFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition ${
                flowFilter === 'all'
                  ? 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.allTypes}
            </button>
            <button
              type="button"
              onClick={() => setFlowFilter('inflow')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition ${
                flowFilter === 'inflow'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.inflow}
            </button>
            <button
              type="button"
              onClick={() => setFlowFilter('outflow')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition ${
                flowFilter === 'outflow'
                  ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 font-medium'
                  : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
              }`}
            >
              {t.statement.outflow}
            </button>
          </div>
        </div>
      </div>

      {/* Results Header and Counter */}
      <div className="flex items-center justify-between px-1 text-xs text-nyx-muted font-mono">
        <span>{t.statement.showingTransactions(filteredTransfers.length)}</span>
        <span>NYX Double-Entry Verified</span>
      </div>

      {/* Transactions List */}
      {filteredTransfers.length === 0 ? (
        <div className="p-12 rounded-xl bg-nyx-card border border-nyx-border text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2">
          <ReceiptIcon size={24} className="text-nyx-muted opacity-40" />
          <span>{t.statement.emptyResults}</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredTransfers.map(tr => {
            const primaryAcc =
              selectedAccountId !== 'all' ? selectedAccountId : (accounts[0]?.id ?? '');
            const isInflow = tr.destinationAccountId === primaryAcc;
            const srcAccount = accounts.find(a => a.id === tr.sourceAccountId);
            const dstAccount = accounts.find(a => a.id === tr.destinationAccountId);

            return (
              <div
                key={tr.id}
                className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-nyx-highlight/30 transition group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      isInflow
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                        : 'bg-nyx-sidebar border-nyx-border text-nyx-muted group-hover:text-nyx-text'
                    }`}
                  >
                    {isInflow ? <ArrowDownLeftIcon size={18} /> : <ArrowUpRightIcon size={18} />}
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-nyx-text truncate flex items-center gap-2">
                      <span>{tr.description || t.statement.atomicTransferFallback}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-nyx-sidebar border border-nyx-border text-nyx-muted">
                        {isInflow ? t.statement.receivedBadge : t.statement.sentBadge}
                      </span>
                    </div>

                    <div className="text-[11px] text-nyx-muted font-mono mt-0.5 truncate">
                      {new Date(tr.createdAt).toLocaleString()} •{' '}
                      {isInflow ? t.statement.fromPrefix : t.statement.toPrefix}
                      {isInflow
                        ? (srcAccount?.accountNumber ?? `${tr.sourceAccountId.slice(0, 8)}...`)
                        : (dstAccount?.accountNumber ??
                          `${tr.destinationAccountId.slice(0, 8)}...`)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-nyx-border/40">
                  <div className="text-left sm:text-right">
                    <div
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        isInflow ? 'text-emerald-400' : 'text-nyx-text'
                      }`}
                    >
                      {isInflow ? '+' : '-'}
                      {formatMoney(tr.amount, tr.currency)}
                    </div>
                    <div className="text-[10px] font-mono text-nyx-muted uppercase mt-0.5">
                      {tr.currency} •{' '}
                      {tr.status === 'reversed'
                        ? t.statement.reversedStatus
                        : t.statement.settledStatus}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedTx(tr)}
                    className="px-3 py-1.5 rounded-lg bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-xs font-medium text-nyx-text transition active:scale-95 flex items-center gap-1.5 shrink-0"
                  >
                    <ReceiptIcon size={13} />
                    <span>{t.statement.viewReceipt}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* OFFICIAL BANK RECEIPT MODAL */}
      {selectedTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in"
          onClick={() => setSelectedTx(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#121222] border border-nyx-border shadow-2xl p-6 flex flex-col gap-5 text-nyx-text max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
            id="printable-receipt"
          >
            {/* Bank Header */}
            <div className="flex items-start justify-between pb-4 border-b border-nyx-border/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-nyx-card border border-nyx-border flex items-center justify-center text-nyx-highlight font-mono font-bold text-base">
                  N
                </div>
                <div>
                  <h3 className="text-sm font-bold tracking-wider text-nyx-text uppercase font-mono">
                    NYX INSTITUTIONAL BANK
                  </h3>
                  <p className="text-[11px] text-nyx-muted font-mono">
                    {t.statement.receiptSubtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1 rounded-lg text-nyx-muted hover:text-nyx-text transition print:hidden"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* Receipt Main Value Banner */}
            <div className="p-4 rounded-xl bg-nyx-card border border-nyx-border text-center flex flex-col items-center justify-center gap-1">
              <span className="text-[11px] text-nyx-muted uppercase font-mono tracking-wider">
                {t.statement.amount}
              </span>
              <div className="text-3xl font-bold text-nyx-text font-mono tabular-nums">
                {formatMoney(selectedTx.amount, selectedTx.currency)}
              </div>
              {selectedTx.status === 'reversed' ? (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20 font-mono mt-1">
                  <span>{t.statement.reversedLedgerBadge}</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20 font-mono mt-1">
                  <CheckIcon size={13} />
                  <span>{t.statement.settledLedgerBadge}</span>
                </div>
              )}
            </div>

            {/* Transaction Data Table */}
            <div className="p-4 rounded-xl bg-nyx-sidebar/60 border border-nyx-border/70 flex flex-col gap-3 text-xs font-mono">
              <div className="flex justify-between pb-2 border-b border-nyx-border/40">
                <span className="text-nyx-muted">{t.statement.date}</span>
                <span className="text-nyx-text font-medium">
                  {new Date(selectedTx.createdAt).toLocaleString()}
                </span>
              </div>

              <div className="flex justify-between pb-2 border-b border-nyx-border/40">
                <span className="text-nyx-muted">{t.statement.originAccount}</span>
                <span className="text-nyx-text font-medium">{selectedTx.sourceAccountId}</span>
              </div>

              <div className="flex justify-between pb-2 border-b border-nyx-border/40">
                <span className="text-nyx-muted">{t.statement.destinationAccount}</span>
                <span className="text-nyx-text font-medium">{selectedTx.destinationAccountId}</span>
              </div>

              <div className="flex justify-between pb-2 border-b border-nyx-border/40">
                <span className="text-nyx-muted">{t.statement.channel}</span>
                <span className="text-nyx-text font-medium">
                  {t.statement.atomicSettlementChannel}
                </span>
              </div>

              <div className="flex justify-between pb-2 border-b border-nyx-border/40">
                <span className="text-nyx-muted">{t.statement.idempotency}</span>
                <span className="text-nyx-highlight font-medium">{selectedTx.idempotencyKey}</span>
              </div>

              <div className="flex flex-col gap-1 pt-1">
                <span className="text-nyx-muted flex items-center gap-1">
                  <ShieldCheckIcon size={14} className="text-emerald-400" />
                  {t.statement.digitalAuth}
                </span>
                <code className="text-[10px] text-nyx-muted break-all bg-nyx-background/60 p-2 rounded border border-nyx-border/50">
                  {selectedTx.id.toUpperCase()}
                </code>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-nyx-border/60 print:hidden">
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-nyx-text transition active:scale-95"
              >
                {t.statement.close}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-nyx-primary hover:bg-nyx-primary-hover text-white transition active:scale-95 flex items-center gap-1.5 shadow-lg shadow-nyx-primary/30"
              >
                <PrinterIcon size={14} />
                <span>{t.statement.printOrSavePdf}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
