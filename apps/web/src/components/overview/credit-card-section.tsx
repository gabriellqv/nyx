'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { CreditCardIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { useCards, useCardTransactions } from '../../lib/queries';
import { MoneyDisplay } from '../money-display';
import { routes } from '../shell/routes';

interface CreditCardSectionProps {
  hideBalances?: boolean;
}

function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Home screen Credit Card section showing the current invoice amount and available limit.
 */
export function CreditCardSection({
  hideBalances = false,
}: CreditCardSectionProps): React.JSX.Element | null {
  const { t } = useI18n();
  const cardsQuery = useCards();
  const cards = cardsQuery.data ?? [];

  const primaryCard = useMemo(
    () => cards.find(card => card.status === 'active') ?? cards[0],
    [cards],
  );

  const transactionsQuery = useCardTransactions(primaryCard?.id);
  const transactions = transactionsQuery.data ?? [];

  const currentInvoice = useMemo(() => {
    const since = startOfUtcDay().getTime();
    return transactions
      .filter(
        transaction =>
          transaction.status === 'approved' && new Date(transaction.createdAt).getTime() >= since,
      )
      .reduce((total, transaction) => total + BigInt(transaction.amount), 0n);
  }, [transactions]);

  if (cardsQuery.isPending) {
    return (
      <div
        className="h-full rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-5 sm:p-6 flex flex-col justify-between gap-5 animate-pulse"
        aria-busy="true"
      >
        <div className="h-4 w-36 bg-nyx-sidebar rounded" />
        <div className="flex flex-col gap-2">
          <div className="h-3.5 w-24 bg-nyx-sidebar rounded" />
          <div className="h-8 w-40 bg-nyx-sidebar rounded" />
        </div>
        <div className="flex flex-col gap-3">
          <div className="h-2.5 w-full bg-nyx-sidebar rounded-full" />
          <div className="flex items-center justify-between">
            <div className="h-6 w-24 bg-nyx-sidebar rounded" />
            <div className="h-6 w-24 bg-nyx-sidebar rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (!primaryCard) {
    return null;
  }

  const limit = BigInt(primaryCard.dailyLimit);
  const available = limit > currentInvoice ? limit - currentInvoice : 0n;
  const usedPercent = limit > 0n ? Math.min(100, Number((currentInvoice * 1000n) / limit) / 10) : 0;

  return (
    <Link
      href={routes.cards}
      aria-labelledby="credit-card-section-title"
      className="h-full rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] hover:border-nyx-highlight/40 hover:shadow-xl hover:shadow-black/30 transition-all duration-200 p-4 sm:p-5 shadow-sm flex flex-col justify-between gap-4 group"
    >
      <div className="flex items-center justify-between gap-4">
        <h2
          id="credit-card-section-title"
          className="text-sm sm:text-base font-medium text-nyx-text group-hover:text-white transition-colors flex items-center gap-2"
        >
          <CreditCardIcon size={16} className="text-nyx-highlight shrink-0" />
          <span>{t.cards.creditCardSectionTitle}</span>
        </h2>

        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-nyx-muted group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
          aria-hidden="true"
        >
          <path d="m9 18 6-6-6-6" />
        </svg>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-nyx-muted">{t.cards.currentInvoice}</span>
        {hideBalances ? (
          <span className="text-3xl sm:text-[32px] font-semibold tracking-widest text-nyx-muted select-none">
            ••••••
          </span>
        ) : (
          <MoneyDisplay
            value={currentInvoice.toString()}
            currency={primaryCard.currency}
            className="text-3xl sm:text-[32px] font-semibold text-white"
            symbolClassName="text-xl sm:text-2xl text-nyx-muted/80"
          />
        )}
      </div>

      <div className="flex flex-col gap-2.5 pt-3 border-t border-white/[0.06]">
        <div
          className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden"
          role="progressbar"
          aria-valuenow={hideBalances ? 0 : Math.round(usedPercent)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t.cards.creditLimitTitle}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-nyx-primary to-nyx-highlight transition-all duration-500"
            style={{ width: hideBalances ? '0%' : `${usedPercent}%` }}
          />
        </div>

        <div className="flex items-end justify-between gap-4">
          <div className="flex flex-col gap-0.5">
            {hideBalances ? (
              <span className="text-base sm:text-lg font-semibold tracking-widest text-nyx-muted select-none">
                ••••••
              </span>
            ) : (
              <MoneyDisplay
                value={currentInvoice.toString()}
                currency={primaryCard.currency}
                className="text-base sm:text-lg font-semibold text-white"
                symbolClassName="text-xs sm:text-sm text-nyx-muted font-medium"
              />
            )}
            <span className="text-xs text-nyx-muted">{t.cards.creditLimitUsed}</span>
          </div>

          <div className="flex flex-col items-end gap-0.5 text-right">
            {hideBalances ? (
              <span className="text-base sm:text-lg font-semibold tracking-widest text-nyx-muted select-none">
                ••••••
              </span>
            ) : (
              <MoneyDisplay
                value={available.toString()}
                currency={primaryCard.currency}
                className="text-base sm:text-lg font-semibold text-white"
                symbolClassName="text-xs sm:text-sm text-nyx-muted font-medium"
              />
            )}
            <span className="text-xs text-nyx-muted">{t.cards.creditLimitAvailable}</span>
          </div>
        </div>
      </div>
    </Link>
  );
}
