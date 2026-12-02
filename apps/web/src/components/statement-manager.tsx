'use client';

import React, { useMemo, useState } from 'react';
import type { AccountResponse, StatementEntry } from '@nyx/contracts';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CloseIcon,
  PrinterIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldCheckIcon,
} from './icons';
import { useI18n } from '../lib/i18n';
import { usePrivacy } from '../lib/privacy';
import { describeError } from '../lib/api';
import { useStatement } from '../lib/queries';
import { AccountSelect } from './account-select';

interface StatementManagerProps {
  accounts: AccountResponse[];
}

type PeriodFilter = 'all' | '7d' | '30d' | 'month';
type FlowFilter = 'all' | 'inflow' | 'outflow';

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function periodStart(period: PeriodFilter): string | null {
  const now = new Date();
  if (period === '7d') return isoDay(new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000));
  if (period === '30d') return isoDay(new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000));
  if (period === 'month') {
    return isoDay(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
  }
  return null;
}

/**
 * Account statement read from the ledger, newest first, with the balance after each entry.
 */
export function StatementManager({ accounts }: StatementManagerProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { hideSensitiveData } = usePrivacy();

  const [chosenAccountId, setChosenAccountId] = useState('');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<StatementEntry | null>(null);

  // Falls back to the first account until one is chosen, or when the chosen one disappears.
  const selectedAccountId = accounts.some(account => account.id === chosenAccountId)
    ? chosenAccountId
    : (accounts[0]?.id ?? '');

  const statement = useStatement(selectedAccountId, {
    from: periodStart(periodFilter),
    direction: flowFilter === 'all' ? null : flowFilter === 'inflow' ? 'credit' : 'debit',
  });
  const pages = statement.data?.pages;
  const page = pages?.[pages.length - 1] ?? null;
  const items = useMemo(() => pages?.flatMap(item => item.items) ?? [], [pages]);
  const loading = statement.isFetching;
  const error = statement.isError ? describeError(statement.error, t.statement.loadFailed) : null;

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter(
      item =>
        item.description.toLowerCase().includes(query) ||
        (item.counterparty?.name.toLowerCase().includes(query) ?? false) ||
        item.transactionId.toLowerCase().includes(query),
    );
  }, [items, searchQuery]);

  const filterButton = (active: boolean, tone: 'neutral' | 'in' | 'out' = 'neutral'): string =>
    `px-2.5 py-1 rounded-lg text-[11px] font-mono transition shrink-0 ${
      active
        ? tone === 'in'
          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-medium'
          : tone === 'out'
            ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40 font-medium'
            : 'bg-nyx-highlight/20 text-nyx-highlight border border-nyx-highlight/40 font-medium'
        : 'text-nyx-muted hover:text-nyx-text bg-nyx-sidebar border border-nyx-border'
    }`;

  const periods: Array<[PeriodFilter, string]> = [
    ['all', t.statement.allPeriods],
    ['7d', t.statement.last7Days],
    ['30d', t.statement.last30Days],
    ['month', t.statement.thisMonth],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ReceiptIcon size={20} className="text-nyx-highlight shrink-0" />
              <h2 className="text-sm font-semibold text-nyx-text">{t.statement.title}</h2>
            </div>
            <p className="text-xs text-nyx-muted mt-1">{t.statement.subtitle}</p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <label
              htmlFor="statement-account"
              className="text-xs text-nyx-muted font-mono whitespace-nowrap"
            >
              {t.statement.accountFilterLabel}
            </label>
            <AccountSelect
              id="statement-account"
              value={selectedAccountId}
              onChange={setChosenAccountId}
              accounts={accounts}
              size="sm"
              className="w-full sm:w-auto sm:min-w-[280px]"
            />
          </div>
        </div>

        {page && (
          <div className="flex items-baseline justify-between pt-1">
            <span className="text-xs text-nyx-muted">{t.statement.currentBalance}</span>
            <span className="text-lg font-semibold font-sans tabular-nums text-nyx-text">
              {hideSensitiveData ? (
                <span className="tracking-widest text-nyx-muted select-none">••••••</span>
              ) : (
                formatMoney(page.balance, page.currency)
              )}
            </span>
          </div>
        )}

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-nyx-border/60">
          <div className="relative flex-1 max-w-sm">
            <SearchIcon size={14} className="absolute left-3 top-2.5 text-nyx-muted" />
            <label htmlFor="statement-search" className="sr-only">
              {t.statement.searchPlaceholder}
            </label>
            <input
              id="statement-search"
              type="text"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder={t.statement.searchPlaceholder}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:border-nyx-highlight focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t.statement.periodFilterLabel}
            >
              <span className="text-xs text-nyx-muted font-mono shrink-0 mr-1">
                {t.statement.periodFilterLabel}
              </span>
              {periods.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={periodFilter === value}
                  onClick={() => setPeriodFilter(value)}
                  className={filterButton(periodFilter === value)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={t.statement.flowFilterLabel}
            >
              <span className="text-xs text-nyx-muted font-mono shrink-0 mr-1">
                {t.statement.flowFilterLabel}
              </span>
              <button
                type="button"
                aria-pressed={flowFilter === 'all'}
                onClick={() => setFlowFilter('all')}
                className={filterButton(flowFilter === 'all')}
              >
                {t.statement.allTypes}
              </button>
              <button
                type="button"
                aria-pressed={flowFilter === 'inflow'}
                onClick={() => setFlowFilter('inflow')}
                className={filterButton(flowFilter === 'inflow', 'in')}
              >
                {t.statement.inflow}
              </button>
              <button
                type="button"
                aria-pressed={flowFilter === 'outflow'}
                onClick={() => setFlowFilter('outflow')}
                className={filterButton(flowFilter === 'outflow', 'out')}
              >
                {t.statement.outflow}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between px-1 text-xs text-nyx-muted font-mono">
        <span>{t.statement.showingTransactions(visibleItems.length)}</span>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg border text-xs bg-[#2d1622] border-[#5e223f] text-[#f87171]"
        >
          {error}
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex flex-col gap-2.5 animate-pulse" aria-busy="true">
          {[1, 2, 3, 4].map(placeholder => (
            <div
              key={placeholder}
              className="h-16 rounded-xl bg-nyx-card border border-nyx-border"
            />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="p-12 rounded-xl bg-nyx-card border border-nyx-border text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2">
          <ReceiptIcon size={24} className="text-nyx-muted opacity-40" />
          <span>{t.statement.emptyResults}</span>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {visibleItems.map(entry => {
            const isInflow = entry.direction === 'credit';
            return (
              <li
                key={entry.id}
                className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-nyx-highlight/30 transition group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      isInflow
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                        : 'bg-nyx-sidebar border-nyx-border text-nyx-muted group-hover:text-nyx-text'
                    }`}
                    aria-hidden="true"
                  >
                    {isInflow ? <ArrowDownLeftIcon size={18} /> : <ArrowUpRightIcon size={18} />}
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-nyx-text truncate flex items-center gap-2">
                      <span>{t.statement.kinds[entry.kind]}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-nyx-sidebar border border-nyx-border text-nyx-muted">
                        {isInflow ? t.statement.receivedBadge : t.statement.sentBadge}
                      </span>
                    </div>
                    <div className="text-[11px] text-nyx-muted mt-0.5 truncate">
                      {entry.counterparty
                        ? `${isInflow ? t.statement.fromPrefix : t.statement.toPrefix}${entry.counterparty.name}${
                            entry.counterparty.accountNumber
                              ? ` · ${entry.counterparty.accountNumber}`
                              : ''
                          }`
                        : entry.description}
                    </div>
                    <div className="text-[11px] text-nyx-muted font-mono mt-0.5">
                      {new Date(entry.postedAt).toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-nyx-border/40">
                  <div className="text-left sm:text-right">
                    <div
                      className={`text-sm font-semibold font-sans tabular-nums ${
                        hideSensitiveData
                          ? 'text-nyx-muted tracking-widest select-none'
                          : isInflow
                            ? 'text-emerald-400'
                            : 'text-nyx-text'
                      }`}
                    >
                      {hideSensitiveData ? (
                        '••••••'
                      ) : (
                        <>
                          {isInflow ? '+' : '-'}
                          {formatMoney(entry.amount, entry.currency)}
                        </>
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-nyx-muted mt-0.5">
                      {t.statement.balanceAfter}:{' '}
                      {hideSensitiveData
                        ? '••••••'
                        : formatMoney(entry.balanceAfter, entry.currency)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    className="text-xs font-medium text-nyx-highlight hover:text-white transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <ReceiptIcon size={13} />
                    <span>{t.statement.viewReceipt}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {statement.hasNextPage && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void statement.fetchNextPage()}
          className="self-center px-4 py-2 rounded-lg bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-xs font-medium text-nyx-text transition disabled:opacity-50"
        >
          {statement.isFetchingNextPage ? t.statement.loading : t.statement.loadMore}
        </button>
      )}

      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in"
          onClick={() => setSelectedEntry(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-title"
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-[#121222] border border-nyx-border shadow-2xl p-6 flex flex-col gap-5 text-nyx-text max-h-[90vh] overflow-y-auto"
            onClick={event => event.stopPropagation()}
            id="printable-receipt"
          >
            <div className="flex items-start justify-between pb-4 border-b border-nyx-border/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-nyx-card border border-nyx-border flex items-center justify-center text-nyx-highlight font-mono font-bold text-base">
                  N
                </div>
                <div>
                  <h3
                    id="receipt-title"
                    className="text-sm font-bold tracking-wider text-nyx-text uppercase font-mono"
                  >
                    {t.statement.kinds[selectedEntry.kind]}
                  </h3>
                  <p className="text-[11px] text-nyx-muted font-mono">
                    {t.statement.receiptSubtitle}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="p-1 rounded-lg text-nyx-muted hover:text-nyx-text transition print:hidden"
                aria-label={t.statement.close}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-nyx-card border border-nyx-border text-center flex flex-col items-center justify-center gap-1">
              <span className="text-[11px] text-nyx-muted uppercase font-mono tracking-wider">
                {t.statement.amount}
              </span>
              <div className="text-3xl font-bold text-nyx-text font-sans tabular-nums">
                {hideSensitiveData ? (
                  <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                ) : (
                  <>
                    {selectedEntry.direction === 'credit' ? '+' : '-'}
                    {formatMoney(selectedEntry.amount, selectedEntry.currency)}
                  </>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20 font-mono mt-1">
                <CheckIcon size={13} />
                <span>{t.statement.postedInLedger}</span>
              </div>
            </div>

            <dl className="p-4 rounded-xl bg-nyx-sidebar/60 border border-nyx-border/70 flex flex-col gap-3 text-xs font-mono">
              <div className="flex justify-between gap-4 pb-2 border-b border-nyx-border/40">
                <dt className="text-nyx-muted">{t.statement.date}</dt>
                <dd className="text-nyx-text font-medium text-right">
                  {new Date(selectedEntry.postedAt).toLocaleString()}
                </dd>
              </div>
              {selectedEntry.counterparty && (
                <div className="flex justify-between gap-4 pb-2 border-b border-nyx-border/40">
                  <dt className="text-nyx-muted">{t.statement.counterparty}</dt>
                  <dd className="text-nyx-text font-medium text-right">
                    {selectedEntry.counterparty.name}
                    {selectedEntry.counterparty.accountNumber
                      ? ` · ${selectedEntry.counterparty.accountNumber}`
                      : ''}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4 pb-2 border-b border-nyx-border/40">
                <dt className="text-nyx-muted">{t.statement.description}</dt>
                <dd className="text-nyx-text font-medium text-right">
                  {selectedEntry.description}
                </dd>
              </div>
              <div className="flex justify-between gap-4 pb-2 border-b border-nyx-border/40">
                <dt className="text-nyx-muted">{t.statement.balanceAfter}</dt>
                <dd className="text-nyx-text font-medium text-right">
                  {hideSensitiveData
                    ? '••••••'
                    : formatMoney(selectedEntry.balanceAfter, selectedEntry.currency)}
                </dd>
              </div>
              <div className="flex flex-col gap-1 pt-1">
                <dt className="text-nyx-muted flex items-center gap-1">
                  <ShieldCheckIcon size={14} className="text-emerald-400" />
                  {t.statement.digitalAuth}
                </dt>
                <dd className="text-[10px] text-nyx-muted break-all bg-nyx-background/60 p-2 rounded border border-nyx-border/50">
                  {selectedEntry.transactionId.toUpperCase()}
                </dd>
              </div>
            </dl>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-nyx-border/60 print:hidden">
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-nyx-text transition active:scale-95"
              >
                {t.statement.close}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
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
