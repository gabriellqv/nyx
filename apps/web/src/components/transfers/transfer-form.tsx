'use client';

import React, { useId, useMemo, useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { describeError, newIdempotencyKey } from '../../lib/api';
import { parseMajorAmountToMinorUnits } from '../../lib/money';
import { useAccounts, useCreateTransfer } from '../../lib/queries';
import { useNotice } from '../shell/notice';

const AMOUNT_PRESETS = ['10.00', '50.00', '100.00', '250.00'];

/**
 * Transfer between two accounts, with a preview of the debit and credit legs it will post.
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
  const [description, setDescription] = useState('');
  const [nonce, setNonce] = useState(0);

  // Until the user picks, the first account is the source and the second the destination.
  const sourceAccountId = selectedSourceId || accounts[0]?.id || '';
  const destinationAccountId = selectedDestinationId || accounts[1]?.id || '';
  const sourceAccount = accounts.find(account => account.id === sourceAccountId);
  const destinationAccount = accounts.find(account => account.id === destinationAccountId);
  const currency = sourceAccount?.currency ?? 'BRL';
  const previewMinorUnits = parseMajorAmountToMinorUnits(amount, currency) ?? '0';

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const idempotencyKey = useMemo(
    () => newIdempotencyKey('tx'),
    [sourceAccountId, destinationAccountId, amount, description, nonce],
  );

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!sourceAccountId || !destinationAccountId) return;
    if (sourceAccountId === destinationAccountId) {
      showNotice({ type: 'error', message: t.transfers.sameAccountError });
      return;
    }

    const amountMinor = parseMajorAmountToMinorUnits(amount, currency);
    if (!amountMinor) {
      showNotice({ type: 'error', message: t.notices.invalidAmount });
      return;
    }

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

  const selectClass =
    'w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
        <div>
          <h2 id="transfer-form-title" className="text-base font-semibold text-nyx-text">
            {t.transfers.terminalTitle}
          </h2>
          <p className="text-xs text-nyx-muted mt-0.5">{t.transfers.terminalSubtitle}</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
          aria-labelledby="transfer-form-title"
        >
          <div>
            <label htmlFor={sourceSelectId} className="block text-xs text-nyx-muted mb-1">
              {t.transfers.originLabel}
            </label>
            <select
              id={sourceSelectId}
              value={sourceAccountId}
              onChange={event => setSelectedSourceId(event.target.value)}
              className={selectClass}
            >
              {accounts.map(account => (
                <option key={account.id} value={account.id}>
                  {account.accountNumber} ({formatMoney(account.balance, account.currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={destinationSelectId} className="block text-xs text-nyx-muted mb-1">
              {t.transfers.destinationLabel}
            </label>
            <select
              id={destinationSelectId}
              value={destinationAccountId}
              onChange={event => setSelectedDestinationId(event.target.value)}
              className={selectClass}
            >
              {accounts.map(account => (
                <option key={account.id} value={account.id}>
                  {account.accountNumber} ({formatMoney(account.balance, account.currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={amountInputId} className="block text-xs text-nyx-muted mb-1">
              {t.transfers.amountLabel}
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
            <div className="flex gap-2 mt-2">
              {AMOUNT_PRESETS.map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="px-2 py-1 rounded bg-nyx-sidebar border border-nyx-border text-[11px] text-nyx-muted hover:text-nyx-text transition"
                >
                  {formatMoney(parseMajorAmountToMinorUnits(preset, currency) ?? '0', currency)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor={descriptionInputId} className="block text-xs text-nyx-muted mb-1">
              {t.transfers.descriptionLabel}
            </label>
            <input
              id={descriptionInputId}
              type="text"
              maxLength={255}
              value={description}
              onChange={event => setDescription(event.target.value)}
              className="w-full h-9 px-2.5 rounded bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:outline-none focus:border-nyx-highlight"
            />
          </div>

          <button
            type="submit"
            disabled={createTransfer.isPending || accounts.length < 2}
            className="w-full h-10 rounded bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold transition disabled:opacity-50 mt-2"
          >
            {createTransfer.isPending ? t.transfers.executing : t.transfers.executeButton}
          </button>
        </form>
      </div>

      <div className="p-5 rounded bg-nyx-card border border-nyx-border flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-nyx-text">{t.transfers.previewTitle}</h2>
          <p className="text-xs text-nyx-muted mt-0.5">{t.transfers.terminalSubtitle}</p>
        </div>

        <div className="flex flex-col gap-3">
          <div className="p-3.5 rounded bg-nyx-sidebar border border-nyx-border flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#f87171]">{t.transfers.debitTitle}</div>
              <div className="text-xs text-nyx-text mt-0.5">
                {sourceAccount ? sourceAccount.accountNumber : t.transfers.originLabel}
              </div>
              <div className="text-[11px] text-nyx-muted">{t.transfers.debitLeg}</div>
            </div>
            <div className="text-right">
              <div className="text-sm font-semibold text-[#f87171] tabular-nums">
                - {formatMoney(previewMinorUnits, currency)}
              </div>
              <div className="text-[11px] text-nyx-muted">{t.transfers.postedImmediately}</div>
            </div>
          </div>

          <div className="p-3.5 rounded bg-nyx-sidebar border border-nyx-border flex items-center justify-between">
            <div>
              <div className="text-xs font-semibold text-[#4ade80]">{t.transfers.creditTitle}</div>
              <div className="text-xs text-nyx-text mt-0.5">
                {destinationAccount
                  ? destinationAccount.accountNumber
                  : t.transfers.destinationLabel}
              </div>
              <div className="text-[11px] text-nyx-muted">{t.transfers.creditLeg}</div>
            </div>
            <div className="text-right">
              <div className="text-sm font-semibold text-[#4ade80] tabular-nums">
                + {formatMoney(previewMinorUnits, currency)}
              </div>
              <div className="text-[11px] text-nyx-muted">{t.transfers.postedImmediately}</div>
            </div>
          </div>

          <div className="p-3 rounded bg-nyx-background border border-nyx-border flex items-center justify-between text-xs">
            <span className="text-nyx-muted">{t.transfers.feeLabel}</span>
            <span className="text-[#4ade80] font-semibold tabular-nums">{t.transfers.feeFree}</span>
          </div>

          <div className="text-xs text-nyx-muted leading-relaxed">
            {t.transfers.atomicInvariantNotice}
          </div>
        </div>
      </div>
    </div>
  );
}
