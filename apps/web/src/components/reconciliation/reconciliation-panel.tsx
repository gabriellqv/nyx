'use client';

import React, { useId, useState } from 'react';
import { StatusBadge } from '../status-badge';
import { useI18n } from '../../lib/i18n';
import { useAccounts, useLatestReconciliation } from '../../lib/queries';
import { useRunReconciliation } from './use-run-reconciliation';

/**
 * Compares an account's stored balance with the balance derived from its ledger entries and shows
 * the most recent result of this session.
 */
export function ReconciliationPanel(): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { data: accounts = [] } = useAccounts();
  const reconciliation = useRunReconciliation(accounts);
  const result = useLatestReconciliation();
  const accountSelectId = useId();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const accountId = selectedAccountId || accounts[0]?.id || '';
  const reconciledAccount = result
    ? accounts.find(account => account.id === result.accountId)
    : undefined;
  const currency = reconciledAccount?.currency;

  return (
    <div className="flex flex-col gap-6">
      <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-nyx-text">{t.reconciliation.title}</h2>
          <p className="text-xs text-nyx-muted mt-0.5">{t.reconciliation.subtitle}</p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <label htmlFor={accountSelectId} className="sr-only">
            {t.reconciliation.selectLabel}
          </label>
          <select
            id={accountSelectId}
            value={accountId}
            onChange={event => setSelectedAccountId(event.target.value)}
            className="h-9 px-3 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
          >
            {accounts.map(account => (
              <option key={account.id} value={account.id}>
                {account.accountNumber} ({formatMoney(account.balance, account.currency)})
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!accountId || reconciliation.isPending}
            onClick={() => void reconciliation.run(accountId)}
            className="h-9 px-4 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition shrink-0 disabled:opacity-50"
          >
            {reconciliation.isPending ? t.reconciliation.auditing : t.reconciliation.runAuditButton}
          </button>
        </div>
      </div>

      {result ? (
        <div
          className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4"
          aria-live="polite"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge
                status={result.isReconciled ? 'balanced' : 'discrepant'}
                label={
                  result.isReconciled
                    ? t.reconciliation.auditPassed
                    : t.reconciliation.discrepancyFound
                }
              />
              <span className="text-xs text-nyx-muted">
                {t.reconciliation.accountPrefix}{' '}
                {reconciledAccount?.accountNumber ?? result.accountId.slice(0, 8)}
              </span>
            </div>
            <span className="text-xs text-nyx-muted tabular-nums">
              {result.isReconciled
                ? t.reconciliation.zeroVarianceStatus
                : t.reconciliation.discrepancyStatus}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
              <div className="text-nyx-muted">{t.reconciliation.tableBalance}</div>
              <div className="text-lg font-semibold text-nyx-text mt-1 tabular-nums">
                {formatMoney(result.accountBalance, currency)}
              </div>
            </div>

            <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
              <div className="text-nyx-muted">{t.reconciliation.derivedBalance}</div>
              <div className="text-lg font-semibold text-nyx-text mt-1 tabular-nums">
                {formatMoney(result.ledgerDerivedBalance, currency)}
              </div>
            </div>

            <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
              <div className="text-nyx-muted">{t.reconciliation.postedLegs}</div>
              <div className="text-xs font-medium text-nyx-text mt-1.5 tabular-nums flex flex-col gap-0.5">
                <span>Dr: {formatMoney(result.totalDebits, currency)}</span>
                <span>Cr: {formatMoney(result.totalCredits, currency)}</span>
              </div>
            </div>

            <div className="p-4 rounded bg-nyx-sidebar border border-nyx-border">
              <div className="text-nyx-muted">{t.reconciliation.discrepancy}</div>
              <div
                className={`text-lg font-semibold mt-1 tabular-nums ${
                  result.discrepancy === '0' ? 'text-[#4ade80]' : 'text-[#f87171]'
                }`}
              >
                {formatMoney(result.discrepancy, currency)}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded border border-dashed border-nyx-border bg-nyx-card/30 text-center text-xs text-nyx-muted">
          {t.reconciliation.emptyPrompt}
        </div>
      )}
    </div>
  );
}
