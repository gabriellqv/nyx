'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AccountResponse,
  CreatedPixKeyResponse,
  PixKeyResponse,
  PixKeyType,
  ResolvePixKeyResponse,
} from '@nyx/contracts';
import {
  PixIcon,
  KeyIcon,
  TransferIcon,
  QrCodeIcon,
  CopyIcon,
  CheckIcon,
  PlusIcon,
  CloseIcon,
  SearchIcon,
} from './icons';
import { useI18n } from '../lib/i18n';
import { usePrivacy } from '../lib/privacy';
import { useNotice } from './shell/notice';
import { newIdempotencyKey, readApiError, type ApiFetch } from '../lib/api';
import { minorUnitsToDecimalString, parseMajorAmountToMinorUnits } from '../lib/money';
import { buildPixBrCode, parsePixBrCode } from '../lib/pix-brcode';
import { AccountSelect } from './account-select';
import { FieldError } from './field-error';

const PIX_CURRENCY = 'BRL';

interface PixManagerProps {
  accounts: AccountResponse[];
  onTransferSuccess?: () => void;
  apiFetch: ApiFetch;
  holderName?: string;
}

export function PixManager({
  accounts = [],
  onTransferSuccess,
  apiFetch,
  holderName,
}: PixManagerProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { hideSensitiveData } = usePrivacy();

  // Pix settles in reais only, so only active BRL accounts can send or hold keys.
  const pixAccounts = useMemo(
    () =>
      accounts.filter(account => account.currency === PIX_CURRENCY && account.status === 'active'),
    [accounts],
  );

  const [activeTab, setActiveTab] = useState<'transfer' | 'keys' | 'qr'>('transfer');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(pixAccounts[0]?.id ?? '');

  const [keys, setKeys] = useState<PixKeyResponse[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [newKeyType, setNewKeyType] = useState<PixKeyType>('cpf');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [keyValueError, setKeyValueError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [pendingVerification, setPendingVerification] = useState<{
    keyId: string;
    demoCode?: string;
  } | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [searchKeyInput, setSearchKeyInput] = useState('');
  const [searchingRecipient, setSearchingRecipient] = useState(false);
  const [recipient, setRecipient] = useState<ResolvePixKeyResponse | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [transferAmountError, setTransferAmountError] = useState<string | null>(null);
  const [transferDescription, setTransferDescription] = useState('');
  const [sending, setSending] = useState(false);
  const [transferNonce, setTransferNonce] = useState(0);

  const [qrAmount, setQrAmount] = useState('');
  const [generatedPayload, setGeneratedPayload] = useState('');
  const [pastedPayload, setPastedPayload] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { showNotice } = useNotice();

  const selectedAccount =
    pixAccounts.find(account => account.id === selectedAccountId) ?? pixAccounts[0];

  // The same key is reused while the user retries an unchanged transfer.
  const transferIdempotencyKey = useMemo(
    () => newIdempotencyKey('pix'),
    [selectedAccountId, recipient, transferAmount, transferDescription, transferNonce],
  );

  useEffect(() => {
    const first = pixAccounts[0];
    if (!pixAccounts.some(account => account.id === selectedAccountId) && first) {
      setSelectedAccountId(first.id);
    }
  }, [pixAccounts, selectedAccountId]);

  const loadKeys = useCallback(
    async (accountId: string): Promise<void> => {
      if (!accountId) return;
      setLoadingKeys(true);
      try {
        const response = await apiFetch(`/pix/keys?accountId=${encodeURIComponent(accountId)}`);
        if (response.ok) {
          setKeys(await response.json());
        } else {
          showNotice({
            type: 'error',
            message: await readApiError(response, t.notices.genericFailure),
          });
        }
      } catch {
        setKeys([]);
      } finally {
        setLoadingKeys(false);
      }
    },
    [apiFetch, showNotice, t.notices.genericFailure],
  );

  useEffect(() => {
    if (selectedAccount?.id) {
      void loadKeys(selectedAccount.id);
    }
  }, [selectedAccount?.id, loadKeys]);

  const handleRegisterKey = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!selectedAccount) return;
    if (newKeyType !== 'random' && !newKeyValue.trim()) {
      setKeyValueError(t.notices.requiredField);
      showNotice({ type: 'error', message: t.notices.requiredField });
      return;
    }
    setKeyValueError(null);
    setRegistering(true);

    try {
      const response = await apiFetch('/pix/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: selectedAccount.id,
          keyType: newKeyType,
          ...(newKeyType === 'random' ? {} : { keyValue: newKeyValue }),
        }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }

      const created: CreatedPixKeyResponse = await response.json();
      await loadKeys(selectedAccount.id);
      setNewKeyValue('');
      if (created.status === 'pending_verification') {
        setPendingVerification({
          keyId: created.id,
          ...(created.verificationCode ? { demoCode: created.verificationCode } : {}),
        });
        setVerificationCode('');
      } else {
        showNotice({ type: 'ok', message: t.pix.keyRegistered });
      }
    } catch (error) {
      showNotice({ type: 'error', message: (error as Error).message });
    } finally {
      setRegistering(false);
    }
  };

  const handleVerifyKey = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!pendingVerification || !selectedAccount) return;
    if (!verificationCode.trim()) {
      setVerificationError(t.notices.requiredField);
      showNotice({ type: 'error', message: t.notices.requiredField });
      return;
    }
    setVerificationError(null);
    setVerifying(true);
    try {
      const response = await apiFetch(`/pix/keys/${pendingVerification.keyId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verificationCode }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }
      setPendingVerification(null);
      setVerificationCode('');
      await loadKeys(selectedAccount.id);
      showNotice({ type: 'ok', message: t.pix.keyVerified });
    } catch (error) {
      showNotice({ type: 'error', message: (error as Error).message });
    } finally {
      setVerifying(false);
    }
  };

  const handleDeleteKey = async (keyId: string): Promise<void> => {
    try {
      const response = await apiFetch(`/pix/keys/${keyId}`, { method: 'DELETE' });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }
      setKeys(previous => previous.filter(key => key.id !== keyId));
      if (pendingVerification?.keyId === keyId) {
        setPendingVerification(null);
      }
      showNotice({ type: 'ok', message: t.pix.keyRemoved });
    } catch (error) {
      showNotice({ type: 'error', message: (error as Error).message });
    }
  };

  const resolveRecipient = async (key: string): Promise<void> => {
    const trimmed = key.trim();
    if (!trimmed) return;
    setSearchingRecipient(true);
    setRecipient(null);

    try {
      const response = await apiFetch(`/pix/resolve?key=${encodeURIComponent(trimmed)}`);
      if (!response.ok) {
        throw new Error(
          response.status === 404
            ? t.pix.keyNotFound
            : await readApiError(response, t.pix.keyNotFound),
        );
      }
      setRecipient(await response.json());
    } catch (error) {
      showNotice({ type: 'error', message: (error as Error).message });
    } finally {
      setSearchingRecipient(false);
    }
  };

  const handleExecutePixTransfer = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!selectedAccount || !recipient) return;

    const amountMinor = parseMajorAmountToMinorUnits(transferAmount, PIX_CURRENCY);
    if (!amountMinor) {
      const errorMessage = transferAmount.trim()
        ? t.notices.invalidAmount
        : t.notices.requiredField;
      setTransferAmountError(errorMessage);
      showNotice({ type: 'error', message: errorMessage });
      return;
    }

    setTransferAmountError(null);
    setSending(true);
    try {
      const response = await apiFetch('/pix/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceAccountId: selectedAccount.id,
          pixKey: recipient.key,
          amount: amountMinor,
          idempotencyKey: transferIdempotencyKey,
          ...(transferDescription.trim() ? { description: transferDescription.trim() } : {}),
        }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.pix.settlementErrorFallback));
      }

      showNotice({
        type: 'ok',
        message: `${t.pix.successNotice} (${formatMoney(amountMinor, PIX_CURRENCY)} ${t.statement.toPrefix}${recipient.recipientName})`,
      });
      setRecipient(null);
      setSearchKeyInput('');
      setTransferAmount('');
      setTransferDescription('');
      setTransferNonce(nonce => nonce + 1);
      onTransferSuccess?.();
    } catch (error) {
      showNotice({ type: 'error', message: (error as Error).message });
    } finally {
      setSending(false);
    }
  };

  const handleGenerateQr = (event: React.FormEvent): void => {
    event.preventDefault();
    const key = keys.find(item => item.status === 'active');
    if (!key) {
      showNotice({ type: 'error', message: t.pix.noKeys });
      return;
    }

    let amount: string | undefined;
    if (qrAmount.trim()) {
      const minorUnits = parseMajorAmountToMinorUnits(qrAmount, PIX_CURRENCY);
      if (!minorUnits) {
        showNotice({ type: 'error', message: t.notices.invalidAmount });
        return;
      }
      amount = minorUnitsToDecimalString(minorUnits);
    }

    setGeneratedPayload(
      buildPixBrCode({
        key: key.keyValue,
        merchantName: holderName ?? 'NYX',
        merchantCity: 'SAO PAULO',
        ...(amount ? { amount } : {}),
      }),
    );
  };

  const handlePayWithCode = (): void => {
    try {
      const decoded = parsePixBrCode(pastedPayload);
      setSearchKeyInput(decoded.key);
      setTransferAmount(decoded.amount ?? '');
      setActiveTab('transfer');
      showNotice({ type: 'ok', message: t.pix.decodeNotice });
      void resolveRecipient(decoded.key);
    } catch {
      showNotice({ type: 'error', message: t.pix.invalidBrCode });
    }
  };

  const copyToClipboard = (text: string, id: string): void => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(id);
    showNotice({ type: 'ok', message: t.pix.copied });
    setTimeout(() => setCopiedKey(null), 2500);
  };

  const tabClass = (tab: 'transfer' | 'keys' | 'qr'): string =>
    `flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition active:scale-95 ${
      activeTab === tab
        ? 'bg-nyx-highlight/15 text-nyx-highlight border border-nyx-highlight/30'
        : 'text-nyx-muted hover:text-nyx-text hover:bg-nyx-card'
    }`;

  if (pixAccounts.length === 0) {
    return (
      <div className="p-10 rounded-xl bg-nyx-card border border-nyx-border text-center text-xs text-nyx-muted flex flex-col items-center gap-2">
        <PixIcon size={24} className="text-[#32BCAD]" />
        <span>{t.pix.noBrlAccounts}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Account Selector & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-nyx-card border border-nyx-border">
        <div>
          <div className="flex items-center gap-2">
            <PixIcon size={20} className="text-[#32BCAD] shrink-0" />
            <h2 className="text-sm font-semibold text-nyx-text">{t.pix.title}</h2>
          </div>
          <p className="text-xs text-nyx-muted mt-1">{t.pix.subtitle}</p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <label
            htmlFor="pix-acc-select"
            className="text-xs text-nyx-muted font-mono whitespace-nowrap"
          >
            {t.pix.originAccountLabel}:
          </label>
          <AccountSelect
            id="pix-acc-select"
            value={selectedAccount?.id ?? ''}
            onChange={accountId => {
              setSelectedAccountId(accountId);
              setPendingVerification(null);
            }}
            accounts={pixAccounts}
            size="sm"
            className="w-full sm:w-auto sm:min-w-[280px]"
          />
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-2 border-b border-nyx-border pb-2"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transfer'}
          onClick={() => setActiveTab('transfer')}
          className={tabClass('transfer')}
        >
          <TransferIcon size={14} />
          <span>{t.pix.tabTransfer}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'keys'}
          onClick={() => setActiveTab('keys')}
          className={tabClass('keys')}
        >
          <KeyIcon size={14} />
          <span>{t.pix.tabKeys}</span>
          {keys.length > 0 && (
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-nyx-card border border-nyx-border text-nyx-text">
              {keys.length}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'qr'}
          onClick={() => setActiveTab('qr')}
          className={tabClass('qr')}
        >
          <QrCodeIcon size={14} />
          <span>{t.pix.tabQr}</span>
        </button>
      </div>

      {/* TAB 1: TRANSFER VIA PIX */}
      {activeTab === 'transfer' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-semibold text-nyx-text">{t.pix.tabTransfer}</h3>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.recipientLookupHint}</p>
            </div>

            <div>
              <label htmlFor="pix-dest-key" className="block text-xs text-nyx-muted mb-1.5">
                {t.pix.keyValueLabel}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="pix-dest-key"
                    type="text"
                    value={searchKeyInput}
                    onChange={event => setSearchKeyInput(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void resolveRecipient(searchKeyInput);
                      }
                    }}
                    placeholder={t.pix.recipientKeyPlaceholder}
                    className="w-full h-9 pl-3 pr-8 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text font-mono focus:border-nyx-highlight focus:outline-none"
                  />
                  {searchKeyInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchKeyInput('');
                        setRecipient(null);
                      }}
                      className="absolute right-2.5 top-2.5 text-nyx-muted hover:text-nyx-text"
                      aria-label={t.settings.close}
                    >
                      <CloseIcon size={13} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void resolveRecipient(searchKeyInput)}
                  disabled={searchingRecipient || !searchKeyInput.trim()}
                  className="h-9 px-4 rounded-lg bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-xs font-medium text-nyx-text transition active:scale-95 disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                >
                  <SearchIcon size={14} />
                  <span>{searchingRecipient ? t.pix.searchingKey : t.pix.lookupButton}</span>
                </button>
              </div>
            </div>

            {recipient && (
              <form
                onSubmit={handleExecutePixTransfer}
                noValidate
                className="flex flex-col gap-4 animate-in fade-in"
              >
                <div className="p-4 rounded-xl bg-[#142328] border border-[#224840] flex flex-col gap-2.5 text-xs">
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#224840]/60">
                    <span className="font-semibold text-[#4ade80] flex items-center gap-1.5">
                      <CheckIcon size={14} />
                      {t.pix.recipientPreview}
                    </span>
                    <span className="font-mono text-[10px] text-[#4ade80] uppercase">
                      {t.pix.dictAuthenticated}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div>
                      <span className="text-nyx-muted block">{t.pix.recipient}</span>
                      <span className="text-nyx-text font-semibold text-xs">
                        {recipient.recipientName}
                      </span>
                    </div>
                    <div>
                      <span className="text-nyx-muted block">{t.pix.document}</span>
                      <span className="text-nyx-text">{recipient.documentMasked}</span>
                    </div>
                    <div>
                      <span className="text-nyx-muted block">{t.pix.bank}</span>
                      <span className="text-nyx-text">{recipient.bankName}</span>
                    </div>
                    <div>
                      <span className="text-nyx-muted block">{t.pix.account}</span>
                      <span className="text-nyx-text">{recipient.accountNumberMasked}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="pix-amount" className="block text-xs text-nyx-muted mb-1">
                    {t.pix.amountLabel}
                  </label>
                  <input
                    id="pix-amount"
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={transferAmount}
                    onChange={event => {
                      setTransferAmount(event.target.value);
                      if (transferAmountError) setTransferAmountError(null);
                    }}
                    aria-invalid={Boolean(transferAmountError)}
                    className={`w-full h-9 px-3 rounded-lg bg-nyx-sidebar border text-xs text-nyx-text font-mono tabular-nums focus:outline-none transition ${
                      transferAmountError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-nyx-border focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={transferAmountError} />
                </div>

                <div>
                  <label htmlFor="pix-desc" className="block text-xs text-nyx-muted mb-1">
                    {t.pix.descriptionLabel}
                  </label>
                  <input
                    id="pix-desc"
                    type="text"
                    maxLength={140}
                    value={transferDescription}
                    placeholder={t.pix.transferDescriptionDefault}
                    onChange={event => setTransferDescription(event.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:border-nyx-highlight focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={sending}
                  className="w-full h-10 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <PixIcon size={16} />
                  <span>{sending ? t.pix.sending : t.pix.confirmAndSend}</span>
                </button>
              </form>
            )}
          </div>

          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4 text-xs">
            <h3 className="text-sm font-semibold text-nyx-text">{t.pix.rulesTitle}</h3>
            <ul className="flex flex-col gap-2.5 text-nyx-muted leading-relaxed">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-nyx-highlight mt-1.5 shrink-0" />
                <span>
                  <strong className="text-nyx-text">{t.pix.ruleImmediateTitle}</strong>:{' '}
                  {t.pix.ruleImmediateDesc}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-nyx-highlight mt-1.5 shrink-0" />
                <span>
                  <strong className="text-nyx-text">{t.pix.ruleDictTitle}</strong>:{' '}
                  {t.pix.ruleDictDesc}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-nyx-highlight mt-1.5 shrink-0" />
                <span>
                  <strong className="text-nyx-text">{t.pix.ruleIdempotencyTitle}</strong>:{' '}
                  {t.pix.ruleIdempotencyDesc}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-nyx-highlight mt-1.5 shrink-0" />
                <span>{t.pix.brlOnlyNotice}</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* TAB 2: MY PIX KEYS */}
      {activeTab === 'keys' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-semibold text-nyx-text">{t.pix.registerKey}</h3>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.registerKeyHint}</p>
              <p className="text-[11px] text-nyx-muted mt-1.5">{t.pix.ownershipHint}</p>
            </div>

            <form onSubmit={handleRegisterKey} noValidate className="flex flex-col gap-3">
              <div>
                <label htmlFor="pix-type" className="block text-xs text-nyx-muted mb-1">
                  {t.pix.keyTypeLabel}
                </label>
                <select
                  id="pix-type"
                  value={newKeyType}
                  onChange={event => {
                    setNewKeyType(event.target.value as PixKeyType);
                    if (keyValueError) setKeyValueError(null);
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text focus:border-nyx-highlight focus:outline-none"
                >
                  <option value="cpf">{t.pix.keyTypeCpf}</option>
                  <option value="email">{t.pix.keyTypeEmail}</option>
                  <option value="phone">{t.pix.keyTypePhone}</option>
                  <option value="random">{t.pix.keyTypeRandom}</option>
                </select>
              </div>

              {newKeyType !== 'random' && (
                <div>
                  <label htmlFor="pix-val" className="block text-xs text-nyx-muted mb-1">
                    {t.pix.keyValueLabel}
                  </label>
                  <input
                    id="pix-val"
                    type="text"
                    value={newKeyValue}
                    onChange={event => {
                      setNewKeyValue(event.target.value);
                      if (keyValueError) setKeyValueError(null);
                    }}
                    aria-invalid={Boolean(keyValueError)}
                    placeholder={
                      newKeyType === 'cpf'
                        ? '000.000.000-00'
                        : newKeyType === 'email'
                          ? 'voce@exemplo.com'
                          : '+5511999999999'
                    }
                    className={`w-full h-9 px-3 rounded-lg bg-nyx-sidebar border text-xs text-nyx-text font-mono focus:outline-none transition ${
                      keyValueError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-nyx-border focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={keyValueError} />
                </div>
              )}

              <button
                type="submit"
                disabled={registering}
                className="mt-2 h-9 px-4 rounded-lg bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <PlusIcon size={14} />
                <span>{registering ? t.pix.registering : t.pix.registerButton}</span>
              </button>
            </form>

            {pendingVerification && (
              <form
                onSubmit={handleVerifyKey}
                noValidate
                className="p-4 rounded-xl bg-nyx-sidebar/80 border border-nyx-highlight/30 flex flex-col gap-3"
              >
                <div>
                  <h4 className="text-xs font-semibold text-nyx-text">{t.pix.verificationTitle}</h4>
                  <p className="text-[11px] text-nyx-muted mt-0.5">{t.pix.verificationHint}</p>
                  {pendingVerification.demoCode && (
                    <p className="text-[11px] text-amber-300 mt-1.5">
                      {t.pix.demoVerificationCode(pendingVerification.demoCode)}
                    </p>
                  )}
                </div>
                <label htmlFor="pix-verify-code" className="sr-only">
                  {t.pix.verificationCodeLabel}
                </label>
                <div>
                  <input
                    id="pix-verify-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={verificationCode}
                    onChange={event => {
                      setVerificationCode(event.target.value.replace(/\D/g, ''));
                      if (verificationError) setVerificationError(null);
                    }}
                    aria-invalid={Boolean(verificationError)}
                    placeholder={t.pix.verificationCodeLabel}
                    className={`w-full h-9 px-3 rounded-lg bg-nyx-card border text-xs text-nyx-text font-mono tracking-widest focus:outline-none transition ${
                      verificationError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-nyx-border focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={verificationError} />
                </div>
                <button
                  type="submit"
                  disabled={verifying || verificationCode.length !== 6}
                  className="h-9 px-4 rounded-lg bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition disabled:opacity-50"
                >
                  {verifying ? t.pix.verifying : t.pix.verifyButton}
                </button>
              </form>
            )}
          </div>

          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-nyx-text">{t.pix.myKeys}</h3>

            {loadingKeys ? (
              <div className="flex flex-col gap-2 animate-pulse">
                {[1, 2].map(placeholder => (
                  <div
                    key={placeholder}
                    className="h-14 rounded-xl bg-nyx-sidebar border border-nyx-border"
                  />
                ))}
              </div>
            ) : keys.length === 0 ? (
              <div className="p-8 text-center text-xs text-nyx-muted flex flex-col items-center justify-center gap-2">
                <KeyIcon size={20} className="text-nyx-muted opacity-50" />
                <span>{t.pix.noKeys}</span>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {keys.map(key => (
                  <div
                    key={key.id}
                    className="p-3.5 rounded-xl bg-nyx-sidebar/80 border border-nyx-border flex items-center justify-between gap-3 hover:border-nyx-highlight/30 transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-nyx-card border border-nyx-border flex items-center justify-center shrink-0 text-nyx-highlight">
                        <KeyIcon size={15} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-nyx-card border border-nyx-border text-nyx-muted">
                            {key.keyType}
                          </span>
                          <span className="text-xs font-mono font-medium text-nyx-text truncate">
                            {hideSensitiveData ? '••••••••••••' : key.keyValue}
                          </span>
                        </div>
                        <div className="text-[10px] text-nyx-muted mt-0.5 font-mono">
                          {key.status === 'pending_verification' ? (
                            <button
                              type="button"
                              className="text-amber-300 hover:underline"
                              onClick={() => setPendingVerification({ keyId: key.id })}
                            >
                              {t.pix.keyPending}
                            </button>
                          ) : (
                            t.pix.registeredAt(new Date(key.createdAt).toLocaleDateString())
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(key.keyValue, key.id)}
                        className="p-1.5 rounded-lg text-nyx-muted hover:text-nyx-text hover:bg-nyx-card transition"
                        title={copiedKey === key.id ? t.pix.copied : t.pix.copyCode}
                        aria-label={t.pix.copyCode}
                      >
                        {copiedKey === key.id ? (
                          <CheckIcon size={14} className="text-emerald-400" />
                        ) : (
                          <CopyIcon size={14} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteKey(key.id)}
                        className="p-1.5 rounded-lg text-nyx-muted hover:text-rose-400 hover:bg-rose-500/10 transition"
                        title={t.pix.removeKeyTooltip}
                        aria-label={t.pix.removeKeyTooltip}
                      >
                        <CloseIcon size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PIX COPIA E COLA / QR CODE */}
      {activeTab === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-semibold text-nyx-text">{t.pix.generateQr}</h3>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.generateQrHint}</p>
            </div>

            <form onSubmit={handleGenerateQr} noValidate className="flex flex-col gap-3">
              <div>
                <label htmlFor="qr-amount" className="block text-xs text-nyx-muted mb-1">
                  {t.pix.receiveAmountLabel}
                </label>
                <input
                  id="qr-amount"
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={qrAmount}
                  onChange={event => setQrAmount(event.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text font-mono tabular-nums focus:border-nyx-highlight focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition active:scale-95 flex items-center justify-center gap-2"
              >
                <QrCodeIcon size={15} />
                <span>{t.pix.generateQrButton}</span>
              </button>
            </form>

            {generatedPayload && (
              <div className="p-4 rounded-xl bg-nyx-sidebar border border-nyx-border flex flex-col gap-2.5 animate-in fade-in">
                <span className="text-xs font-semibold text-nyx-text">
                  {t.pix.copyPastePayload}
                </span>
                <div className="p-2.5 rounded-lg bg-nyx-card border border-nyx-border font-mono text-[11px] text-nyx-muted break-all">
                  {hideSensitiveData ? '••••••••••••••••••••••••••••••••' : generatedPayload}
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(generatedPayload, 'payload')}
                  className="self-end px-3 py-1.5 rounded-lg bg-nyx-card hover:bg-nyx-border border border-nyx-border text-xs font-medium text-nyx-text transition active:scale-95 flex items-center gap-1.5"
                >
                  {copiedKey === 'payload' ? (
                    <>
                      <CheckIcon size={13} className="text-emerald-400" />
                      <span className="text-emerald-400">{t.pix.copied}</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon size={13} />
                      <span>{t.pix.copyCode}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="p-5 rounded-xl bg-nyx-card border border-nyx-border flex flex-col gap-4">
            <div>
              <h3 className="text-sm font-semibold text-nyx-text">{t.pix.payQr}</h3>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.payQrHint}</p>
            </div>

            <label htmlFor="pix-paste-code" className="sr-only">
              {t.pix.payQr}
            </label>
            <textarea
              id="pix-paste-code"
              rows={4}
              value={pastedPayload}
              onChange={event => setPastedPayload(event.target.value)}
              placeholder={t.pix.payQrPlaceholder}
              className="w-full p-3 rounded-lg bg-nyx-sidebar border border-nyx-border text-xs text-nyx-text font-mono focus:border-nyx-highlight focus:outline-none resize-none"
            />

            <button
              type="button"
              onClick={handlePayWithCode}
              disabled={!pastedPayload.trim()}
              className="h-9 px-4 rounded-lg bg-nyx-sidebar hover:bg-nyx-border border border-nyx-border text-xs font-medium text-nyx-text transition active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <QrCodeIcon size={15} />
              <span>{t.pix.decodeAndProceed}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
