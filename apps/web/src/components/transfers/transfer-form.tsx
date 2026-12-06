'use client';

import React, { useId, useMemo, useState } from 'react';
import type { AccountLookupResponse } from '@nyx/contracts';
import { useI18n } from '../../lib/i18n';
import { describeError, newIdempotencyKey, readApiError } from '../../lib/api';
import { parseMajorAmountToMinorUnits } from '../../lib/money';
import { useAccounts, useCreateTransfer } from '../../lib/queries';
import { useSession } from '../../lib/session/session-provider';
import { useNotice } from '../shell/notice';
import { AccountSelect } from '../account-select';
import { FieldError } from '../field-error';
import { CloseIcon, SearchIcon, TransferIcon } from '../icons';

const AMOUNT_PRESETS = ['10.00', '50.00', '100.00', '250.00'];
type TransferMode = 'own' | 'external';

/**
 * Mobile-first transfer flow supporting both own-account transfers and transfers to another
 * NYX customer by account number.
 */
export function TransferForm(): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { apiFetch } = useSession();
  const { showNotice, clearNotice } = useNotice();
  const { data: accounts = [] } = useAccounts();
  const createTransfer = useCreateTransfer();

  const sourceSelectId = useId();
  const destinationSelectId = useId();
  const externalAccountInputId = useId();
  const amountInputId = useId();
  const descriptionInputId = useId();

  const [mode, setMode] = useState<TransferMode>('own');
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [selectedDestinationId, setSelectedDestinationId] = useState('');

  const [externalAccountInput, setExternalAccountInput] = useState('');
  const [externalAccountError, setExternalAccountError] = useState<string | null>(null);
  const [searchingAccount, setSearchingAccount] = useState(false);
  const [externalRecipient, setExternalRecipient] = useState<AccountLookupResponse | null>(null);

  const [amount, setAmount] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [nonce, setNonce] = useState(0);

  // Until the user picks, the first account is the source and the second the destination.
  const sourceAccountId = selectedSourceId || accounts[0]?.id || '';
  const ownDestinationAccountId = selectedDestinationId || accounts[1]?.id || '';
  const destinationAccountId =
    mode === 'own' ? ownDestinationAccountId : (externalRecipient?.id ?? '');

  const sourceAccount = accounts.find(account => account.id === sourceAccountId);
  const ownDestinationAccount = accounts.find(account => account.id === ownDestinationAccountId);
  const currency = sourceAccount?.currency ?? 'BRL';
  const currencySymbol = currency === 'BRL' ? 'R$' : '$';

  const hasCurrencyMismatch =
    mode === 'external' && externalRecipient !== null && externalRecipient.currency !== currency;

  // One idempotency key per user intent: retrying the same form reuses it, so a request that
  // timed out but succeeded on the server is not executed a second time.
  const idempotencyKey = useMemo(
    () => newIdempotencyKey('tx'),
    [sourceAccountId, destinationAccountId, amount, description, nonce],
  );

  const handleSwapAccounts = (): void => {
    if (!sourceAccountId || !ownDestinationAccountId) return;
    setSelectedSourceId(ownDestinationAccountId);
    setSelectedDestinationId(sourceAccountId);
  };

  const handleLookupAccount = async (): Promise<void> => {
    const trimmed = externalAccountInput.trim();
    if (!trimmed) {
      setExternalAccountError(t.notices.requiredField);
      return;
    }
    setExternalAccountError(null);
    setSearchingAccount(true);
    setExternalRecipient(null);

    try {
      const response = await apiFetch(
        `/accounts/lookup?accountNumber=${encodeURIComponent(trimmed)}`,
      );
      if (!response.ok) {
        const message =
          response.status === 404
            ? t.transfers.accountNotFound
            : await readApiError(response, t.transfers.accountNotFound);
        setExternalAccountError(message);
        showNotice({ type: 'error', message });
        return;
      }
      const found: AccountLookupResponse = await response.json();
      if (found.id === sourceAccountId) {
        setExternalAccountError(t.transfers.sameAccountError);
        showNotice({ type: 'error', message: t.transfers.sameAccountError });
        return;
      }
      setExternalRecipient(found);
    } catch (error) {
      const message = describeError(error, t.transfers.accountNotFound);
      setExternalAccountError(message);
      showNotice({ type: 'error', message });
    } finally {
      setSearchingAccount(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!sourceAccountId) return;

    if (mode === 'external' && !externalRecipient) {
      setExternalAccountError(t.notices.requiredField);
      showNotice({ type: 'error', message: t.notices.requiredField });
      return;
    }

    if (!destinationAccountId) return;
    if (sourceAccountId === destinationAccountId) {
      showNotice({ type: 'error', message: t.transfers.sameAccountError });
      return;
    }

    if (mode === 'external' && externalRecipient && externalRecipient.currency !== currency) {
      const msg = t.transfers.currencyMismatchError(currency, externalRecipient.currency);
      showNotice({ type: 'error', message: msg });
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
      const destinationLabel =
        mode === 'own'
          ? (ownDestinationAccount?.accountNumber ?? destinationAccountId.slice(0, 8))
          : (externalRecipient?.accountNumber ?? destinationAccountId.slice(0, 8));
      setNonce(value => value + 1);
      setAmount('');
      setDescription('');
      if (mode === 'external') {
        setExternalRecipient(null);
        setExternalAccountInput('');
      }
      showNotice({
        type: 'ok',
        message: t.notices.transferSuccess(
          sourceAccount?.accountNumber ?? sourceAccountId.slice(0, 8),
          destinationLabel,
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

  const accountTypeLabel = (type: AccountLookupResponse['type']): string => {
    if (type === 'checking') return t.accounts.categoryChecking;
    if (type === 'savings') return t.accounts.categorySavings;
    return t.accounts.categorySettlement;
  };

  const canSubmit =
    !createTransfer.isPending &&
    Boolean(sourceAccountId) &&
    (mode === 'own' ? accounts.length >= 2 : Boolean(externalRecipient) && !hasCurrencyMismatch);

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

      {/* Mode Switch: Own Accounts vs Other Customer */}
      <div
        className="relative grid grid-cols-2 p-1 rounded-2xl bg-[#141526] border border-white/[0.07]"
        role="tablist"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/2)] rounded-xl bg-[#222340] border border-white/[0.09] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${mode === 'own' ? 0 : 100}%)` }}
        />
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'own'}
          onClick={() => {
            setMode('own');
            setExternalAccountError(null);
          }}
          className={`relative z-10 h-10 px-3 rounded-xl text-xs font-medium transition-colors duration-200 ${
            mode === 'own' ? 'text-white font-semibold' : 'text-nyx-muted hover:text-white'
          }`}
        >
          {t.transfers.ownAccountsTab}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'external'}
          onClick={() => {
            setMode('external');
            setExternalAccountError(null);
          }}
          className={`relative z-10 h-10 px-3 rounded-xl text-xs font-medium transition-colors duration-200 ${
            mode === 'external' ? 'text-white font-semibold' : 'text-nyx-muted hover:text-white'
          }`}
        >
          {t.transfers.otherCustomerTab}
        </button>
      </div>

      {/* Main Transfer Card */}
      <form
        onSubmit={handleSubmit}
        noValidate
        aria-labelledby="transfer-form-title"
        className="p-4 sm:p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-4"
      >
        {/* Source & Destination */}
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

          {mode === 'own' ? (
            <>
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
                  value={ownDestinationAccountId}
                  onChange={setSelectedDestinationId}
                  accounts={accounts}
                />
              </div>
            </>
          ) : (
            <div>
              <label
                htmlFor={externalAccountInputId}
                className="block text-xs font-medium text-nyx-muted mb-1.5"
              >
                {t.transfers.destinationAccountNumberLabel}
              </label>

              {!externalRecipient ? (
                <>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        id={externalAccountInputId}
                        type="text"
                        value={externalAccountInput}
                        onChange={event => {
                          setExternalAccountInput(event.target.value);
                          if (externalAccountError) setExternalAccountError(null);
                        }}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            void handleLookupAccount();
                          }
                        }}
                        aria-invalid={Boolean(externalAccountError)}
                        placeholder={t.transfers.destinationAccountNumberPlaceholder}
                        className={`w-full h-11 pl-3.5 pr-9 rounded-xl bg-[#111222] border text-sm text-white font-mono placeholder:font-sans placeholder:text-nyx-muted/50 focus:outline-none transition ${
                          externalAccountError
                            ? 'border-rose-500/70 focus:border-rose-400'
                            : 'border-white/[0.08] focus:border-nyx-highlight'
                        }`}
                      />
                      {externalAccountInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setExternalAccountInput('');
                            setExternalAccountError(null);
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-nyx-muted hover:text-white transition"
                          aria-label={t.settings.close}
                        >
                          <CloseIcon size={14} />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleLookupAccount()}
                      disabled={searchingAccount}
                      className="h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                    >
                      <SearchIcon size={14} />
                      <span>
                        {searchingAccount
                          ? t.transfers.searchingAccount
                          : t.transfers.lookupAccountButton}
                      </span>
                    </button>
                  </div>
                  <FieldError message={externalAccountError} />
                </>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#111222] border border-white/[0.08] flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-nyx-primary/20 border border-nyx-highlight/25 flex items-center justify-center text-xs font-semibold text-nyx-highlight shrink-0">
                      {externalRecipient.recipientName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {externalRecipient.recipientName}
                      </div>
                      <div className="text-xs text-nyx-muted truncate mt-0.5">
                        {accountTypeLabel(externalRecipient.type)} ·{' '}
                        <span className="font-mono text-white/80">
                          {externalRecipient.accountNumber}
                        </span>
                      </div>
                      <div className="text-[11px] text-nyx-muted/80 font-mono mt-0.5">
                        {externalRecipient.documentMasked} · {externalRecipient.currency}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setExternalRecipient(null);
                      setExternalAccountError(null);
                    }}
                    className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition shrink-0"
                    aria-label={t.settings.close}
                  >
                    <CloseIcon size={15} />
                  </button>
                </div>
              )}

              {hasCurrencyMismatch && externalRecipient && (
                <FieldError
                  message={t.transfers.currencyMismatchError(currency, externalRecipient.currency)}
                />
              )}
            </div>
          )}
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
          disabled={!canSubmit}
          className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50"
        >
          {createTransfer.isPending ? t.transfers.executing : t.transfers.executeButton}
        </button>
      </form>
    </div>
  );
}
