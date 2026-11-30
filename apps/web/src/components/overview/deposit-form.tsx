'use client';

import React, { useId, useMemo, useState } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { useI18n } from '../../lib/i18n';
import { describeError, newIdempotencyKey } from '../../lib/api';
import { parseMajorAmountToMinorUnits } from '../../lib/money';
import { useDeposit } from '../../lib/queries';
import { useNotice } from '../shell/notice';

interface DepositFormProps {
  accounts: AccountResponse[];
  /** Id for the amount input, so other controls can focus it. */
  amountInputId: string;
}

/**
 * Administrator deposit into any account.
 */
export function DepositForm({ accounts, amountInputId }: DepositFormProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { showNotice, clearNotice } = useNotice();
  const deposit = useDeposit();
  const accountSelectId = useId();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [nonce, setNonce] = useState(0);
  const accountId = selectedAccountId || accounts[0]?.id || '';

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const idempotencyKey = useMemo(() => newIdempotencyKey('dep'), [accountId, amount, nonce]);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!accountId) return;

    const account = accounts.find(item => item.id === accountId);
    const currency = account?.currency ?? 'BRL';
    const amountMinor = parseMajorAmountToMinorUnits(amount, currency);
    if (!amountMinor) {
      showNotice({ type: 'error', message: t.notices.invalidAmount });
      return;
    }

    clearNotice();
    try {
      await deposit.mutateAsync({
        accountId,
        amount: amountMinor,
        idempotencyKey,
        description: 'Institutional treasury deposit',
      });
      setNonce(value => value + 1);
      showNotice({
        type: 'ok',
        message: t.notices.depositSuccess(
          account?.accountNumber ?? accountId.slice(0, 8),
          formatMoney(amountMinor, currency),
        ),
      });
    } catch (error) {
      showNotice({
        type: 'error',
        message: t.notices.depositFailed(describeError(error, t.notices.genericFailure)),
      });
    }
  };

  return (
    <section className="p-5 rounded bg-nyx-card border border-nyx-border">
      <h2 className="text-sm font-semibold text-nyx-text mb-3">{t.accounts.depositSectionTitle}</h2>
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
        aria-label={t.accounts.depositSectionTitle}
      >
        <div>
          <label htmlFor={accountSelectId} className="block text-xs text-nyx-muted mb-1">
            {t.accounts.targetAccountLabel}
          </label>
          <select
            id={accountSelectId}
            value={accountId}
            onChange={event => setSelectedAccountId(event.target.value)}
            className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
          >
            {accounts.map(item => (
              <option key={item.id} value={item.id}>
                {item.accountNumber} ({formatMoney(item.balance, item.currency)})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={amountInputId} className="block text-xs text-nyx-muted mb-1">
            {t.accounts.depositAmountLabel}
          </label>
          <input
            id={amountInputId}
            type="number"
            step="0.01"
            min="0.01"
            value={amount}
            onChange={event => setAmount(event.target.value)}
            className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text tabular-nums focus:outline-none focus:border-nyx-highlight"
          />
        </div>

        <button
          type="submit"
          disabled={deposit.isPending || accounts.length === 0}
          className="h-9 px-4 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition disabled:opacity-50"
        >
          {deposit.isPending ? t.accounts.depositing : t.accounts.depositButton}
        </button>
      </form>
    </section>
  );
}
