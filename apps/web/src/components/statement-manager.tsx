'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { AccountResponse, StatementEntry } from '@nyx/contracts';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CloseIcon,
  PrinterIcon,
  ReceiptIcon,
  SearchIcon,
} from './icons';
import { useI18n } from '../lib/i18n';
import { usePrivacy } from '../lib/privacy';
import { describeError } from '../lib/api';
import { useStatement } from '../lib/queries';
import { AccountSelect } from './account-select';
import { NyxLogo } from './nyx-logo';

interface StatementManagerProps {
  accounts: AccountResponse[];
}

type PeriodFilter = 'all' | '7d' | '30d' | 'month';
const FLOW_FILTERS = ['all', 'inflow', 'outflow'] as const;
type FlowFilter = (typeof FLOW_FILTERS)[number];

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

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString([], {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Mobile-first account statement read from the ledger, newest first, with running balance and
 * receipt modal.
 */
export function StatementManager({ accounts }: StatementManagerProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { hideSensitiveData } = usePrivacy();

  const [chosenAccountId, setChosenAccountId] = useState('');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all');
  const [flowFilter, setFlowFilter] = useState<FlowFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<StatementEntry | null>(null);

  useEffect(() => {
    if (!selectedEntry) return;

    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelectedEntry(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPaddingRight;
    };
  }, [selectedEntry]);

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

  const periods: Array<[PeriodFilter, string]> = [
    ['all', t.statement.allPeriods],
    ['7d', t.statement.last7Days],
    ['30d', t.statement.last30Days],
    ['month', t.statement.thisMonth],
  ];

  const flowIndex = FLOW_FILTERS.indexOf(flowFilter);

  return (
    <div className="max-w-3xl mx-auto w-full flex flex-col gap-5">
      {/* Flat Mobile-First Header */}
      <div className="flex flex-col gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <ReceiptIcon size={22} className="text-nyx-highlight shrink-0" />
              <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                {t.statement.title}
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-nyx-muted mt-1">{t.statement.subtitle}</p>
          </div>

          {page && (
            <div className="hidden sm:flex flex-col items-end justify-end gap-0.5">
              <span className="text-xs text-nyx-muted">{t.statement.currentBalance}</span>
              <span className="text-xl font-semibold text-white font-sans tabular-nums">
                {hideSensitiveData ? (
                  <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                ) : (
                  formatMoney(page.balance, page.currency)
                )}
              </span>
            </div>
          )}
        </div>

        <AccountSelect
          id="statement-account"
          value={selectedAccountId}
          onChange={setChosenAccountId}
          accounts={accounts}
          aria-label={t.statement.accountFilterLabel}
          className="w-full"
        />
      </div>

      {/* Mobile-First Search & Filters */}
      <div className="flex flex-col gap-3">
        {/* Search Input */}
        <div className="relative">
          <SearchIcon
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nyx-muted pointer-events-none"
          />
          <label htmlFor="statement-search" className="sr-only">
            {t.statement.searchPlaceholder}
          </label>
          <input
            id="statement-search"
            type="text"
            value={searchQuery}
            onChange={event => setSearchQuery(event.target.value)}
            placeholder={t.statement.searchPlaceholder}
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#131426] border border-white/[0.08] text-sm text-white placeholder:text-nyx-muted/60 focus:border-nyx-highlight focus:outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-nyx-muted hover:text-white transition"
              aria-label={t.statement.close}
            >
              <CloseIcon size={14} />
            </button>
          )}
        </div>

        {/* Sliding Segmented Control for Flow */}
        <div
          className="relative grid grid-cols-3 p-1 rounded-2xl bg-[#141526] border border-white/[0.07]"
          role="group"
          aria-label={t.statement.flowFilterLabel}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl bg-[#222340] border border-white/[0.09] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{ transform: `translateX(${flowIndex * 100}%)` }}
          />
          <button
            type="button"
            aria-pressed={flowFilter === 'all'}
            onClick={() => setFlowFilter('all')}
            className={`relative z-10 h-9 rounded-xl text-xs font-medium transition-colors duration-200 ${
              flowFilter === 'all' ? 'text-white font-semibold' : 'text-nyx-muted hover:text-white'
            }`}
          >
            {t.statement.allTypes}
          </button>
          <button
            type="button"
            aria-pressed={flowFilter === 'inflow'}
            onClick={() => setFlowFilter('inflow')}
            className={`relative z-10 h-9 rounded-xl text-xs font-medium transition-colors duration-200 ${
              flowFilter === 'inflow'
                ? 'text-emerald-400 font-semibold'
                : 'text-nyx-muted hover:text-white'
            }`}
          >
            {t.statement.inflow}
          </button>
          <button
            type="button"
            aria-pressed={flowFilter === 'outflow'}
            onClick={() => setFlowFilter('outflow')}
            className={`relative z-10 h-9 rounded-xl text-xs font-medium transition-colors duration-200 ${
              flowFilter === 'outflow'
                ? 'text-rose-400 font-semibold'
                : 'text-nyx-muted hover:text-white'
            }`}
          >
            {t.statement.outflow}
          </button>
        </div>

        {/* Period Pills + Count */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div
            className="flex items-center gap-1.5 overflow-x-auto"
            role="group"
            aria-label={t.statement.periodFilterLabel}
          >
            {periods.map(([value, label]) => {
              const active = periodFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriodFilter(value)}
                  className={`h-8 px-3 rounded-full text-xs font-medium border transition shrink-0 active:scale-95 ${
                    active
                      ? 'bg-nyx-highlight/15 border-nyx-highlight/45 text-white font-semibold'
                      : 'bg-[#131426] border-white/[0.07] text-nyx-muted hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <span className="text-xs text-nyx-muted tabular-nums">
            {t.statement.showingTransactions(visibleItems.length)}
          </span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs bg-[#2d1622] border-[#5e223f] text-[#f87171]"
        >
          {error}
        </div>
      )}

      {/* Statement Entries List */}
      {loading && items.length === 0 ? (
        <div
          className="rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-4 flex flex-col gap-3 animate-pulse"
          aria-busy="true"
        >
          {[1, 2, 3, 4].map(placeholder => (
            <div key={placeholder} className="h-14 rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="p-10 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2.5">
          <ReceiptIcon size={24} className="text-nyx-muted opacity-50" />
          <span>{t.statement.emptyResults}</span>
        </div>
      ) : (
        <div className="rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] overflow-hidden">
          <ul className="divide-y divide-white/[0.06]">
            {visibleItems.map(entry => {
              const isInflow = entry.direction === 'credit';
              const primaryLabel = entry.counterparty
                ? entry.counterparty.name
                : entry.description || t.statement.kinds[entry.kind];

              return (
                <li
                  key={entry.id}
                  className="px-4 py-3.5 sm:px-5 sm:py-4 flex items-start justify-between gap-3 hover:bg-white/[0.025] transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                        isInflow
                          ? 'bg-emerald-500/12 text-emerald-400'
                          : 'bg-white/[0.06] text-nyx-muted'
                      }`}
                      aria-hidden="true"
                    >
                      {isInflow ? <ArrowDownLeftIcon size={17} /> : <ArrowUpRightIcon size={17} />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">
                        {primaryLabel}
                      </div>
                      <div className="text-xs text-nyx-muted truncate mt-0.5">
                        {t.statement.kinds[entry.kind]} · {formatShortDate(entry.postedAt)}
                      </div>
                      <div className="text-[11px] text-nyx-muted/75 tabular-nums mt-1">
                        {t.statement.balanceAfter}:{' '}
                        {hideSensitiveData
                          ? '••••••'
                          : formatMoney(entry.balanceAfter, entry.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end shrink-0 text-right">
                    <span
                      className={`text-sm font-semibold font-sans tabular-nums whitespace-nowrap ${
                        hideSensitiveData
                          ? 'text-nyx-muted tracking-widest select-none'
                          : isInflow
                            ? 'text-emerald-400'
                            : 'text-white'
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
                    </span>

                    <button
                      type="button"
                      onClick={() => setSelectedEntry(entry)}
                      className="mt-1.5 text-[11px] font-medium text-nyx-highlight hover:text-white transition-colors inline-flex items-center gap-1"
                    >
                      <ReceiptIcon size={12} />
                      <span>{t.statement.viewReceipt}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {statement.hasNextPage && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void statement.fetchNextPage()}
          className="w-full sm:w-auto sm:self-center h-11 px-5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
        >
          {statement.isFetchingNextPage ? t.statement.loading : t.statement.loadMore}
        </button>
      )}

      {/* Receipt Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in overscroll-none"
          onClick={() => setSelectedEntry(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="receipt-title"
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#141526] border border-white/[0.1] shadow-2xl p-5 sm:p-6 flex flex-col gap-5 text-nyx-text max-h-[90dvh] overflow-y-auto overscroll-contain"
            onClick={event => event.stopPropagation()}
            id="printable-receipt"
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div className="flex flex-col gap-1">
                <NyxLogo height={18} variant="wordmark" />
                <h2 id="receipt-title" className="text-base font-semibold text-white mt-1">
                  {t.statement.kinds[selectedEntry.kind]}
                </h2>
                <p className="text-xs text-nyx-muted">{t.statement.receiptSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition print:hidden"
                aria-label={t.statement.close}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="text-center flex flex-col items-center justify-center gap-2 py-2">
              <span className="text-xs text-nyx-muted">{t.statement.amount}</span>
              <div className="text-3xl font-semibold text-white font-sans tabular-nums tracking-tight">
                {hideSensitiveData ? (
                  <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                ) : (
                  <>
                    {selectedEntry.direction === 'credit' ? '+' : '-'}
                    {formatMoney(selectedEntry.amount, selectedEntry.currency)}
                  </>
                )}
              </div>
              <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 px-3 py-0.5 rounded-full border border-emerald-500/20 font-medium">
                <CheckIcon size={13} />
                <span>{t.statement.postedInLedger}</span>
              </div>
            </div>

            <dl className="divide-y divide-white/[0.06] border-t border-white/[0.07] text-xs">
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-nyx-muted">{t.statement.date}</dt>
                <dd className="text-white font-medium text-right tabular-nums">
                  {new Date(selectedEntry.postedAt).toLocaleString()}
                </dd>
              </div>
              {selectedEntry.counterparty && (
                <div className="flex justify-between gap-4 py-3">
                  <dt className="text-nyx-muted">{t.statement.counterparty}</dt>
                  <dd className="text-white font-medium text-right">
                    {selectedEntry.counterparty.name}
                    {selectedEntry.counterparty.accountNumber
                      ? ` · ${selectedEntry.counterparty.accountNumber}`
                      : ''}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-nyx-muted">{t.statement.description}</dt>
                <dd className="text-white font-medium text-right">{selectedEntry.description}</dd>
              </div>
              <div className="flex justify-between gap-4 py-3">
                <dt className="text-nyx-muted">{t.statement.balanceAfter}</dt>
                <dd className="text-white font-medium text-right tabular-nums">
                  {hideSensitiveData
                    ? '••••••'
                    : formatMoney(selectedEntry.balanceAfter, selectedEntry.currency)}
                </dd>
              </div>
              <div className="flex flex-col gap-1.5 pt-3">
                <dt className="text-nyx-muted">{t.statement.digitalAuth}</dt>
                <dd className="text-[11px] font-mono text-nyx-muted break-all">
                  {selectedEntry.transactionId.toUpperCase()}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-white/[0.07] print:hidden">
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="h-11 px-4 rounded-xl text-xs font-medium bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-white transition active:scale-[0.98]"
              >
                {t.statement.close}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-11 px-4 rounded-xl text-xs font-semibold bg-nyx-primary hover:bg-nyx-primary-hover text-white transition active:scale-[0.98] flex items-center justify-center gap-1.5"
              >
                <PrinterIcon size={14} />
                <span className="truncate">{t.statement.printOrSavePdf}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
