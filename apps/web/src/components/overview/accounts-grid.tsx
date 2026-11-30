'use client';

import React, { useMemo, useState } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { AuditIcon, CheckIcon, CopyIcon, LedgerIcon, SearchIcon } from '../icons';
import { useI18n, type TranslationDictionary } from '../../lib/i18n';

interface AccountsGridProps {
  accounts: AccountResponse[];
  loading: boolean;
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
      color: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20',
      borderAccent: 'before:from-indigo-500/40 before:to-indigo-500/0',
    };
  }
  if (type === 'savings') {
    return {
      label: t.accounts.categorySavings,
      color: 'text-cyan-300 bg-cyan-500/10 border-cyan-500/20',
      borderAccent: 'before:from-cyan-500/40 before:to-cyan-500/0',
    };
  }
  return {
    label: t.accounts.categorySettlement,
    color: 'text-purple-300 bg-purple-500/10 border-purple-500/20',
    borderAccent: 'before:from-purple-500/40 before:to-purple-500/0',
  };
}

export function AccountsGrid({
  accounts,
  loading,
  onReconcile,
}: AccountsGridProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyToClipboard = (text: string, identifier: string): void => {
    void navigator.clipboard.writeText(text);
    setCopiedId(identifier);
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
                  <th className="py-3 px-4 font-medium">{t.accounts.thLedgerId}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.accounts.thIntegrity}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredAccounts.map(account => {
                  const badge = getAccountBadge(account.type, t);
                  const isAccountCopied = copiedId === account.accountNumber;
                  const isIdCopied = copiedId === account.id;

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
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium border ${badge.color}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-nyx-muted">{account.currency}</td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-white tabular-nums text-sm">
                        {formatMoney(account.balance, account.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          <span>{t.status.active}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-nyx-muted text-[11px]">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(account.id, account.id)}
                          className="hover:text-white transition flex items-center gap-1 text-[11px]"
                          title={`${t.accounts.copyLedgerId}: ${account.id}`}
                        >
                          <code>{account.id.slice(0, 8)}...</code>
                          {isIdCopied ? (
                            <CheckIcon size={12} className="text-emerald-400" />
                          ) : (
                            <CopyIcon size={12} />
                          )}
                        </button>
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
            const isIdCopied = copiedId === account.id;

            return (
              <article
                key={account.id}
                data-testid="account-card"
                className={`relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] hover:border-nyx-highlight/40 hover:shadow-xl hover:shadow-black/30 transition-all duration-200 p-5 flex flex-col justify-between gap-4 group before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r ${badge.borderAccent}`}
              >
                {/* Header: Type Chip & Active Status */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-medium border tracking-wide ${badge.color}`}
                  >
                    {badge.label}
                  </span>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-medium text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{t.status.active}</span>
                  </div>
                </div>

                {/* Account Number with Copy Feedback */}
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-nyx-muted mb-1">
                    {t.accounts.accountNumber}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-base font-semibold text-white tracking-tight font-mono">
                      {account.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(account.accountNumber, account.accountNumber)}
                      className="p-1 rounded-md hover:bg-white/[0.06] text-nyx-muted hover:text-white transition"
                      title={t.accounts.copyAccountNumber}
                      aria-label={t.accounts.copyAccountNumber}
                    >
                      {isAccountCopied ? (
                        <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-mono">
                          <CheckIcon size={13} />
                          <span>{t.accounts.copied}</span>
                        </div>
                      ) : (
                        <CopyIcon size={14} />
                      )}
                    </button>
                  </div>
                </div>

                {/* Balance Display */}
                <div className="pt-1">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-nyx-muted">
                    {t.accounts.availableBalance}
                  </div>
                  <div className="text-2xl sm:text-[28px] font-semibold text-white tracking-tight tabular-nums font-mono mt-1">
                    {formatMoney(account.balance, account.currency)}
                  </div>
                  <div className="text-[11px] text-nyx-muted mt-1 font-mono">
                    {account.currency} • {t.accounts.instantSettlement}
                  </div>
                </div>

                {/* Footer Actions: Audit Integrity & Ledger ID */}
                <div className="pt-3 border-t border-white/[0.05] flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onReconcile(account.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#141528] hover:bg-[#1f2038] text-nyx-highlight hover:text-white border border-white/[0.06] hover:border-nyx-highlight/30 text-xs font-medium transition active:scale-95"
                  >
                    <AuditIcon size={13} />
                    <span>{t.accounts.auditLedger}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => copyToClipboard(account.id, account.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-nyx-muted hover:text-white transition group/btn"
                    title={`${t.accounts.copyLedgerId}: ${account.id}`}
                  >
                    <code>ID: {account.id.slice(0, 8)}</code>
                    {isIdCopied ? (
                      <CheckIcon size={12} className="text-emerald-400" />
                    ) : (
                      <CopyIcon
                        size={12}
                        className="opacity-60 group-hover/btn:opacity-100 transition"
                      />
                    )}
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
