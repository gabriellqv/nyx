'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AccountResponse,
  CardCredentialsResponse,
  CardResponse,
  CardStatus,
  CardTransactionResponse,
  IssuedCardResponse,
  MerchantCategory,
} from '@nyx/contracts';
import { useI18n } from '../lib/i18n';
import { usePrivacy } from '../lib/privacy';
import { useNotice } from './shell/notice';
import { readApiError, type ApiFetch } from '../lib/api';
import { parseMajorAmountToMinorUnits } from '../lib/money';
import { NyxLogo } from './nyx-logo';
import { AccountSelect } from './account-select';
import { FieldError } from './field-error';
import {
  AlertIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  CreditCardIcon,
  EyeIcon,
  EyeOffIcon,
  FlipIcon,
  LockIcon,
  PlusIcon,
  ShieldCheckIcon,
  SlidersIcon,
  UnlockIcon,
} from './icons';

/** Mirrors the API policy maximum (R$ 50.000,00) so the form can explain it up front. */
const MAX_DAILY_LIMIT_MINOR_UNITS = '5000000';

const CATEGORY_COLORS: Record<MerchantCategory, string> = {
  software: 'bg-nyx-primary',
  dining: 'bg-nyx-highlight',
  travel: 'bg-[#38bdf8]',
  retail: 'bg-[#f59e0b]',
  services: 'bg-[#4ade80]',
};

interface IssuedCredentials {
  cardNumber: string;
  cvv: string;
}

export interface CardsManagerProps {
  accounts: AccountResponse[];
  apiFetch: ApiFetch;
  isAdmin?: boolean;
}

function formatCardNumber(cardNumber: string): string {
  return cardNumber.replace(/(\d{4})(?=\d)/g, '$1  ');
}

