'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useI18n } from '../../lib/i18n';
import { useCards, useCardTransactions } from '../../lib/queries';
import { MoneyDisplay } from '../money-display';
import { routes } from '../shell/routes';

interface CreditLimitCardProps {
  hideBalances?: boolean;
}

function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Clean credit card limit summary widget on the overview page showing used vs available limit.
 */
export function CreditLimitCard({
  hideBalances = false,
}: CreditLimitCardProps): React.JSX.Element | null {
  const { t } = useI18n();
  const cardsQuery = useCards();
  const cards = cardsQuery.data ?? [];

  const primaryCard = useMemo(
    () => cards.find(card => card.status === 'active') ?? cards[0],
    [cards],
  );

  const transactionsQuery = useCardTransactions(primaryCard?.id);
  const transactions = transactionsQuery.data ?? [];

  const spentToday = useMemo(() => {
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
        className="rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-5 sm:p-6 flex flex-col gap-5 animate-pulse"
        aria-busy="true"
      >
        <div className="h-4 w-44 bg-nyx-sidebar rounded" />
        <div className="h-3 w-full bg-nyx-sidebar rounded-full" />
        <div className="flex items-center justify-between">
          <div className="h-7 w-24 bg-nyx-sidebar rounded" />
          <div className="h-7 w-24 bg-nyx-sidebar rounded" />
        </div>
      </div>
    );
  }

  if (!primaryCard) {
    return null;
  }

  const limit = BigInt(primaryCard.dailyLimit);
  const available = limit > spentToday ? limit - spentToday : 0n;
  const usedPercent = limit > 0n ? Math.min(100, Number((spentToday * 1000n) / limit) / 10) : 0;
  const last4 = primaryCard.cardNumberMasked.slice(-4);

  return (
    <Link
      href={routes.cards}
      className="h-full rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] hover:border-nyx-highlight/40 hover:shadow-xl hover:shadow-black/30 transition-all duration-200 p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5 group"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm sm:text-base font-medium text-nyx-text group-hover:text-white transition-colors">
          {t.cards.creditLimitTitle}
        </h2>
        <span className="text-xs font-mono text-nyx-muted">•••• {last4}</span>
      </div>

      <div
        className="w-full h-3 rounded-full bg-white/[0.08] overflow-hidden"
        role="progressbar"
        aria-valuenow={Math.round(usedPercent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.cards.creditLimitTitle}
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-nyx-primary to-nyx-highlight transition-all duration-500"
          style={{ width: `${usedPercent}%` }}
        />
      </div>

      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          {hideBalances ? (
            <span className="text-xl sm:text-2xl font-semibold tracking-widest text-nyx-muted select-none">
              ••••••
            </span>
          ) : (
            <MoneyDisplay
              value={spentToday.toString()}
              currency={primaryCard.currency}
              className="text-xl sm:text-2xl font-semibold text-white"
              symbolClassName="text-sm sm:text-base text-nyx-muted font-medium"
            />
          )}
          <span className="text-xs text-nyx-muted">{t.cards.creditLimitUsed}</span>
        </div>

        <div className="flex flex-col items-end gap-0.5 text-right">
          {hideBalances ? (
            <span className="text-xl sm:text-2xl font-semibold tracking-widest text-nyx-muted select-none">
              ••••••
            </span>
          ) : (
            <MoneyDisplay
              value={available.toString()}
              currency={primaryCard.currency}
              className="text-xl sm:text-2xl font-semibold text-white"
              symbolClassName="text-sm sm:text-base text-nyx-muted font-medium"
            />
          )}
          <span className="text-xs text-nyx-muted">{t.cards.creditLimitAvailable}</span>
        </div>
      </div>
    </Link>
  );
}
