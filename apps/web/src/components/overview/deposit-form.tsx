'use client';

import React, { useId, useMemo, useState } from 'react';
import type { AccountResponse } from '@nyx/contracts';
import { useI18n } from '../../lib/i18n';
import { describeError, newIdempotencyKey } from '../../lib/api';
import { parseMajorAmountToMinorUnits } from '../../lib/money';
import { useDeposit } from '../../lib/queries';
import { useNotice } from '../shell/notice';
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, ShieldCheckIcon } from '../icons';
import { AccountSelect } from '../account-select';
import { FieldError } from '../field-error';

interface DepositFormProps {
  accounts: AccountResponse[];
  /** Id for the amount input, so other controls can focus it. */
  amountInputId: string;
}

const PRESET_AMOUNTS = ['1000', '5000', '10000', '50000'];

/**
 * Administrator deposit into any account with institutional polish.
 */
export function DepositForm({ accounts, amountInputId }: DepositFormProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { showNotice, clearNotice } = useNotice();
  const deposit = useDeposit();
  const accountSelectId = useId();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const accountId = selectedAccountId || accounts[0]?.id || '';
  const selectedAccount = accounts.find(item => item.id === accountId) ?? accounts[0];
  const currency = selectedAccount?.currency ?? 'BRL';

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const idempotencyKey = useMemo(() => newIdempotencyKey('dep'), [accountId, amount, nonce]);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!accountId) return;

    const amountMinor = parseMajorAmountToMinorUnits(amount, currency);
    if (!amountMinor) {
      const errorMessage = amount.trim() ? t.notices.invalidAmount : t.notices.requiredField;
      setAmountError(errorMessage);
      showNotice({ type: 'error', message: errorMessage });
      return;
    }

    setAmountError(null);
    clearNotice();
    try {
      await deposit.mutateAsync({
        accountId,
        amount: amountMinor,
        idempotencyKey,
        description: 'Institutional treasury deposit',
      });
      setNonce(value => value + 1);
      setAmount('');
      showNotice({
        type: 'ok',
        message: t.notices.depositSuccess(
          selectedAccount?.accountNumber ?? accountId.slice(0, 8),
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

  const currencySymbol = currency === 'USD' ? '$' : 'R$';

  return (
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-4 sm:p-5 shadow-sm before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[#7963b5]/50">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <PlusIcon size={18} className="text-nyx-highlight shrink-0" />
            <h2 className="text-sm font-semibold text-white tracking-tight">
              {t.accounts.depositSectionTitle}
            </h2>
          </div>
          <p className="text-xs text-nyx-muted mt-1">{t.accounts.depositSubtitle}</p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end"
        aria-label={t.accounts.depositSectionTitle}
      >
        <div className="lg:col-span-5">
          <label
            htmlFor={accountSelectId}
            className="block text-xs font-medium text-nyx-muted mb-1.5"
          >
            {t.accounts.targetAccountLabel}
          </label>
          <AccountSelect
            id={accountSelectId}
            value={accountId}
            onChange={setSelectedAccountId}
            accounts={accounts}
          />
        </div>

        <div className="lg:col-span-4">
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor={amountInputId} className="block text-xs font-medium text-nyx-muted">
              {t.accounts.depositAmountWithCurrency(currency)}
            </label>
            <span className="text-[11px] text-nyx-muted font-mono">{currency}</span>
          </div>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-sans font-medium text-nyx-muted select-none">
              {currencySymbol}
            </span>
            <input
              id={amountInputId}
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0,00"
              value={amount}
              onChange={event => {
                setAmount(event.target.value);
                if (amountError) setAmountError(null);
              }}
              aria-invalid={Boolean(amountError)}
              className={`w-full h-10 pl-9 pr-8 rounded-xl bg-[#121324] border text-xs text-white tabular-nums font-sans focus:outline-none transition ${
                amountError
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : 'border-white/[0.08] focus:border-nyx-highlight'
              }`}
            />
            <div className="absolute right-1 top-1/2 -translate-y-1/2 flex flex-col -space-y-0.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={() => {
                  const current = parseFloat(amount || '0');
                  setAmount((current + 100).toFixed(2));
                }}
                className="p-1 hover:text-white text-nyx-muted hover:bg-white/[0.06] rounded transition active:scale-95"
                title="Aumentar valor"
                aria-label="Aumentar valor"
              >
                <ChevronUpIcon size={12} />
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => {
                  const current = parseFloat(amount || '0');
                  if (current > 0) {
                    setAmount(Math.max(0, current - 100).toFixed(2));
                  }
                }}
                className="p-1 hover:text-white text-nyx-muted hover:bg-white/[0.06] rounded transition active:scale-95"
                title="Diminuir valor"
                aria-label="Diminuir valor"
              >
                <ChevronDownIcon size={12} />
              </button>
            </div>
          </div>
          <FieldError message={amountError} />
        </div>

        <div className="lg:col-span-3 flex flex-col gap-1.5">
          <button
            type="submit"
            disabled={deposit.isPending || accounts.length === 0}
            className="w-full h-10 px-4 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold shadow-md shadow-nyx-primary/20 transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {deposit.isPending ? (
              <span>{t.accounts.depositing}</span>
            ) : (
              <>
                <ShieldCheckIcon size={15} />
                <span>{t.accounts.depositButton}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Quick Amount Chips */}
      <div className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-white/[0.04]">
        <span className="text-[11px] text-nyx-muted">{t.accounts.shortcuts}:</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_AMOUNTS.map(preset => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(preset)}
              className="px-2 py-0.5 rounded-md bg-[#121324] hover:bg-nyx-sidebar border border-white/[0.06] hover:border-nyx-highlight/30 text-[11px] font-sans font-medium text-nyx-muted hover:text-white transition active:scale-95"
            >
              +{currencySymbol} {Number(preset).toLocaleString('pt-BR')}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
