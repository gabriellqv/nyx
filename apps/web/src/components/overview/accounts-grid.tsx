'use client';

import React from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { LedgerIcon } from '../icons';
import { StatusBadge } from '../status-badge';
import { useI18n } from '../../lib/i18n';

interface AccountsGridProps {
  accounts: AccountResponse[];
  loading: boolean;
  onReconcile: (accountId: string) => void;
}

export function AccountsGrid({
  accounts,
  loading,
  onReconcile,
}: AccountsGridProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();

  return (
    <section className="flex flex-col gap-3" aria-labelledby="accounts-title">
      <div className="flex items-center justify-between">
        <h2 id="accounts-title" className="text-sm font-semibold text-nyx-text">
          {t.accounts.registryTitle}
        </h2>
        <span className="text-xs text-nyx-muted tabular-nums">
          {t.accounts.registryCount(accounts.length)}
        </span>
      </div>

      {loading && accounts.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          {[1, 2, 3].map(n => (
            <div
              key={n}
              className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col justify-between gap-4 animate-pulse"
            >
              <div className="flex items-start justify-between">
                <div className="flex flex-col gap-1.5">
                  <div className="h-3 w-20 bg-nyx-sidebar rounded" />
                  <div className="h-4 w-28 bg-nyx-sidebar rounded" />
                </div>
                <div className="h-5 w-16 bg-nyx-sidebar rounded-full" />
              </div>
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="h-3 w-24 bg-nyx-sidebar rounded" />
                <div className="h-7 w-36 bg-nyx-sidebar rounded" />
                <div className="h-3 w-28 bg-nyx-sidebar rounded" />
              </div>
              <div className="pt-3 border-t border-nyx-border/60 flex items-center justify-between">
                <div className="h-3 w-20 bg-nyx-sidebar rounded" />
                <div className="h-3 w-24 bg-nyx-sidebar rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="p-10 rounded-xl border border-dashed border-nyx-border bg-nyx-card/40 text-center flex flex-col items-center justify-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center text-nyx-highlight">
            <LedgerIcon size={22} />
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <span className="text-sm font-semibold text-nyx-text">{t.accounts.emptyTitle}</span>
            <p className="text-xs text-nyx-muted leading-relaxed">{t.accounts.emptyText}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map(account => (
            <div
              key={account.id}
              className="p-4 rounded-xl bg-nyx-card border border-nyx-border flex flex-col justify-between gap-3 hover:border-nyx-highlight/30 transition"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[13px] text-nyx-muted">{t.accounts.accountNumber}</div>
                  <div className="text-sm font-semibold text-nyx-text mt-0.5">
                    {account.accountNumber}
                  </div>
                </div>
                <StatusBadge
                  status={account.status === 'active' ? 'settled' : 'pending'}
                  label={account.status === 'active' ? t.status.active : t.status.pending}
                />
              </div>

              <div className="pt-1">
                <div className="text-[13px] text-nyx-muted">{t.accounts.availableBalance}</div>
                <div className="text-2xl font-semibold text-nyx-text tabular-nums mt-0.5">
                  {formatMoney(account.balance, account.currency)}
                </div>
                <div className="text-xs text-nyx-muted mt-1">
                  {t.accounts.currencyType(account.currency, account.type)}
                </div>
              </div>

              <div className="pt-3 border-t border-nyx-border/60 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => onReconcile(account.id)}
                  className="text-nyx-highlight hover:underline font-medium text-[13px] active:scale-[0.98] transition"
                >
                  {t.accounts.auditLedger}
                </button>
                <code className="text-nyx-muted text-[11px] font-mono">
                  {account.id.slice(0, 13)}...
                </code>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
