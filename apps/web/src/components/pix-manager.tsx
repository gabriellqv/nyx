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
const QUICK_AMOUNTS = ['20', '50', '100', '250'];
const PIX_TABS = ['transfer', 'qr', 'keys'] as const;
type PixTab = (typeof PIX_TABS)[number];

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

  const [activeTab, setActiveTab] = useState<PixTab>('transfer');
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
  const [searchKeyError, setSearchKeyError] = useState<string | null>(null);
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
    if (!trimmed) {
      setSearchKeyError(t.notices.requiredField);
      return;
    }
    setSearchKeyError(null);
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

  const keyTypeLabel = (type: PixKeyType): string => {
    if (type === 'cpf') return t.pix.keyTypeCpf;
    if (type === 'email') return t.pix.keyTypeEmail;
    if (type === 'phone') return t.pix.keyTypePhone;
    return t.pix.keyTypeRandom;
  };

  const keyTypeOptions: Array<{ value: PixKeyType; label: string }> = [
    { value: 'cpf', label: t.pix.keyTypeCpf },
    { value: 'email', label: t.pix.keyTypeEmail },
    { value: 'phone', label: t.pix.keyTypePhone },
    { value: 'random', label: t.pix.keyTypeRandom },
  ];

  const activeTabIndex = PIX_TABS.indexOf(activeTab);

  if (pixAccounts.length === 0) {
    return (
      <div className="max-w-xl mx-auto w-full p-10 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] text-center text-xs text-nyx-muted flex flex-col items-center gap-3">
        <PixIcon size={28} className="text-[#32BCAD]" />
        <span>{t.pix.noBrlAccounts}</span>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto w-full flex flex-col gap-5">
      {/* Flat Mobile-First Header */}
      <div className="flex flex-col gap-3.5">
        <div>
          <div className="flex items-center gap-2.5">
            <PixIcon size={22} className="text-[#32BCAD] shrink-0" />
            <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
              {t.pix.title}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-nyx-muted mt-1">{t.pix.subtitle}</p>
        </div>

        <AccountSelect
          id="pix-acc-select"
          value={selectedAccount?.id ?? ''}
          onChange={accountId => {
            setSelectedAccountId(accountId);
            setPendingVerification(null);
          }}
          accounts={pixAccounts}
          aria-label={t.pix.originAccountLabel}
          className="w-full"
        />
      </div>

      {/* Single-Row Sliding Segmented Control */}
      <div
        className="relative grid grid-cols-3 p-1 rounded-2xl bg-[#141526] border border-white/[0.07]"
        role="tablist"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl bg-[#222340] border border-white/[0.09] shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
        />

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transfer'}
          onClick={() => setActiveTab('transfer')}
          className={`relative z-10 h-10 px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-200 ${
            activeTab === 'transfer'
              ? 'text-white font-semibold'
              : 'text-nyx-muted hover:text-white'
          }`}
        >
          <TransferIcon size={14} className="shrink-0" />
          <span className="truncate">{t.pix.tabTransfer}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'qr'}
          onClick={() => setActiveTab('qr')}
          className={`relative z-10 h-10 px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-200 ${
            activeTab === 'qr' ? 'text-white font-semibold' : 'text-nyx-muted hover:text-white'
          }`}
        >
          <QrCodeIcon size={14} className="shrink-0" />
          <span className="truncate">{t.pix.tabQr}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'keys'}
          onClick={() => setActiveTab('keys')}
          className={`relative z-10 h-10 px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-200 ${
            activeTab === 'keys' ? 'text-white font-semibold' : 'text-nyx-muted hover:text-white'
          }`}
        >
          <KeyIcon size={14} className="shrink-0" />
          <span className="truncate">{t.pix.tabKeys}</span>
          {keys.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] leading-none bg-white/[0.08] text-nyx-text tabular-nums">
              {keys.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: SEND PIX */}
      {activeTab === 'transfer' && (
        <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-5">
          {!recipient ? (
            <form
              onSubmit={event => {
                event.preventDefault();
                void resolveRecipient(searchKeyInput);
              }}
              noValidate
              className="flex flex-col gap-4"
            >
              <div>
                <label
                  htmlFor="pix-dest-key"
                  className="block text-base font-semibold text-white tracking-tight"
                >
                  {t.pix.recipientLookupHint}
                </label>
                <div className="relative mt-3">
                  <input
                    id="pix-dest-key"
                    type="text"
                    value={searchKeyInput}
                    onChange={event => {
                      setSearchKeyInput(event.target.value);
                      if (searchKeyError) setSearchKeyError(null);
                    }}
                    aria-invalid={Boolean(searchKeyError)}
                    placeholder={t.pix.recipientKeyPlaceholder}
                    className={`w-full h-12 pl-4 pr-10 rounded-xl bg-[#111222] border text-sm text-white placeholder:text-nyx-muted/70 focus:outline-none transition ${
                      searchKeyError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                  {searchKeyInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchKeyInput('');
                        setSearchKeyError(null);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-nyx-muted hover:text-white transition"
                      aria-label={t.settings.close}
                    >
                      <CloseIcon size={15} />
                    </button>
                  )}
                </div>
                <FieldError message={searchKeyError} />
              </div>

              <button
                type="submit"
                disabled={searchingRecipient}
                className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50"
              >
                {searchingRecipient ? t.pix.searchingKey : t.pix.lookupButton}
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleExecutePixTransfer}
              noValidate
              className="flex flex-col gap-5 animate-in fade-in"
            >
              {/* Recipient Summary */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-nyx-primary/20 border border-nyx-highlight/25 flex items-center justify-center text-sm font-semibold text-nyx-highlight shrink-0">
                    {recipient.recipientName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {recipient.recipientName}
                    </div>
                    <div className="text-xs text-nyx-muted truncate mt-0.5">
                      {recipient.bankName} · {recipient.documentMasked}
                    </div>
                    <div className="text-[11px] text-nyx-muted/80 font-mono mt-0.5">
                      {t.pix.account} {recipient.accountNumberMasked}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setRecipient(null);
                    setTransferAmountError(null);
                  }}
                  className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition shrink-0"
                  aria-label={t.settings.close}
                >
                  <CloseIcon size={16} />
                </button>
              </div>

              {/* Amount Input */}
              <div>
                <label
                  htmlFor="pix-amount"
                  className="block text-xs font-medium text-nyx-muted mb-2"
                >
                  {t.pix.amountLabel}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-medium text-nyx-muted select-none">
                    R$
                  </span>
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
                    className={`w-full h-14 pl-12 pr-4 rounded-xl bg-[#111222] border text-2xl font-semibold text-white tabular-nums placeholder:text-nyx-muted/50 focus:outline-none transition ${
                      transferAmountError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                </div>
                <FieldError message={transferAmountError} />

                <div className="grid grid-cols-4 gap-2 mt-3">
                  {QUICK_AMOUNTS.map(value => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setTransferAmount(value);
                        if (transferAmountError) setTransferAmountError(null);
                      }}
                      className="h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-xs font-medium text-nyx-text hover:text-white tabular-nums transition active:scale-95"
                    >
                      R$ {value}
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Message */}
              <div>
                <label
                  htmlFor="pix-desc"
                  className="block text-xs font-medium text-nyx-muted mb-1.5"
                >
                  {t.pix.descriptionLabel}
                </label>
                <input
                  id="pix-desc"
                  type="text"
                  maxLength={140}
                  value={transferDescription}
                  placeholder={t.pix.transferDescriptionDefault}
                  onChange={event => setTransferDescription(event.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#111222] border border-white/[0.08] text-sm text-white placeholder:text-nyx-muted/60 focus:border-nyx-highlight focus:outline-none transition"
                />
              </div>

              <button
                type="submit"
                disabled={sending}
                className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <PixIcon size={16} />
                <span>{sending ? t.pix.sending : t.pix.confirmAndSend}</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: COPY & PASTE / QR */}
      {activeTab === 'qr' && (
        <div className="flex flex-col gap-4">
          <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-3.5">
            <div>
              <h2 className="text-sm font-semibold text-white">{t.pix.payQr}</h2>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.payQrHint}</p>
            </div>

            <label htmlFor="pix-paste-code" className="sr-only">
              {t.pix.payQr}
            </label>
            <textarea
              id="pix-paste-code"
              rows={3}
              value={pastedPayload}
              onChange={event => setPastedPayload(event.target.value)}
              placeholder={t.pix.payQrPlaceholder}
              className="w-full p-3.5 rounded-xl bg-[#111222] border border-white/[0.08] text-xs text-white font-mono placeholder:font-sans placeholder:text-nyx-muted/60 focus:border-nyx-highlight focus:outline-none resize-none transition"
            />

            <button
              type="button"
              onClick={handlePayWithCode}
              disabled={!pastedPayload.trim()}
              className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50"
            >
              {t.pix.decodeAndProceed}
            </button>
          </div>

          <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-3.5">
            <div>
              <h2 className="text-sm font-semibold text-white">{t.pix.generateQr}</h2>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.generateQrHint}</p>
            </div>

            <form onSubmit={handleGenerateQr} noValidate className="flex flex-col gap-3">
              <div>
                <label
                  htmlFor="qr-amount"
                  className="block text-xs font-medium text-nyx-muted mb-1.5"
                >
                  {t.pix.receiveAmountLabel}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-nyx-muted select-none">
                    R$
                  </span>
                  <input
                    id="qr-amount"
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={qrAmount}
                    onChange={event => setQrAmount(event.target.value)}
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#111222] border border-white/[0.08] text-sm text-white tabular-nums placeholder:text-nyx-muted/60 focus:border-nyx-highlight focus:outline-none transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-white text-xs font-semibold transition active:scale-[0.98] flex items-center justify-center gap-2"
              >
                <QrCodeIcon size={15} />
                <span>{t.pix.generateQrButton}</span>
              </button>
            </form>

            {generatedPayload && (
              <div className="pt-3 border-t border-white/[0.07] flex flex-col gap-3 animate-in fade-in">
                <span className="text-xs font-medium text-nyx-muted">{t.pix.copyPastePayload}</span>
                <div className="p-3 rounded-xl bg-[#111222] border border-white/[0.08] font-mono text-[11px] text-nyx-text break-all">
                  {hideSensitiveData ? '••••••••••••••••••••••••••••••••' : generatedPayload}
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(generatedPayload, 'payload')}
                  className="w-full h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-white transition active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  {copiedKey === 'payload' ? (
                    <>
                      <CheckIcon size={14} className="text-emerald-400" />
                      <span className="text-emerald-400">{t.pix.copied}</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon size={14} />
                      <span>{t.pix.copyCode}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MY PIX KEYS */}
      {activeTab === 'keys' && (
        <div className="flex flex-col gap-4">
          {/* Existing Keys List First (Mobile-First) */}
          <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-white">{t.pix.myKeys}</h2>

            {loadingKeys ? (
              <div className="flex flex-col gap-2.5 animate-pulse">
                {[1, 2].map(placeholder => (
                  <div
                    key={placeholder}
                    className="h-14 rounded-xl bg-white/[0.04] border border-white/[0.06]"
                  />
                ))}
              </div>
            ) : keys.length === 0 ? (
              <p className="py-6 text-center text-xs text-nyx-muted">{t.pix.noKeys}</p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {keys.map(key => (
                  <li
                    key={key.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-nyx-highlight shrink-0">
                          {keyTypeLabel(key.keyType)}
                        </span>
                        <span className="text-xs font-mono text-white truncate">
                          {hideSensitiveData ? '••••••••••••' : key.keyValue}
                        </span>
                      </div>
                      <div className="text-[11px] text-nyx-muted mt-0.5">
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

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyToClipboard(key.keyValue, key.id)}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-nyx-muted hover:text-white hover:bg-white/[0.06] transition"
                        title={copiedKey === key.id ? t.pix.copied : t.pix.copyCode}
                        aria-label={t.pix.copyCode}
                      >
                        {copiedKey === key.id ? (
                          <CheckIcon size={15} className="text-emerald-400" />
                        ) : (
                          <CopyIcon size={15} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteKey(key.id)}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-nyx-muted hover:text-rose-400 hover:bg-rose-500/10 transition"
                        title={t.pix.removeKeyTooltip}
                        aria-label={t.pix.removeKeyTooltip}
                      >
                        <CloseIcon size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Register New Key */}
          <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-4">
            <div>
              <h2 className="text-sm font-semibold text-white">{t.pix.registerKey}</h2>
              <p className="text-xs text-nyx-muted mt-0.5">{t.pix.registerKeyHint}</p>
            </div>

            <form onSubmit={handleRegisterKey} noValidate className="flex flex-col gap-3.5">
              <div
                className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                role="radiogroup"
                aria-label={t.pix.keyTypeLabel}
              >
                {keyTypeOptions.map(option => {
                  const selected = newKeyType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setNewKeyType(option.value);
                        if (keyValueError) setKeyValueError(null);
                      }}
                      className={`h-10 px-3 rounded-xl text-xs font-medium border transition active:scale-[0.98] ${
                        selected
                          ? 'bg-nyx-highlight/15 border-nyx-highlight/50 text-white font-semibold'
                          : 'bg-[#111222] border-white/[0.07] text-nyx-muted hover:text-white hover:border-white/[0.15]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {newKeyType !== 'random' && (
                <div>
                  <label
                    htmlFor="pix-val"
                    className="block text-xs font-medium text-nyx-muted mb-1.5"
                  >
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
                    className={`w-full h-12 px-4 rounded-xl bg-[#111222] border text-sm text-white font-mono placeholder:text-nyx-muted/60 focus:outline-none transition ${
                      keyValueError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={keyValueError} />
                </div>
              )}

              <p className="text-[11px] text-nyx-muted leading-relaxed">{t.pix.ownershipHint}</p>

              <button
                type="submit"
                disabled={registering}
                className="w-full h-12 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <PlusIcon size={16} />
                <span>{registering ? t.pix.registering : t.pix.registerButton}</span>
              </button>
            </form>

            {pendingVerification && (
              <form
                onSubmit={handleVerifyKey}
                noValidate
                className="pt-4 border-t border-white/[0.08] flex flex-col gap-3"
              >
                <div>
                  <h3 className="text-xs font-semibold text-white">{t.pix.verificationTitle}</h3>
                  <p className="text-xs text-nyx-muted mt-0.5">{t.pix.verificationHint}</p>
                  {pendingVerification.demoCode && (
                    <p className="text-xs text-amber-300 mt-1.5">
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
                    className={`w-full h-12 px-4 rounded-xl bg-[#111222] border text-sm text-white font-mono tracking-widest focus:outline-none transition ${
                      verificationError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={verificationError} />
                </div>
                <button
                  type="submit"
                  disabled={verifying || verificationCode.length !== 6}
                  className="w-full h-11 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-sm font-semibold transition disabled:opacity-50"
                >
                  {verifying ? t.pix.verifying : t.pix.verifyButton}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
