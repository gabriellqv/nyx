'use client';

import React, { useId, useMemo, useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { describeError, newIdempotencyKey } from '../../lib/api';
import { parseMajorAmountToMinorUnits } from '../../lib/money';
import { useAccounts, useCreateTransfer } from '../../lib/queries';
import { useNotice } from '../shell/notice';
import { AccountSelect } from '../account-select';
import { FieldError } from '../field-error';
import { TransferIcon } from '../icons';

const AMOUNT_PRESETS = ['10.00', '50.00', '100.00', '250.00'];

/**
 * Mobile-first transfer flow between accounts with swap control and instant fee summary.
 */
export function TransferForm(): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { showNotice, clearNotice } = useNotice();
  const { data: accounts = [] } = useAccounts();
  const createTransfer = useCreateTransfer();

  const sourceSelectId = useId();
  const destinationSelectId = useId();
  const amountInputId = useId();
  const descriptionInputId = useId();

  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [selectedDestinationId, setSelectedDestinationId] = useState('');
  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [nonce, setNonce] = useState(0);

  // Until the user picks, the first account is the source and the second the destination.
  const sourceAccountId = selectedSourceId || accounts[0]?.id || '';
  const destinationAccountId = selectedDestinationId || accounts[1]?.id || '';
  const sourceAccount = accounts.find(account => account.id === sourceAccountId);
  const destinationAccount = accounts.find(account => account.id === destinationAccountId);
  const currency = sourceAccount?.currency ?? 'BRL';
  const currencySymbol = currency === 'BRL' ? 'R$' : '$';

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const idempotencyKey = useMemo(
    () => newIdempotencyKey('tx'),
    [sourceAccountId, destinationAccountId, amount, description, nonce],
  );

  const handleSwapAccounts = (): void => {
    if (!sourceAccountId || !destinationAccountId) return;
    setSelectedSourceId(destinationAccountId);
    setSelectedDestinationId(sourceAccountId);
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!sourceAccountId || !destinationAccountId) return;
    if (sourceAccountId === destinationAccountId) {
      showNotice({ type: 'error', message: t.transfers.sameAccountError });
      return;
    }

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
      await createTransfer.mutateAsync({
        sourceAccountId,
        destinationAccountId,
        amount: amountMinor,
        currency,
        idempotencyKey,
        ...(description.trim() ? { description: description.trim() } : {}),
      });
      setNonce(value => value + 1);
      setAmount('');
      setDescription('');
      showNotice({
        type: 'ok',
        message: t.notices.transferSuccess(
          sourceAccount?.accountNumber ?? sourceAccountId.slice(0, 8),
          destinationAccount?.accountNumber ?? destinationAccountId.slice(0, 8),
          formatMoney(amountMinor, currency),
        ),
      });
    } catch (error) {
      showNotice({
        type: 'error',
        message: t.notices.transferFailed(describeError(error, t.notices.genericFailure)),
      });
    }
  };

  return (
    <div className="max-w-xl mx-auto w-full flex flex-col gap-5">
      {/* Flat Mobile-First Header */}
      <div>
        <div className="flex items-center gap-2.5">
          <TransferIcon size={22} className="text-nyx-highlight shrink-0" />
          <h1
            id="transfer-form-title"
            className="text-xl sm:text-2xl font-semibold text-white tracking-tight"
          >
            {t.transfers.terminalTitle}
          </h1>
        </div>
        <p className="text-xs sm:text-sm text-nyx-muted mt-1">{t.transfers.terminalSubtitle}</p>
      </div>

      {/* Main Transfer Card */}
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="transfer-form-title"
        className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-4"
      >
        {/* Source & Destination Accounts with Swap */}
        <div className="flex flex-col gap-3">
          <div>
            <label
              htmlFor={sourceSelectId}
              className="block text-xs font-medium text-nyx-muted mb-1.5"
            >
              {t.transfers.originLabel}
            </label>
            <AccountSelect
              id={sourceSelectId}
              value={sourceAccountId}
              onChange={setSelectedSourceId}
              accounts={accounts}
            />
          </div>

          <div className="relative flex items-center justify-center my-0.5">
            <div className="h-px w-full bg-white/[0.06]" aria-hidden="true" />
            <button
              type="button"
              onClick={handleSwapAccounts}
              disabled={accounts.length < 2}
              aria-label="Inverter contas"
              title="Inverter contas"
              className="absolute w-8 h-8 rounded-full bg-[#15162c] hover:bg-[#1d1f3a] border border-white/[0.1] hover:border-nyx-highlight/50 text-nyx-muted hover:text-white flex items-center justify-center transition active:scale-95 disabled:opacity-40"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M7 4v16" />
                <path d="m3 8 4-4 4 4" />
                <path d="M17 20V4" />
                <path d="m13 16 4 4 4-4" />
              </svg>
            </button>
          </div>

          <div>
            <label
              htmlFor={destinationSelectId}
              className="block text-xs font-medium text-nyx-muted mb-1.5"
            >
              {t.transfers.destinationLabel}
            </label>
            <AccountSelect
              id={destinationSelectId}
              value={destinationAccountId}
              onChange={setSelectedDestinationId}
              accounts={accounts}
            />
          </div>
        </div>

        {/* Amount Input + Presets */}
        <div className="pt-4 border-t border-white/[0.06]">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor={amountInputId} className="block text-xs font-medium text-nyx-muted">
              {t.transfers.amountLabel}
            </label>
            <span className="text-[11px] text-nyx-muted font-mono">{currency}</span>
          </div>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-medium text-nyx-muted select-none">
              {currencySymbol}
            </span>
            <input
              id={amountInputId}
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              placeholder="0,00"
              value={amount}
              onChange={event => {
                setAmount(event.target.value);
                if (amountError) setAmountError(null);
              }}
              aria-invalid={Boolean(amountError)}
              className={`w-full h-14 pl-12 pr-4 rounded-xl bg-[#111222] border text-2xl font-semibold text-white tabular-nums placeholder:text-nyx-muted/50 focus:outline-none transition ${
                amountError
                  ? 'border-rose-500/70 focus:border-rose-400'
                  : 'border-white/[0.08] focus:border-nyx-highlight'
              }`}
            />
          </div>
          <FieldError message={amountError} />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
            {AMOUNT_PRESETS.map(preset => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setAmount(preset);
                  if (amountError) setAmountError(null);
                }}
                className="h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-xs font-medium text-nyx-text hover:text-white tabular-nums transition active:scale-95"
              >
                {formatMoney(parseMajorAmountToMinorUnits(preset, currency) ?? '0', currency)}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Description */}
        <div>
          <label
            htmlFor={descriptionInputId}
            className="block text-xs font-medium text-nyx-muted mb-1.5"
          >
            {t.transfers.descriptionLabel}
          </label>
          <input
            id={descriptionInputId}
            type="text"
            maxLength={255}
            value={description}
            onChange={event => setDescription(event.target.value)}
            className="w-full h-11 px-3.5 rounded-xl bg-[#111222] border border-white/[0.08] text-sm text-white placeholder:text-nyx-muted/50 focus:outline-none focus:border-nyx-highlight transition"
          />
        </div>

        {/* Compact Fee & Speed Row */}
        <div className="flex items-center justify-between pt-3.5 border-t border-white/[0.06] text-xs">
          <div className="flex items-center gap-2 text-nyx-muted">
            <span>{t.transfers.feeLabel}</span>
            <span className="text-emerald-400 font-semibold">{t.transfers.feeFree}</span>
          </div>
          <span className="text-nyx-muted">{t.transfers.postedImmediately}</span>
        </div>

        <button
          type="submit"
          disabled={createTransfer.isPending || accounts.length < 2}
          className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50"
        >
          {createTransfer.isPending ? t.transfers.executing : t.transfers.executeButton}
        </button>
      </form>
    </div>
  );
}