function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function CardsManager({
  accounts,
  apiFetch,
  isAdmin = false,
}: CardsManagerProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();
  const { hideSensitiveData, setHideSensitiveData } = usePrivacy();

  const [cards, setCards] = useState<CardResponse[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [transactions, setTransactions] = useState<CardTransactionResponse[]>([]);
  const [issuedCredentials, setIssuedCredentials] = useState<Record<string, IssuedCredentials>>({});
  const [showSensitiveData, setShowSensitiveData] = useState(false);
  const [loadingCredentials, setLoadingCredentials] = useState(false);
  const [isCardFlipped, setIsCardFlipped] = useState(false);
  const { showNotice } = useNotice();
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [isNewCardModalOpen, setIsNewCardModalOpen] = useState(false);
  const [isAdjustLimitModalOpen, setIsAdjustLimitModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [newCardType, setNewCardType] = useState<'virtual' | 'physical'>('virtual');
  const [newCardLimit, setNewCardLimit] = useState('1000');
  const [newCardHolder, setNewCardHolder] = useState('');
  const [newCardHolderError, setNewCardHolderError] = useState<string | null>(null);
  const [newCardLimitError, setNewCardLimitError] = useState<string | null>(null);
  const [adjustedLimitInput, setAdjustedLimitInput] = useState('');
  const [adjustedLimitError, setAdjustedLimitError] = useState<string | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter(account => account.status === 'active'),
    [accounts],
  );

  useEffect(() => {
    const first = activeAccounts[0];
    if (!selectedAccountId && first) {
      setSelectedAccountId(first.id);
    }
  }, [activeAccounts, selectedAccountId]);

  const loadCards = useCallback(async (): Promise<void> => {
    setLoadingCards(true);
    try {
      const response = await apiFetch('/cards');
      if (!response.ok) {
        showNotice({ type: 'error', message: t.cards.loadFailed });
        return;
      }
      const data: CardResponse[] = await response.json();
      setCards(data);
      setSelectedCardId(current =>
        data.some(card => card.id === current) ? current : (data[0]?.id ?? ''),
      );
    } catch {
      showNotice({ type: 'error', message: t.cards.loadFailed });
    } finally {
      setLoadingCards(false);
    }
  }, [apiFetch, t.cards.loadFailed]);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const activeCard: CardResponse | undefined =
    cards.find(card => card.id === selectedCardId) ?? cards[0];
  const activeCardId = activeCard?.id;

  useEffect(() => {
    if (!activeCardId) {
      setTransactions([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await apiFetch(`/cards/${activeCardId}/transactions`);
        if (!cancelled && response.ok) {
          setTransactions(await response.json());
        }
      } catch {
        if (!cancelled) setTransactions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCardId, apiFetch]);

  const currency = activeCard?.currency ?? 'BRL';
  const credentials = activeCard ? issuedCredentials[activeCard.id] : undefined;

  const todaysApproved = useMemo(() => {
    const since = startOfUtcDay().getTime();
    return transactions.filter(
      transaction =>
        transaction.status === 'approved' && new Date(transaction.createdAt).getTime() >= since,
    );
  }, [transactions]);

  const spentToday = todaysApproved.reduce(
    (total, transaction) => total + BigInt(transaction.amount),
    0n,
  );
  const dailyLimit = activeCard ? BigInt(activeCard.dailyLimit) : 0n;
  const availableToday = dailyLimit > spentToday ? dailyLimit - spentToday : 0n;
  const spendPercent =
    dailyLimit > 0n ? Math.min(100, Number((spentToday * 1000n) / dailyLimit) / 10) : 0;

  const categoryTotals = useMemo(() => {
    const totals = new Map<MerchantCategory, bigint>();
    for (const transaction of todaysApproved) {
      totals.set(
        transaction.merchantCategory,
        (totals.get(transaction.merchantCategory) ?? 0n) + BigInt(transaction.amount),
      );
    }
    return [...totals.entries()]
      .sort(([, left], [, right]) => (right > left ? 1 : right < left ? -1 : 0))
      .map(([category, total]) => ({
        category,
        total,
        percent: spentToday > 0n ? Number((total * 1000n) / spentToday) / 10 : 0,
      }));
  }, [todaysApproved, spentToday]);

  const replaceCard = (updated: CardResponse): void => {
    setCards(previous => previous.map(card => (card.id === updated.id ? updated : card)));
  };

  const updateStatus = async (status: CardStatus): Promise<void> => {
    if (!activeCard) return;

    setIsSubmitting(true);
    try {
      const response = await apiFetch(`/cards/${activeCard.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }
      replaceCard(await response.json());
      showNotice({ type: 'ok', message: t.cards.statusUpdated });
    } catch (error) {
      showNotice({ type: 'error', message: t.cards.actionFailed((error as Error).message) });
    } finally {
      setIsSubmitting(false);
      setIsCancelModalOpen(false);
    }
  };

  const handleOpenAdjustLimit = (): void => {
    if (!activeCard) return;
    setAdjustedLimitInput((Number(activeCard.dailyLimit) / 100).toFixed(2));
    setAdjustedLimitError(null);
    setIsAdjustLimitModalOpen(true);
  };

  const handleSaveLimit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (!activeCard) return;
    const dailyLimitMinor = parseMajorAmountToMinorUnits(adjustedLimitInput, currency);
    if (!dailyLimitMinor) {
      const errorMessage = adjustedLimitInput.trim()
        ? t.notices.invalidAmount
        : t.notices.requiredField;
      setAdjustedLimitError(errorMessage);
      showNotice({ type: 'error', message: errorMessage });
      return;
    }
    setAdjustedLimitError(null);

    setIsSubmitting(true);
    try {
      const response = await apiFetch(`/cards/${activeCard.id}/limit`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dailyLimit: dailyLimitMinor }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }
      replaceCard(await response.json());
      setIsAdjustLimitModalOpen(false);
      showNotice({ type: 'ok', message: t.cards.limitUpdated });
    } catch (error) {
      showNotice({ type: 'error', message: t.cards.actionFailed((error as Error).message) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateCard = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const account = activeAccounts.find(item => item.id === selectedAccountId);
    if (!account) return;

    let hasError = false;
    if (!newCardHolder.trim()) {
      setNewCardHolderError(t.notices.requiredField);
      hasError = true;
    } else {
      setNewCardHolderError(null);
    }

    const dailyLimitMinor = parseMajorAmountToMinorUnits(newCardLimit, account.currency);
    if (!dailyLimitMinor) {
      const errorMessage = newCardLimit.trim() ? t.notices.invalidAmount : t.notices.requiredField;
      setNewCardLimitError(errorMessage);
      hasError = true;
    } else {
      setNewCardLimitError(null);
    }

    if (hasError || !dailyLimitMinor) {
      showNotice({
        type: 'error',
        message: !newCardHolder.trim()
          ? t.notices.requiredField
          : newCardLimit.trim()
            ? t.notices.invalidAmount
            : t.notices.requiredField,
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiFetch('/cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: account.id,
          holderName: newCardHolder.trim().toUpperCase(),
          type: newCardType,
          dailyLimit: dailyLimitMinor,
        }),
      });
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }

      const issued: IssuedCardResponse = await response.json();
      const { cardNumber, cvv, ...card } = issued;
      setCards(previous => [card, ...previous]);
      setIssuedCredentials(previous => ({ ...previous, [card.id]: { cardNumber, cvv } }));
      setSelectedCardId(card.id);
      setShowSensitiveData(true);
      setIsCardFlipped(false);
      setIsNewCardModalOpen(false);
      setNewCardHolder('');
      showNotice({
        type: 'ok',
        message: `${t.cards.cardIssued} ${t.cards.issuedCredentialsNotice}`,
      });
    } catch (error) {
      showNotice({ type: 'error', message: t.cards.actionFailed((error as Error).message) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyPan = (): void => {
    if (!credentials) return;
    void navigator.clipboard.writeText(credentials.cardNumber);
    setCopyFeedback(t.cards.copyFeedback);
    showNotice({ type: 'ok', message: t.cards.copyFeedback });
    setTimeout(() => setCopyFeedback(null), 2500);
  };

  const isShowingCardDetails = showSensitiveData && !hideSensitiveData && Boolean(credentials);

  const handleToggleSensitiveData = async (): Promise<void> => {
    if (!activeCard || activeCard.status === 'cancelled') return;

    if (isShowingCardDetails) {
      setShowSensitiveData(false);
      return;
    }

    if (hideSensitiveData) {
      setHideSensitiveData(false);
    }

    if (credentials) {
      setShowSensitiveData(true);
      return;
    }

    setLoadingCredentials(true);
    try {
      const response = await apiFetch(`/cards/${activeCard.id}/credentials`);
      if (!response.ok) {
        throw new Error(await readApiError(response, t.notices.genericFailure));
      }
      const data: CardCredentialsResponse = await response.json();
      setIssuedCredentials(previous => ({
        ...previous,
        [activeCard.id]: { cardNumber: data.cardNumber, cvv: data.cvv },
      }));
      setShowSensitiveData(true);
    } catch (error) {
      showNotice({ type: 'error', message: t.cards.actionFailed((error as Error).message) });
    } finally {
      setLoadingCredentials(false);
    }
  };

  const blockedByBank =
    activeCard?.status === 'blocked' && activeCard.blockedBy !== 'customer' && !isAdmin;

  return (
    <div className="flex flex-col gap-8 text-xs text-nyx-text">
      {/* Header with Title and Action Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-lg bg-nyx-card border border-nyx-border">
        <div>
          <div className="flex items-center gap-2">
            <CreditCardIcon size={20} className="text-nyx-highlight" />
            <h2 className="text-base font-semibold text-nyx-text">{t.cards.title}</h2>
          </div>
          <p className="text-xs text-nyx-muted mt-1 leading-relaxed max-w-2xl">
            {t.cards.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewCardModalOpen(true)}
          disabled={activeAccounts.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition self-start sm:self-auto shadow-lg shadow-purple-950/30 disabled:opacity-50"
        >
          <PlusIcon size={14} />
          <span>{t.cards.newCardButton}</span>
        </button>
      </div>

      {loadingCards && cards.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-7 h-64 rounded-2xl bg-nyx-card border border-nyx-border" />
          <div className="lg:col-span-5 h-64 rounded-lg bg-nyx-card border border-nyx-border" />
        </div>
      ) : cards.length === 0 || !activeCard ? (
        <div className="p-12 rounded-2xl bg-nyx-card border border-nyx-border flex flex-col items-center justify-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#7963B5]/15 border border-[#7963B5]/30 flex items-center justify-center text-nyx-highlight shadow-lg shadow-purple-950/20">
            <CreditCardIcon size={32} />
          </div>
          <div className="max-w-md">
            <h3 className="text-base font-semibold text-nyx-text">{t.cards.noCardsYetTitle}</h3>
            <p className="text-xs text-nyx-muted mt-1 leading-relaxed">
              {t.cards.noCardsYetDescription}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsNewCardModalOpen(true)}
            disabled={activeAccounts.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-medium transition shadow-lg shadow-purple-950/30 active:scale-95 disabled:opacity-50"
          >
            <PlusIcon size={16} />
            <span>{t.cards.issueFirstCard}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Card and Primary Controls */}
          <div className="lg:col-span-7 flex flex-col gap-6">
            {/* Card Selector Chips */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {cards.map(card => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => {
                    setSelectedCardId(card.id);
                    setIsCardFlipped(false);
                    setShowSensitiveData(false);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition whitespace-nowrap flex items-center gap-2 active:scale-[0.98] ${
                    card.id === activeCard.id
                      ? 'bg-nyx-card border-nyx-highlight text-nyx-highlight shadow-sm'
                      : 'bg-nyx-sidebar/60 border-nyx-border text-nyx-muted hover:text-nyx-text hover:bg-nyx-sidebar'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      card.status === 'active'
                        ? 'bg-[#4ade80]'
                        : card.status === 'blocked'
                          ? 'bg-[#fbbf24]'
                          : 'bg-[#6b7280]'
                    }`}
                  />
                  <span>
                    {card.type === 'virtual' ? t.cards.virtualBadge : t.cards.physicalBadge}
                  </span>
                  <span className="font-mono text-[11px] opacity-75">
                    {hideSensitiveData ? '•••• ••••' : `•••• ${card.cardNumberMasked.slice(-4)}`}
                  </span>
                </button>
              ))}
            </div>

            {/* Flippable Card */}
            <div className="relative group/card perspective-1000 w-full max-w-md mx-auto aspect-[1.586/1]">
              <div
                className={`w-full h-full relative transition-transform duration-700 transform-style-3d cursor-pointer select-none ${
                  isCardFlipped ? 'rotate-y-180' : ''
                }`}
                onClick={() => setIsCardFlipped(!isCardFlipped)}
                title={isCardFlipped ? t.cards.flipCardBack : t.cards.flipCard}
              >
                {/* FRONT FACE */}
                <div
                  className={`absolute inset-0 rounded-2xl p-6 sm:p-7 flex flex-col justify-between text-white backface-hidden overflow-hidden shadow-2xl transition-all duration-300 ${
                    activeCard.status === 'active'
                      ? 'border border-[#7963b5]/60 shadow-[#1f1738]'
                      : 'border border-[#523d24]/60 shadow-black/60 opacity-80'
                  }`}
                  style={{
                    background:
                      activeCard.status === 'active'
                        ? 'linear-gradient(135deg, #2e1d5a 0%, #191b35 55%, #101021 100%)'
                        : 'linear-gradient(135deg, #24222f 0%, #171822 55%, #0f1017 100%)',
                  }}
                >
                  <div className="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-[#7963b5]/15 blur-2xl pointer-events-none" />
                  <div className="absolute -bottom-16 -left-16 w-52 h-52 rounded-full bg-[#b8a5e8]/10 blur-3xl pointer-events-none" />

                  <div className="flex items-start justify-between z-10">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-7 rounded bg-gradient-to-br from-[#e0c38c] via-[#f7e7c4] to-[#ab8b4b] p-0.5 shadow-sm border border-[#ab8b4b]/50 flex items-center justify-center">
                        <div className="w-full h-full border border-black/20 rounded-[2px] flex items-center justify-around opacity-60">
                          <div className="w-1/3 h-full border-r border-black/30" />
                          <div className="w-1/3 h-full border-r border-black/30" />
                        </div>
                      </div>
                      <svg
                        className="w-4 h-4 text-nyx-muted/80"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        aria-hidden="true"
                      >
                        <path d="M8.5 16.5a5 5 0 0 1 0-7" />
                        <path d="M12 19a8.5 8.5 0 0 1 0-14" />
                        <path d="M15.5 21.5a12 12 0 0 1 0-19" />
                      </svg>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono tracking-wider uppercase font-semibold ${
                          activeCard.type === 'virtual'
                            ? 'bg-[#7963b5]/30 text-[#d8b4fe] border border-[#7963b5]/40'
                            : 'bg-[#b8a5e8]/20 text-[#e5e0f0] border border-[#b8a5e8]/30'
                        }`}
                      >
                        {activeCard.type === 'virtual'
                          ? t.cards.virtualBadge
                          : t.cards.physicalBadge}
                      </span>
                      <NyxLogo height={18} variant="wordmark" />
                    </div>
                  </div>

                  <div className="my-auto z-10">
                    <span className="text-[11px] text-nyx-muted block tracking-wide">
                      {t.cards.availableSpend}
                    </span>
                    <span className="text-2xl sm:text-3xl font-semibold tracking-tight text-white font-sans mt-0.5 block tabular-nums">
                      {hideSensitiveData ? (
                        <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                      ) : (
                        formatMoney(availableToday, currency)
                      )}
                    </span>
                  </div>

                  <div className="flex flex-col gap-3 z-10">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-base sm:text-lg tracking-widest text-[#e5e0f0] select-all">
                        {hideSensitiveData
                          ? '••••  ••••  ••••  ••••'
                          : showSensitiveData && credentials
                            ? formatCardNumber(credentials.cardNumber)
                            : `••••  ••••  ••••  ${activeCard.cardNumberMasked.slice(-4)}`}
                      </span>
                      {credentials && !hideSensitiveData && (
                        <button
                          type="button"
                          onClick={event => {
                            event.stopPropagation();
                            handleCopyPan();
                          }}
                          className="p-1.5 rounded hover:bg-white/10 text-nyx-muted hover:text-white transition active:scale-95"
                          title={t.cards.copyPanTooltip}
                          aria-label={t.cards.copyPanTooltip}
                        >
                          <CopyIcon size={14} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-[1fr_75px_50px] gap-3 items-end text-[11px] font-mono border-t border-white/10 pt-2.5 h-11 shrink-0">
                      <div className="min-w-0">
                        <span className="text-nyx-muted text-[10px] block uppercase tracking-wider leading-none mb-1">
                          {t.cards.cardHolder}
                        </span>
                        <span className="font-medium tracking-wide truncate block uppercase leading-tight">
                          {activeCard.holderName}
                        </span>
                      </div>
                      <div className="text-right shrink-0 w-[75px]">
                        <span className="text-nyx-muted text-[10px] block uppercase tracking-wider leading-none mb-1">
                          {t.cards.expiryDate}
                        </span>
                        <span className="tabular-nums font-medium block leading-tight">
                          {hideSensitiveData ? '••/••' : activeCard.expirationDate}
                        </span>
                      </div>
                      <div className="text-right shrink-0 w-[50px]">
                        <span className="text-nyx-muted text-[10px] block uppercase tracking-wider leading-none mb-1">
                          {t.cards.cvv}
                        </span>
                        <span className="tabular-nums font-medium block leading-tight">
                          {!hideSensitiveData && showSensitiveData && credentials
                            ? credentials.cvv
                            : '•••'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {activeCard.status !== 'active' && (
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center z-20 rounded-2xl">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#292218] border border-[#523d24] text-[#fbbf24] text-xs font-medium">
                        <LockIcon size={14} />
                        <span>
                          {activeCard.status === 'blocked'
                            ? t.cards.cardBlockedWatermark
                            : t.cards.cardCancelledWatermark}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* BACK FACE */}
                <div
                  className="absolute inset-0 rounded-2xl p-5 sm:p-6 flex flex-col justify-between text-white backface-hidden rotate-y-180 shadow-2xl border border-[#302c45] overflow-hidden"
                  style={{
                    background: 'linear-gradient(135deg, #18172c 0%, #121122 55%, #0e0d19 100%)',
                  }}
                >
                  <div className="-mx-5 sm:-mx-6 -mt-1 h-11 bg-gradient-to-r from-neutral-900 via-neutral-950 to-neutral-900 border-y border-white/5 relative">
                    <div className="absolute inset-x-0 bottom-1 h-[1px] bg-white/[0.04]" />
                  </div>

                  <div className="flex flex-col gap-2 my-auto">
                    <div className="flex items-center justify-between text-[10px] text-nyx-muted font-mono uppercase tracking-wider">
                      <span>{t.cards.signaturePanel}</span>
                      <span>{t.cards.cvvCode}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-9 rounded bg-gradient-to-r from-neutral-200 via-neutral-100 to-neutral-200 px-3 flex items-center border border-neutral-300">
                        <span className="font-mono text-neutral-800 text-[11px] italic tracking-widest opacity-80 select-none">
                          {activeCard.holderName}
                        </span>
                      </div>
                      <div className="w-16 h-9 rounded bg-[#100f1d] border border-nyx-border px-2 flex items-center justify-center">
                        <span className="font-mono text-xs font-bold text-nyx-highlight tracking-widest tabular-nums">
                          {!hideSensitiveData && showSensitiveData && credentials
                            ? credentials.cvv
                            : '•••'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10">
                    <p className="text-[9px] leading-relaxed text-nyx-muted font-mono uppercase tracking-tight">
                      {t.cards.reverseDisclaimer}
                    </p>
                  </div>
                </div>
              </div>

              {copyFeedback && (
                <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-[11px] font-mono text-[#4ade80] bg-[#142328] border border-[#224840] px-3 py-0.5 rounded-full shadow-md z-30">
                  {copyFeedback}
                </div>
              )}
            </div>

            {blockedByBank && (
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
                {t.cards.blockedByBankNotice}
              </div>
            )}

            {/* Quick Action Controls */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  void updateStatus(activeCard.status === 'active' ? 'blocked' : 'active')
                }
                disabled={isSubmitting || activeCard.status === 'cancelled' || blockedByBank}
                className={`rounded-2xl border p-3.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm disabled:opacity-50 ${
                  activeCard.status === 'active'
                    ? 'bg-[#16172a] hover:bg-[#1d1f36] border-white/[0.04]'
                    : 'bg-[#2a1d12] border-amber-500/30'
                }`}
              >
                <div
                  className={`transition-transform duration-200 group-hover:scale-110 ${
                    activeCard.status === 'active' ? 'text-[#a78bfa]' : 'text-amber-400'
                  }`}
                >
                  {activeCard.status === 'active' ? (
                    <LockIcon size={20} />
                  ) : (
                    <UnlockIcon size={20} />
                  )}
                </div>
                <span
                  className={`text-[11px] font-medium tracking-tight truncate max-w-full ${
                    activeCard.status === 'active' ? 'text-[#d4ceee]' : 'text-amber-300'
                  }`}
                >
                  {activeCard.status === 'active' ? t.cards.freezeCard : t.cards.unfreezeCard}
                </span>
              </button>

              <button
                type="button"
                onClick={handleOpenAdjustLimit}
                disabled={activeCard.status === 'cancelled'}
                className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] p-3.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm disabled:opacity-50"
              >
                <div className="text-[#a78bfa] group-hover:scale-110 transition-all duration-200">
                  <SlidersIcon size={20} />
                </div>
                <span className="text-[11px] font-medium text-[#d4ceee] truncate max-w-full tracking-tight">
                  {t.cards.adjustLimit}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleSensitiveData()}
                disabled={loadingCredentials || activeCard.status === 'cancelled'}
                className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] p-3.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm disabled:opacity-50"
              >
                <div className="text-[#a78bfa] group-hover:scale-110 transition-all duration-200">
                  {isShowingCardDetails ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
                </div>
                <span className="text-[11px] font-medium text-[#d4ceee] truncate max-w-full tracking-tight">
                  {isShowingCardDetails ? t.cards.hideDetails : t.cards.viewDetails}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsCardFlipped(!isCardFlipped)}
                className="rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] p-3.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm"
              >
                <div className="text-[#a78bfa] group-hover:scale-110 transition-all duration-200">
                  <FlipIcon size={20} />
                </div>
                <span className="text-[11px] font-medium text-[#d4ceee] truncate max-w-full tracking-tight">
                  {isCardFlipped ? t.cards.flipCardBack : t.cards.flipCard}
                </span>
              </button>
            </div>

            {activeCard.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(true)}
                disabled={isSubmitting}
                className="self-center text-[11px] text-rose-400 hover:underline disabled:opacity-50"
              >
                {t.cards.cancelCard}
              </button>
            )}
          </div>

          {/* Right Column: Limit usage and authorizations */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="p-5 rounded-lg bg-nyx-card border border-nyx-border flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-nyx-text text-sm">
                  {t.cards.dailyLimitControl}
                </span>
                <span className="font-mono text-xs text-nyx-highlight">
                  {hideSensitiveData ? '••%' : t.cards.percentUtilized(spendPercent.toFixed(1))}
                </span>
              </div>

              <div
                className="w-full h-3 rounded-full bg-nyx-sidebar border border-nyx-border overflow-hidden p-0.5"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={hideSensitiveData ? 0 : spendPercent}
              >
                <div
                  className="h-full rounded-full transition-all duration-500 bg-gradient-to-r from-nyx-primary to-nyx-highlight"
                  style={{ width: hideSensitiveData ? '0%' : `${spendPercent}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 rounded bg-nyx-sidebar border border-nyx-border">
                  <span className="text-nyx-muted text-[11px] block">{t.cards.spentToday}</span>
                  <span className="text-sm font-semibold text-nyx-text font-sans mt-0.5 block tabular-nums">
                    {hideSensitiveData ? (
                      <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                    ) : (
                      formatMoney(spentToday, currency)
                    )}
                  </span>
                </div>
                <div className="p-3 rounded bg-nyx-sidebar border border-nyx-border">
                  <span className="text-nyx-muted text-[11px] block">{t.cards.dailyLimit}</span>
                  <span className="text-sm font-semibold text-nyx-text font-sans mt-0.5 block tabular-nums">
                    {hideSensitiveData ? (
                      <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                    ) : (
                      formatMoney(activeCard.dailyLimit, currency)
                    )}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-nyx-muted pt-1">
                <ShieldCheckIcon size={14} className="text-[#4ade80] shrink-0" />
                <span>{t.cards.limitProtectionNotice}</span>
              </div>
            </div>

            <div className="p-5 rounded-lg bg-nyx-card border border-nyx-border flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-nyx-text text-sm">
                  {t.cards.categoryBreakdownTitle}
                </span>
                <span className="text-[11px] text-nyx-muted font-mono">{t.cards.today}</span>
              </div>

              {categoryTotals.length === 0 ? (
                <div className="text-[11px] text-nyx-muted">{t.cards.noSpendingToday}</div>
              ) : (
                <>
                  <div className="w-full h-2.5 rounded-full bg-nyx-sidebar border border-nyx-border overflow-hidden flex">
                    {categoryTotals.map(item => (
                      <div
                        key={item.category}
                        className={`h-full transition-all duration-500 ${CATEGORY_COLORS[item.category]}`}
                        style={{ width: `${item.percent}%` }}
                        title={`${t.cards.merchantCategories[item.category]}: ${item.percent}%`}
                      />
                    ))}
                  </div>
                  <div className="flex flex-col gap-2 pt-1 text-xs">
                    {categoryTotals.map(item => (
                      <div
                        key={item.category}
                        className="flex items-center justify-between py-1.5 border-b border-nyx-border/40 last:border-0"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${CATEGORY_COLORS[item.category]}`}
                          />
                          <span className="text-nyx-text font-medium">
                            {t.cards.merchantCategories[item.category]}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono">
                          <span className="text-nyx-muted text-[11px]">
                            {hideSensitiveData ? '••%' : `${item.percent}%`}
                          </span>
                          <span className="text-nyx-text font-semibold tabular-nums">
                            {hideSensitiveData ? '••••••' : formatMoney(item.total, currency)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="p-5 rounded-lg bg-nyx-card border border-nyx-border flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-nyx-text text-sm">
                  {t.cards.recentAuthorizations}
                </span>
                <span className="text-[11px] text-nyx-muted font-mono">
                  {t.cards.authorizationsCount(transactions.length)}
                </span>
              </div>

              {transactions.length === 0 ? (
                <div className="p-6 rounded border border-dashed border-nyx-border bg-nyx-sidebar/40 text-center text-xs text-nyx-muted">
                  {t.cards.noAuthorizations}
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-nyx-border/40">
                  {transactions.map(transaction => (
                    <div
                      key={transaction.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-medium text-nyx-text truncate text-xs">
                          {transaction.merchantName}
                        </span>
                        <span className="text-[11px] text-nyx-muted truncate">
                          {t.cards.merchantCategories[transaction.merchantCategory]} ·{' '}
                          {new Date(transaction.createdAt).toLocaleString([], {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`font-mono font-medium text-xs block ${
                            hideSensitiveData
                              ? 'text-nyx-muted tracking-widest select-none'
                              : transaction.status === 'approved'
                                ? 'text-nyx-text'
                                : 'text-nyx-muted line-through'
                          }`}
                        >
                          {hideSensitiveData
                            ? '••••••'
                            : `-${formatMoney(transaction.amount, transaction.currency)}`}
                        </span>
                        <span
                          className={`text-[10px] font-mono ${
                            transaction.status === 'approved' ? 'text-[#4ade80]' : 'text-[#f87171]'
                          }`}
                        >
                          {transaction.status === 'approved'
                            ? t.cards.approvedStatus
                            : `${t.cards.declinedStatus}${
                                transaction.declineReason
                                  ? ` · ${t.cards.declineReasons[transaction.declineReason]}`
                                  : ''
                              }`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Issue card modal */}
      {isNewCardModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-card-title"
        >
          <div className="w-full max-w-md rounded-xl bg-nyx-card border border-nyx-border p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 id="new-card-title" className="text-base font-semibold text-nyx-text">
                  {t.cards.createCardModalTitle}
                </h3>
                <p className="text-xs text-nyx-muted mt-1">{t.cards.createCardModalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewCardModalOpen(false)}
                className="p-1 rounded text-nyx-muted hover:text-white"
                aria-label={t.cards.cancel}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateCard} noValidate className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="card-linked-account"
                  className="block text-xs font-medium text-nyx-muted mb-1.5"
                >
                  {t.cards.selectAccountLabel}
                </label>
                <AccountSelect
                  id="card-linked-account"
                  value={selectedAccountId}
                  onChange={setSelectedAccountId}
                  accounts={activeAccounts}
                />
              </div>

              <div>
                <label htmlFor="card-holder" className="block text-xs text-nyx-muted mb-1">
                  {t.cards.cardHolder}
                </label>
                <input
                  id="card-holder"
                  type="text"
                  minLength={3}
                  maxLength={26}
                  value={newCardHolder}
                  onChange={event => {
                    setNewCardHolder(event.target.value);
                    if (newCardHolderError) setNewCardHolderError(null);
                  }}
                  aria-invalid={Boolean(newCardHolderError)}
                  className={`w-full h-9 px-3 rounded bg-nyx-sidebar border text-xs focus:outline-none uppercase font-mono transition ${
                    newCardHolderError
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-nyx-border focus:border-nyx-highlight'
                  }`}
                />
                <FieldError message={newCardHolderError} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-type" className="block text-xs text-nyx-muted mb-1">
                    {t.cards.cardTypeLabel}
                  </label>
                  <select
                    id="card-type"
                    value={newCardType}
                    onChange={event => setNewCardType(event.target.value as 'virtual' | 'physical')}
                    className="w-full h-9 px-2 rounded bg-nyx-sidebar border border-nyx-border text-xs focus:outline-none focus:border-nyx-highlight"
                  >
                    <option value="virtual">{t.cards.virtualInstantOption}</option>
                    <option value="physical">{t.cards.physicalCorporateOption}</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="card-limit" className="block text-xs text-nyx-muted mb-1">
                    {t.cards.limitAmountLabel}
                  </label>
                  <input
                    id="card-limit"
                    type="text"
                    inputMode="decimal"
                    value={newCardLimit}
                    onChange={event => {
                      setNewCardLimit(event.target.value);
                      if (newCardLimitError) setNewCardLimitError(null);
                    }}
                    aria-invalid={Boolean(newCardLimitError)}
                    className={`w-full h-9 px-3 rounded bg-nyx-sidebar border text-xs focus:outline-none font-mono transition ${
                      newCardLimitError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-nyx-border focus:border-nyx-highlight'
                    }`}
                  />
                  <FieldError message={newCardLimitError} />
                </div>
              </div>
              <p className="text-[11px] text-nyx-muted">
                {t.cards.maxLimitHint(formatMoney(MAX_DAILY_LIMIT_MINOR_UNITS, 'BRL'))}
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-nyx-border mt-2">
                <button
                  type="button"
                  onClick={() => setIsNewCardModalOpen(false)}
                  className="px-3 py-1.5 rounded text-xs border border-nyx-border text-nyx-muted hover:text-nyx-text"
                >
                  {t.cards.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedAccountId}
                  className="px-4 py-1.5 rounded text-xs font-medium bg-nyx-primary hover:bg-nyx-primary-hover disabled:opacity-50 text-white transition flex items-center gap-1.5"
                >
                  <CheckIcon size={14} />
                  <span>{isSubmitting ? '...' : t.cards.createConfirm}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust limit modal */}
      {isAdjustLimitModalOpen && activeCard && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-limit-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-nyx-card border border-nyx-border p-6 shadow-2xl flex flex-col gap-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 id="adjust-limit-title" className="text-base font-semibold text-nyx-text">
                  {t.cards.adjustLimitModalTitle}
                </h3>
                <p className="text-xs text-nyx-muted mt-1">
                  {t.cards.cardLabel}{' '}
                  <span className="text-nyx-highlight font-mono">
                    •••• {activeCard.cardNumberMasked.slice(-4)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAdjustLimitModalOpen(false)}
                className="p-1 rounded text-nyx-muted hover:text-white"
                aria-label={t.cards.cancel}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveLimit} noValidate className="flex flex-col gap-5">
              <div>
                <label htmlFor="adjust-limit" className="block text-xs text-nyx-muted mb-2">
                  {t.cards.newLimitLabel}
                </label>
                <input
                  id="adjust-limit"
                  type="text"
                  inputMode="decimal"
                  value={adjustedLimitInput}
                  onChange={event => {
                    setAdjustedLimitInput(event.target.value);
                    if (adjustedLimitError) setAdjustedLimitError(null);
                  }}
                  aria-invalid={Boolean(adjustedLimitError)}
                  className={`w-full h-10 px-3 rounded bg-nyx-sidebar border text-base font-mono text-nyx-text focus:outline-none transition ${
                    adjustedLimitError
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-nyx-border focus:border-nyx-highlight'
                  }`}
                />
                <FieldError message={adjustedLimitError} />
                <p className="text-[11px] text-nyx-muted mt-2">
                  {t.cards.maxLimitHint(formatMoney(MAX_DAILY_LIMIT_MINOR_UNITS, currency))}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-nyx-border">
                <button
                  type="button"
                  onClick={() => setIsAdjustLimitModalOpen(false)}
                  className="px-3 py-1.5 rounded text-xs border border-nyx-border text-nyx-muted hover:text-nyx-text"
                >
                  {t.cards.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded text-xs font-medium bg-nyx-primary hover:bg-nyx-primary-hover text-white transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckIcon size={14} />
                  <span>{t.cards.saveLimit}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Card Confirmation Modal */}
      {isCancelModalOpen && activeCard && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsCancelModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in"
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-md p-6 rounded-2xl bg-nyx-card border border-rose-500/30 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertIcon size={20} className="shrink-0" />
              <h3 className="text-sm font-semibold text-white">{t.cards.cancelCard}</h3>
            </div>
            <p className="text-xs text-nyx-muted leading-relaxed">{t.cards.cancelCardConfirm}</p>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-white/[0.08] text-nyx-text hover:text-white hover:bg-white/[0.05] transition"
              >
                {t.cards.keepCard}
              </button>
              <button
                type="button"
                onClick={() => void updateStatus('cancelled')}
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition active:scale-95 disabled:opacity-50"
              >
                {t.cards.cancelCard}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
