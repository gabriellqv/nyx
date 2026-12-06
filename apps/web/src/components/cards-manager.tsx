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
  SearchIcon,
  SlidersIcon,
  UnlockIcon,
} from './icons';

/** Mirrors the API policy maximum (R$ 50.000,00) so the form can explain it up front. */
const MAX_DAILY_LIMIT_MINOR_UNITS = '5000000';
const RECENT_PURCHASES_PREVIEW_LIMIT = 3;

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

const actionTileClass =
  'flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 disabled:opacity-45 group';
const actionCircleClass =
  'w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#16172a] group-hover:bg-[#1d1f36] border border-white/[0.07] group-hover:border-nyx-highlight/30 flex items-center justify-center shadow-sm transition-all duration-200';
const actionLabelClass =
  'text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight';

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
  const [isAllPurchasesModalOpen, setIsAllPurchasesModalOpen] = useState(false);
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [purchaseStatusFilter, setPurchaseStatusFilter] = useState<'all' | 'approved' | 'declined'>(
    'all',
  );
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [newCardType, setNewCardType] = useState<'virtual' | 'physical'>('virtual');
  const [newCardLimit, setNewCardLimit] = useState('1000');
  const [newCardHolder, setNewCardHolder] = useState('');
  const [newCardHolderError, setNewCardHolderError] = useState<string | null>(null);
  const [newCardLimitError, setNewCardLimitError] = useState<string | null>(null);
  const [adjustedLimitInput, setAdjustedLimitInput] = useState('');
  const [adjustedLimitError, setAdjustedLimitError] = useState<string | null>(null);

  const anyModalOpen =
    isNewCardModalOpen || isAdjustLimitModalOpen || isCancelModalOpen || isAllPurchasesModalOpen;

  useEffect(() => {
    if (!anyModalOpen) return;

    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setIsNewCardModalOpen(false);
        setIsAdjustLimitModalOpen(false);
        setIsCancelModalOpen(false);
        setIsAllPurchasesModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPaddingRight;
    };
  }, [anyModalOpen]);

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
  }, [apiFetch, showNotice, t.cards.loadFailed]);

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

  const previewTransactions = useMemo(
    () => transactions.slice(0, RECENT_PURCHASES_PREVIEW_LIMIT),
    [transactions],
  );

  const filteredTransactions = useMemo(() => {
    const query = purchaseSearch.trim().toLowerCase();
    return transactions.filter(transaction => {
      if (purchaseStatusFilter !== 'all' && transaction.status !== purchaseStatusFilter) {
        return false;
      }
      if (!query) return true;
      const categoryLabel = t.cards.merchantCategories[transaction.merchantCategory].toLowerCase();
      return (
        transaction.merchantName.toLowerCase().includes(query) || categoryLabel.includes(query)
      );
    });
  }, [transactions, purchaseSearch, purchaseStatusFilter, t.cards.merchantCategories]);

  return (
    <div className="flex flex-col gap-5 text-xs text-nyx-text">
      {/* Flat Mobile-First Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <CreditCardIcon size={22} className="text-nyx-highlight shrink-0" />
            <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
              {t.cards.title}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-nyx-muted mt-1">{t.cards.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewCardModalOpen(true)}
          disabled={activeAccounts.length === 0}
          className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold transition active:scale-[0.98] shrink-0 disabled:opacity-50"
        >
          <PlusIcon size={15} />
          <span>{t.cards.newCardButton}</span>
        </button>
      </div>

      {loadingCards && cards.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-7 h-64 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
          <div className="lg:col-span-5 h-64 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
        </div>
      ) : cards.length === 0 || !activeCard ? (
        <div className="p-10 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col items-center justify-center text-center gap-4">
          <CreditCardIcon size={32} className="text-nyx-highlight" />
          <div className="max-w-sm">
            <h2 className="text-base font-semibold text-white">{t.cards.noCardsYetTitle}</h2>
            <p className="text-xs text-nyx-muted mt-1 leading-relaxed">
              {t.cards.noCardsYetDescription}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsNewCardModalOpen(true)}
            disabled={activeAccounts.length === 0}
            className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold transition active:scale-[0.98] disabled:opacity-50"
          >
            <PlusIcon size={16} />
            <span>{t.cards.issueFirstCard}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Card, Circular Quick Actions, Cancel Button */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            {/* Card Selector Chips */}
            {cards.length > 1 && (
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
                    className={`h-9 px-3.5 rounded-full text-xs font-medium border transition whitespace-nowrap flex items-center gap-2 active:scale-[0.98] ${
                      card.id === activeCard.id
                        ? 'bg-[#222340] border-nyx-highlight/50 text-white font-semibold'
                        : 'bg-[#141526] border-white/[0.07] text-nyx-muted hover:text-white'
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
                      {hideSensitiveData ? '••••' : `•••• ${card.cardNumberMasked.slice(-4)}`}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Flippable 3D Card */}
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
                  className={`absolute inset-0 rounded-2xl p-5 sm:p-6 flex flex-col justify-between text-white backface-hidden overflow-hidden shadow-2xl transition-all duration-300 ${
                    activeCard.status === 'active'
                      ? 'border border-[#7963b5]/50 shadow-black/50'
                      : 'border border-amber-500/30 shadow-black/60 opacity-85'
                  }`}
                  style={{
                    background:
                      activeCard.status === 'active'
                        ? 'linear-gradient(135deg, #2b1c54 0%, #171932 58%, #0f1020 100%)'
                        : 'linear-gradient(135deg, #24222f 0%, #171822 58%, #0f1017 100%)',
                  }}
                >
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
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono tracking-wider uppercase font-semibold ${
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
                      <span className="font-mono text-sm sm:text-lg tracking-widest text-[#e5e0f0] select-all">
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
                          className="p-1.5 rounded-lg hover:bg-white/10 text-nyx-muted hover:text-white transition active:scale-95"
                          title={t.cards.copyPanTooltip}
                          aria-label={t.cards.copyPanTooltip}
                        >
                          <CopyIcon size={14} />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-[1fr_72px_48px] gap-3 items-end text-[11px] font-mono border-t border-white/10 pt-2.5 h-11 shrink-0">
                      <div className="min-w-0">
                        <span className="text-nyx-muted text-[10px] block uppercase tracking-wider leading-none mb-1">
                          {t.cards.cardHolder}
                        </span>
                        <span className="font-medium tracking-wide truncate block uppercase leading-tight">
                          {activeCard.holderName}
                        </span>
                      </div>
                      <div className="text-right shrink-0 w-[72px]">
                        <span className="text-nyx-muted text-[10px] block uppercase tracking-wider leading-none mb-1">
                          {t.cards.expiryDate}
                        </span>
                        <span className="tabular-nums font-medium block leading-tight">
                          {hideSensitiveData ? '••/••' : activeCard.expirationDate}
                        </span>
                      </div>
                      <div className="text-right shrink-0 w-[48px]">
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
                      <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#292218] border border-[#523d24] text-[#fbbf24] text-xs font-medium">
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
                  className="absolute inset-0 rounded-2xl p-5 sm:p-6 flex flex-col justify-between text-white backface-hidden rotate-y-180 shadow-2xl border border-white/[0.12] overflow-hidden"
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
                      <div className="flex-1 h-9 rounded-lg bg-gradient-to-r from-neutral-200 via-neutral-100 to-neutral-200 px-3 flex items-center border border-neutral-300">
                        <span className="font-mono text-neutral-800 text-[11px] italic tracking-widest opacity-80 select-none truncate">
                          {activeCard.holderName}
                        </span>
                      </div>
                      <div className="w-16 h-9 rounded-lg bg-[#100f1d] border border-white/[0.1] px-2 flex items-center justify-center">
                        <span className="font-mono text-xs font-bold text-nyx-highlight tracking-widest tabular-nums">
                          {!hideSensitiveData && showSensitiveData && credentials
                            ? credentials.cvv
                            : '•••'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10">
                    <p className="text-[10px] leading-relaxed text-nyx-muted">
                      {t.cards.reverseDisclaimer}
                    </p>
                  </div>
                </div>
              </div>

              {copyFeedback && (
                <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-[11px] font-medium text-[#4ade80] bg-[#142328] border border-[#224840] px-3 py-0.5 rounded-full shadow-md z-30">
                  {copyFeedback}
                </div>
              )}
            </div>

            {blockedByBank && (
              <div className="w-full max-w-md mx-auto p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
                {t.cards.blockedByBankNotice}
              </div>
            )}

            {/* Mobile-First Circular Quick Actions (4 in a single row) */}
            <div className="w-full max-w-md mx-auto grid grid-cols-4 gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  void updateStatus(activeCard.status === 'active' ? 'blocked' : 'active')
                }
                disabled={isSubmitting || activeCard.status === 'cancelled' || blockedByBank}
                className={actionTileClass}
              >
                <div
                  className={`${actionCircleClass} ${
                    activeCard.status === 'active'
                      ? 'text-[#a78bfa]'
                      : 'bg-[#2a1d12] group-hover:bg-[#362516] border-amber-500/35 text-amber-400'
                  }`}
                >
                  {activeCard.status === 'active' ? (
                    <LockIcon size={20} />
                  ) : (
                    <UnlockIcon size={20} />
                  )}
                </div>
                <span
                  className={
                    activeCard.status === 'active'
                      ? actionLabelClass
                      : 'text-[11px] font-medium text-amber-300 truncate max-w-full tracking-tight'
                  }
                >
                  {activeCard.status === 'active' ? t.cards.freezeCard : t.cards.unfreezeCard}
                </span>
              </button>

              <button
                type="button"
                onClick={handleOpenAdjustLimit}
                disabled={activeCard.status === 'cancelled'}
                className={actionTileClass}
              >
                <div className={`${actionCircleClass} text-[#a78bfa]`}>
                  <SlidersIcon size={20} />
                </div>
                <span className={actionLabelClass}>{t.cards.adjustLimit}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleSensitiveData()}
                disabled={loadingCredentials || activeCard.status === 'cancelled'}
                className={actionTileClass}
              >
                <div
                  className={`${actionCircleClass} ${
                    isShowingCardDetails
                      ? 'bg-nyx-primary/25 border-nyx-highlight/50 text-white'
                      : 'text-[#a78bfa]'
                  }`}
                >
                  {isShowingCardDetails ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
                </div>
                <span className={actionLabelClass}>
                  {isShowingCardDetails ? t.cards.hideDetails : t.cards.viewDetails}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsCardFlipped(!isCardFlipped)}
                className={actionTileClass}
              >
                <div className={`${actionCircleClass} text-[#a78bfa]`}>
                  <FlipIcon size={20} />
                </div>
                <span className={actionLabelClass}>
                  {isCardFlipped ? t.cards.flipCardBack : t.cards.flipCard}
                </span>
              </button>
            </div>

            {/* Boxed Cancel Card Button */}
            {activeCard.status !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(true)}
                disabled={isSubmitting}
                className="w-full max-w-md mx-auto h-11 px-4 rounded-xl bg-rose-500/[0.08] hover:bg-rose-500/[0.15] border border-rose-500/25 hover:border-rose-500/45 text-rose-400 hover:text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
              >
                <AlertIcon size={15} />
                <span>{t.cards.cancelCard}</span>
              </button>
            )}
          </div>

          {/* Right Column: Daily Limit, Category Spending, Recent Authorizations */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Daily Limit Card */}
            <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-white">{t.cards.dailyLimitControl}</h2>
                <span className="text-xs font-medium text-nyx-highlight tabular-nums">
                  {hideSensitiveData ? '••%' : t.cards.percentUtilized(spendPercent.toFixed(1))}
                </span>
              </div>

              <div
                className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden"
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

              <div className="flex items-end justify-between gap-4 pt-1">
                <div className="flex flex-col gap-0.5">
                  <span className="text-base font-semibold text-white font-sans tabular-nums">
                    {hideSensitiveData ? (
                      <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                    ) : (
                      formatMoney(spentToday, currency)
                    )}
                  </span>
                  <span className="text-xs text-nyx-muted">{t.cards.spentToday}</span>
                </div>

                <div className="flex flex-col items-end gap-0.5 text-right">
                  <span className="text-base font-semibold text-white font-sans tabular-nums">
                    {hideSensitiveData ? (
                      <span className="tracking-widest text-nyx-muted select-none">••••••</span>
                    ) : (
                      formatMoney(activeCard.dailyLimit, currency)
                    )}
                  </span>
                  <span className="text-xs text-nyx-muted">{t.cards.dailyLimit}</span>
                </div>
              </div>
            </div>

            {/* Spending by Category */}
            {categoryTotals.length > 0 && (
              <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    {t.cards.categoryBreakdownTitle}
                  </h2>
                  <span className="text-xs text-nyx-muted">{t.cards.today}</span>
                </div>

                <div className="w-full h-2 rounded-full bg-white/[0.08] overflow-hidden flex">
                  {categoryTotals.map(item => (
                    <div
                      key={item.category}
                      className={`h-full transition-all duration-500 ${CATEGORY_COLORS[item.category]}`}
                      style={{ width: hideSensitiveData ? '0%' : `${item.percent}%` }}
                    />
                  ))}
                </div>

                <div className="divide-y divide-white/[0.06]">
                  {categoryTotals.map(item => (
                    <div
                      key={item.category}
                      className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${CATEGORY_COLORS[item.category]}`}
                        />
                        <span className="text-nyx-text font-medium">
                          {t.cards.merchantCategories[item.category]}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="text-nyx-muted text-[11px]">
                          {hideSensitiveData ? '••%' : `${item.percent}%`}
                        </span>
                        <span className="text-white font-semibold">
                          {hideSensitiveData ? '••••••' : formatMoney(item.total, currency)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent Authorizations */}
            <div className="p-5 rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">{t.cards.recentAuthorizations}</h2>
                <span className="text-xs text-nyx-muted tabular-nums">
                  {t.cards.authorizationsCount(transactions.length)}
                </span>
              </div>

              {transactions.length === 0 ? (
                <p className="py-5 text-center text-xs text-nyx-muted">
                  {t.cards.noAuthorizations}
                </p>
              ) : (
                <>
                  <div className="flex flex-col divide-y divide-white/[0.06]">
                    {previewTransactions.map(transaction => (
                      <div
                        key={transaction.id}
                        className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                      >
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <span className="font-medium text-white truncate text-xs">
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
                            className={`font-sans font-semibold tabular-nums text-xs block ${
                              hideSensitiveData
                                ? 'text-nyx-muted tracking-widest select-none'
                                : transaction.status === 'approved'
                                  ? 'text-white'
                                  : 'text-nyx-muted line-through'
                            }`}
                          >
                            {hideSensitiveData
                              ? '••••••'
                              : `-${formatMoney(transaction.amount, transaction.currency)}`}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              transaction.status === 'approved'
                                ? 'text-[#4ade80]'
                                : 'text-[#f87171]'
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

                  <button
                    type="button"
                    onClick={() => {
                      setPurchaseSearch('');
                      setPurchaseStatusFilter('all');
                      setIsAllPurchasesModalOpen(true);
                    }}
                    className="w-full h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-nyx-highlight/30 text-xs font-semibold text-nyx-highlight hover:text-white transition active:scale-[0.98] flex items-center justify-center gap-1.5"
                  >
                    <span>{t.cards.viewAllPurchases}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Issue Card Modal */}
      {isNewCardModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overscroll-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-card-title"
          onClick={() => setIsNewCardModalOpen(false)}
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#141526] border border-white/[0.1] p-5 sm:p-6 shadow-2xl flex flex-col gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="new-card-title" className="text-base font-semibold text-white">
                  {t.cards.createCardModalTitle}
                </h3>
                <p className="text-xs text-nyx-muted mt-1">{t.cards.createCardModalSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsNewCardModalOpen(false)}
                className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition"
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
                <label
                  htmlFor="card-holder"
                  className="block text-xs font-medium text-nyx-muted mb-1.5"
                >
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
                  className={`w-full h-11 px-3.5 rounded-xl bg-[#111222] border text-sm text-white focus:outline-none uppercase font-mono transition ${
                    newCardHolderError
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-white/[0.08] focus:border-nyx-highlight'
                  }`}
                />
                <FieldError message={newCardHolderError} />
              </div>

              <div>
                <span className="block text-xs font-medium text-nyx-muted mb-1.5">
                  {t.cards.cardTypeLabel}
                </span>
                <div
                  className="grid grid-cols-2 gap-2"
                  role="radiogroup"
                  aria-label={t.cards.cardTypeLabel}
                >
                  {(
                    [
                      ['virtual', t.cards.virtualInstantOption],
                      ['physical', t.cards.physicalCorporateOption],
                    ] as const
                  ).map(([value, label]) => {
                    const selected = newCardType === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setNewCardType(value)}
                        className={`h-10 px-3 rounded-xl text-xs font-medium border transition active:scale-[0.98] ${
                          selected
                            ? 'bg-nyx-highlight/15 border-nyx-highlight/50 text-white font-semibold'
                            : 'bg-[#111222] border-white/[0.07] text-nyx-muted hover:text-white hover:border-white/[0.15]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="card-limit"
                  className="block text-xs font-medium text-nyx-muted mb-1.5"
                >
                  {t.cards.limitAmountLabel}
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-medium text-nyx-muted select-none">
                    R$
                  </span>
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
                    className={`w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#111222] border text-sm text-white tabular-nums focus:outline-none transition ${
                      newCardLimitError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                </div>
                <FieldError message={newCardLimitError} />
                <p className="text-[11px] text-nyx-muted mt-1.5">
                  {t.cards.maxLimitHint(formatMoney(MAX_DAILY_LIMIT_MINOR_UNITS, 'BRL'))}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setIsNewCardModalOpen(false)}
                  className="h-10 px-4 rounded-xl text-xs font-medium border border-white/[0.08] text-nyx-text hover:text-white hover:bg-white/[0.05] transition"
                >
                  {t.cards.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedAccountId}
                  className="h-10 px-4 rounded-xl text-xs font-semibold bg-nyx-primary hover:bg-nyx-primary-hover disabled:opacity-50 text-white transition active:scale-[0.98] flex items-center gap-1.5"
                >
                  <CheckIcon size={14} />
                  <span>{isSubmitting ? '...' : t.cards.createConfirm}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Adjust Limit Modal */}
      {isAdjustLimitModalOpen && activeCard && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overscroll-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-limit-title"
          onClick={() => setIsAdjustLimitModalOpen(false)}
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#141526] border border-white/[0.1] p-5 sm:p-6 shadow-2xl flex flex-col gap-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="adjust-limit-title" className="text-base font-semibold text-white">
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
                className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition"
                aria-label={t.cards.cancel}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveLimit} noValidate className="flex flex-col gap-5">
              <div>
                <label
                  htmlFor="adjust-limit"
                  className="block text-xs font-medium text-nyx-muted mb-2"
                >
                  {t.cards.newLimitLabel}
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-medium text-nyx-muted select-none">
                    {currency === 'BRL' ? 'R$' : '$'}
                  </span>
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
                    className={`w-full h-12 pl-11 pr-4 rounded-xl bg-[#111222] border text-lg font-semibold tabular-nums text-white focus:outline-none transition ${
                      adjustedLimitError
                        ? 'border-rose-500/70 focus:border-rose-400'
                        : 'border-white/[0.08] focus:border-nyx-highlight'
                    }`}
                  />
                </div>
                <FieldError message={adjustedLimitError} />
                <p className="text-[11px] text-nyx-muted mt-2">
                  {t.cards.maxLimitHint(formatMoney(MAX_DAILY_LIMIT_MINOR_UNITS, currency))}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setIsAdjustLimitModalOpen(false)}
                  className="h-10 px-4 rounded-xl text-xs font-medium border border-white/[0.08] text-nyx-text hover:text-white hover:bg-white/[0.05] transition"
                >
                  {t.cards.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 px-4 rounded-xl text-xs font-semibold bg-nyx-primary hover:bg-nyx-primary-hover text-white transition active:scale-[0.98] flex items-center gap-1.5 disabled:opacity-50"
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in overscroll-none"
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-md p-5 sm:p-6 rounded-2xl bg-[#141526] border border-rose-500/30 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-center gap-2.5 text-rose-400">
              <AlertIcon size={20} className="shrink-0" />
              <h3 className="text-sm font-semibold text-white">{t.cards.cancelCard}</h3>
            </div>
            <p className="text-xs text-nyx-muted leading-relaxed">{t.cards.cancelCardConfirm}</p>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={() => setIsCancelModalOpen(false)}
                className="h-10 px-4 rounded-xl text-xs font-medium border border-white/[0.08] text-nyx-text hover:text-white hover:bg-white/[0.05] transition"
              >
                {t.cards.keepCard}
              </button>
              <button
                type="button"
                onClick={() => void updateStatus('cancelled')}
                disabled={isSubmitting}
                className="h-10 px-4 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition active:scale-[0.98] disabled:opacity-50"
              >
                {t.cards.cancelCard}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* All Purchases Modal */}
      {isAllPurchasesModalOpen && activeCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="all-purchases-title"
          onClick={() => setIsAllPurchasesModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in overscroll-none"
        >
          <div
            onClick={event => event.stopPropagation()}
            className="w-full max-w-lg max-h-[85dvh] rounded-2xl bg-[#141526] border border-white/[0.1] shadow-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="all-purchases-title" className="text-base font-semibold text-white">
                  {t.cards.allPurchasesTitle}
                </h3>
                <p className="text-xs text-nyx-muted mt-0.5 tabular-nums">
                  {t.cards.authorizationsCount(filteredTransactions.length)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAllPurchasesModalOpen(false)}
                className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition"
                aria-label={t.settings.close}
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <div className="relative">
                <SearchIcon
                  size={14}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-nyx-muted pointer-events-none"
                />
                <input
                  type="text"
                  value={purchaseSearch}
                  onChange={event => setPurchaseSearch(event.target.value)}
                  placeholder={t.cards.searchPurchasesPlaceholder}
                  className="w-full h-10 pl-9 pr-8 rounded-xl bg-[#111222] border border-white/[0.08] text-xs text-white placeholder:text-nyx-muted/60 focus:border-nyx-highlight focus:outline-none transition"
                />
                {purchaseSearch && (
                  <button
                    type="button"
                    onClick={() => setPurchaseSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-nyx-muted hover:text-white transition"
                    aria-label={t.settings.close}
                  >
                    <CloseIcon size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', t.cards.allPurchasesFilter],
                    ['approved', t.cards.approvedStatus],
                    ['declined', t.cards.declinedStatus],
                  ] as const
                ).map(([value, label]) => {
                  const active = purchaseStatusFilter === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPurchaseStatusFilter(value)}
                      className={`h-8 px-3 rounded-full text-xs font-medium border transition active:scale-95 ${
                        active
                          ? 'bg-nyx-highlight/15 border-nyx-highlight/45 text-white font-semibold'
                          : 'bg-[#111222] border-white/[0.07] text-nyx-muted hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1">
              {filteredTransactions.length === 0 ? (
                <p className="py-8 text-center text-xs text-nyx-muted">
                  {t.cards.noAuthorizations}
                </p>
              ) : (
                <div className="flex flex-col divide-y divide-white/[0.06]">
                  {filteredTransactions.map(transaction => (
                    <div
                      key={transaction.id}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-medium text-white truncate text-xs">
                          {transaction.merchantName}
                        </span>
                        <span className="text-[11px] text-nyx-muted truncate">
                          {t.cards.merchantCategories[transaction.merchantCategory]} ·{' '}
                          {new Date(transaction.createdAt).toLocaleString([], {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span
                          className={`font-sans font-semibold tabular-nums text-xs block ${
                            hideSensitiveData
                              ? 'text-nyx-muted tracking-widest select-none'
                              : transaction.status === 'approved'
                                ? 'text-white'
                                : 'text-nyx-muted line-through'
                          }`}
                        >
                          {hideSensitiveData
                            ? '••••••'
                            : `-${formatMoney(transaction.amount, transaction.currency)}`}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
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
    </div>
  );
}
