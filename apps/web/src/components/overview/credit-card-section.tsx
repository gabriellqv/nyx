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
      <section className="flex flex-col gap-3" aria-busy="true">
        <div className="h-4 w-36 bg-nyx-sidebar rounded animate-pulse" />
        <div className="rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-5 sm:p-6 flex flex-col gap-3 animate-pulse">
          <div className="h-3.5 w-24 bg-nyx-sidebar rounded" />
          <div className="h-8 w-40 bg-nyx-sidebar rounded" />
          <div className="h-3.5 w-48 bg-nyx-sidebar rounded" />
        </div>
      </section>
    );
  }

  if (!primaryCard) {
    return null;
  }

  const limit = BigInt(primaryCard.dailyLimit);
  const available = limit > currentInvoice ? limit - currentInvoice : 0n;
  const last4 = primaryCard.cardNumberMasked.slice(-4);

  return (
    <section className="flex flex-col gap-3" aria-labelledby="credit-card-section-title">
      <div className="flex items-center justify-between">
        <h2
          id="credit-card-section-title"
          className="text-sm font-semibold text-white tracking-tight flex items-center gap-2"
        >
          <CreditCardIcon size={16} className="text-nyx-highlight" />
          <span>{t.cards.creditCardSectionTitle}</span>
        </h2>
        <span className="text-xs font-mono text-nyx-muted">•••• {last4}</span>
      </div>

      <Link
        href={routes.cards}
        className="block rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] hover:border-nyx-highlight/40 hover:shadow-xl hover:shadow-black/30 transition-all duration-200 p-5 sm:p-6 shadow-sm group"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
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

            <p className="text-xs text-nyx-muted mt-1 flex items-baseline gap-1.5 flex-wrap">
              <span>{t.cards.availableLimitPrefix}</span>
              {hideBalances ? (
                <span className="font-medium tracking-widest text-nyx-muted select-none">
                  ••••••
                </span>
              ) : (
                <MoneyDisplay
                  value={available.toString()}
                  currency={primaryCard.currency}
                  className="text-xs font-semibold text-nyx-text"
                  symbolClassName="text-[11px] text-nyx-muted font-medium"
                />
              )}
            </p>
          </div>

          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-nyx-muted group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 mt-1"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </div>
      </Link>
    </section>
  );
}
