'use client';

import React, { useMemo, useState } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { AuditIcon, CheckIcon, CopyIcon, LedgerIcon, SearchIcon } from '../icons';
import { useI18n, type TranslationDictionary } from '../../lib/i18n';
import { MoneyDisplay } from '../money-display';
import { useNotice } from '../shell/notice';

interface AccountsGridProps {
  accounts: AccountResponse[];
  loading: boolean;
  hideBalances?: boolean;
  onReconcile: (accountId: string) => void;
}

type ViewMode = 'cards' | 'table';

function getAccountBadge(
  type: string,
  t: TranslationDictionary,
): { label: string; color: string; borderAccent: string } {
  if (type === 'checking' || type === 'operating') {
    return {
      label: t.accounts.categoryChecking,
      color: 'text-indigo-400',
      borderAccent: 'before:bg-indigo-500/50',
    };
  }
  if (type === 'savings') {
    return {
      label: t.accounts.categorySavings,
      color: 'text-cyan-400',
      borderAccent: 'before:bg-cyan-500/50',
    };
  }
  return {
    label: t.accounts.categorySettlement,
    color: 'text-purple-400',
    borderAccent: 'before:bg-purple-500/50',
  };
}

export function AccountsGrid({
  accounts,
  loading,
  hideBalances = false,
  onReconcile,
}: AccountsGridProps): React.JSX.Element {
  const { t } = useI18n();
  const { showNotice } = useNotice();
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyToClipboard = (text: string, identifier: string): void => {
    void navigator.clipboard.writeText(text);
    setCopiedId(identifier);
    showNotice({
      type: 'ok',
      message: `${t.accounts.copyAccountNumber}: ${text} (${t.accounts.copied})`,
    });
    setTimeout(() => {
      setCopiedId(prev => (prev === identifier ? null : prev));
    }, 2000);
  };

  const filteredAccounts = useMemo(() => {
    if (!searchQuery.trim()) return accounts;
    const query = searchQuery.toLowerCase().trim();
    return accounts.filter(
      acc =>
        acc.accountNumber.toLowerCase().includes(query) ||
        acc.currency.toLowerCase().includes(query) ||
        acc.type.toLowerCase().includes(query) ||
        acc.id.toLowerCase().includes(query),
    );
  }, [accounts, searchQuery]);

  return (
    <section className="flex flex-col gap-3.5" aria-labelledby="accounts-title">
      {/* Section Header with Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 id="accounts-title" className="text-sm font-semibold text-white tracking-tight">
            {t.accounts.registryTitle}
          </h2>
          <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-[11px] font-mono text-nyx-muted tabular-nums">
            {t.accounts.registryCount(accounts.length)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Filter */}
          {accounts.length > 2 && (
            <div className="relative">
              <SearchIcon
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-nyx-muted pointer-events-none"
              />
              <input
                type="text"
                placeholder={t.accounts.searchPlaceholder}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-8 pl-8 pr-2.5 rounded-lg bg-[#121324] border border-white/[0.08] text-xs text-nyx-text placeholder:text-nyx-muted/60 focus:outline-none focus:border-nyx-highlight transition w-36 sm:w-48 font-mono"
              />
            </div>
          )}

          {/* View Toggle */}
          <div className="flex items-center rounded-lg bg-[#121324] border border-white/[0.08] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                viewMode === 'cards'
                  ? 'bg-[#1b1c36] text-white shadow-sm'
                  : 'text-nyx-muted hover:text-white'
              }`}
              title={t.accounts.viewCards}
            >
              {t.accounts.viewCardsLabel}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
                viewMode === 'table'
                  ? 'bg-[#1b1c36] text-white shadow-sm'
                  : 'text-nyx-muted hover:text-white'
              }`}
              title={t.accounts.viewLedger}
            >
              {t.accounts.viewLedgerLabel}
            </button>
          </div>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && accounts.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          {[1, 2, 3].map(n => (
            <div
              key={n}
              className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.06] flex flex-col justify-between gap-4 animate-pulse h-48"
            >
              <div className="flex items-start justify-between">
                <div className="h-4 w-24 bg-nyx-sidebar rounded-md" />
                <div className="h-4 w-16 bg-nyx-sidebar rounded-full" />
              </div>
              <div className="flex flex-col gap-2">
                <div className="h-3 w-20 bg-nyx-sidebar rounded" />
                <div className="h-7 w-40 bg-nyx-sidebar rounded" />
              </div>
              <div className="pt-3 border-t border-white/[0.04] flex items-center justify-between">
                <div className="h-6 w-24 bg-nyx-sidebar rounded-md" />
                <div className="h-4 w-20 bg-nyx-sidebar rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="p-10 rounded-2xl border border-dashed border-white/[0.08] bg-[#121324]/60 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-nyx-sidebar border border-white/[0.06] flex items-center justify-center text-nyx-highlight">
            <LedgerIcon size={22} />
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <span className="text-sm font-semibold text-white">{t.accounts.emptyTitle}</span>
            <p className="text-xs text-nyx-muted leading-relaxed">{t.accounts.emptyText}</p>
          </div>
        </div>
      ) : viewMode === 'table' ? (
        /* Ledger Table View */
        <div className="rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#121324]/60 text-nyx-muted font-mono uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 font-medium">{t.accounts.accountNumber}</th>
                  <th className="py-3 px-4 font-medium">{t.accounts.thCategory}</th>
                  <th className="py-3 px-4 font-medium">{t.accounts.thCurrency}</th>
                  <th className="py-3 px-4 font-medium text-right">
                    {t.accounts.availableBalance}
                  </th>
                  <th className="py-3 px-4 font-medium text-center">{t.accounts.thStatus}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.accounts.thIntegrity}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredAccounts.map(account => {
                  const badge = getAccountBadge(account.type, t);
                  const isAccountCopied = copiedId === account.accountNumber;

                  return (
                    <tr
                      key={account.id}
                      className="hover:bg-white/[0.02] transition-colors"
                      data-testid="account-card"
                    >
                      <td className="py-3.5 px-4 font-mono font-medium text-white">
                        <div className="flex items-center gap-2">
                          <span>{account.accountNumber}</span>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(account.accountNumber, account.accountNumber)
                            }
                            className="text-nyx-muted hover:text-white transition"
                            title={t.accounts.copyAccountNumber}
                          >
                            {isAccountCopied ? (
                              <CheckIcon size={13} className="text-emerald-400" />
                            ) : (
                              <CopyIcon size={13} />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`text-xs font-medium ${badge.color}`}>{badge.label}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-nyx-muted">{account.currency}</td>
                      <td className="py-3.5 px-4 text-right font-semibold text-white tabular-nums text-sm">
                        {hideBalances ? (
                          <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                        ) : (
                          <MoneyDisplay value={account.balance} currency={account.currency} />
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {account.status === 'active' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400 font-mono">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            <span>{t.status.active}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            <span>{account.status}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onReconcile(account.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#141528] hover:bg-[#1f2038] text-nyx-highlight hover:text-white border border-white/[0.06] text-xs font-medium transition active:scale-95"
                        >
                          <AuditIcon size={13} />
                          <span>{t.accounts.auditLedger}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Executive Cards Grid View */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredAccounts.map(account => {
            const badge = getAccountBadge(account.type, t);
            const isAccountCopied = copiedId === account.accountNumber;

            return (
              <article
                key={account.id}
                data-testid="account-card"
                className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] hover:border-nyx-highlight/40 hover:shadow-xl hover:shadow-black/30 transition-all duration-200 p-5 flex flex-col justify-between gap-5 group before:absolute before:inset-x-0 before:top-0 before:h-[2px] ${badge.borderAccent}`}
              >
                {/* Header: Category Name & Currency / Status */}
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-medium tracking-wide ${badge.color}`}>
                    {badge.label}
                  </span>
                  {account.status !== 'active' ? (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-[11px] font-medium text-amber-300">
                      {account.status}
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-medium text-nyx-muted/70">
                      {account.currency}
                    </span>
                  )}
                </div>

                {/* Balance Display: Large, Clean, Confident */}
                <div className="py-1">
                  {hideBalances ? (
                    <span className="text-3xl sm:text-[32px] font-semibold tracking-widest text-nyx-muted select-none">
                      ••••••
                    </span>
                  ) : (
                    <MoneyDisplay
                      value={account.balance}
                      currency={account.currency}
                      className="text-3xl sm:text-[32px] font-semibold text-white"
                      symbolClassName="text-xl sm:text-2xl text-nyx-muted/80"
                    />
                  )}
                </div>

                {/* Footer: Account Number with Copy & Quick Audit Action */}
                <div className="pt-3 border-t border-white/[0.05] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-nyx-muted tracking-wider">
                      {account.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(account.accountNumber, account.accountNumber)}
                      className="p-1 rounded hover:bg-white/[0.06] text-nyx-muted hover:text-white transition"
                      title={t.accounts.copyAccountNumber}
                      aria-label={t.accounts.copyAccountNumber}
                    >
                      {isAccountCopied ? (
                        <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-mono">
                          <CheckIcon size={12} />
                          <span>{t.accounts.copied}</span>
                        </span>
                      ) : (
                        <CopyIcon size={12} />
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onReconcile(account.id)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-white/[0.06] text-nyx-muted hover:text-nyx-highlight text-xs font-medium transition"
                    title={t.accounts.auditLedger}
                  >
                    <AuditIcon size={13} />
                    <span className="hidden sm:inline">{t.accounts.auditLedger}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
