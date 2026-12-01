'use client';

import React from 'react';
import Link from 'next/link';
import type { AccountResponse } from '@nyx/contracts';
import { EyeIcon, EyeOffIcon, PixIcon, ReceiptIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { totalsByCurrency } from '../../lib/money';
import { MoneyDisplay } from '../money-display';
import { routes } from './routes';

interface MetricsRibbonProps {
  accounts: AccountResponse[];
  hideBalances?: boolean;
  onToggleHideBalances?: () => void;
}

/**
 * Clean flat typography balance hero with quick actions for the desktop overview page.
 */
export function MetricsRibbon({
  accounts,
  hideBalances = false,
  onToggleHideBalances,
}: MetricsRibbonProps): React.JSX.Element {
  const { t } = useI18n();
  const totals = totalsByCurrency(accounts);

  return (
    <section className="hidden md:flex items-end justify-between gap-6 flex-wrap pt-1 pb-5 border-b border-white/[0.07]">
      <h1 className="sr-only">{t.header.overviewTitle}</h1>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.totalLiquidity}</span>
          {onToggleHideBalances && (
            <button
              type="button"
              onClick={onToggleHideBalances}
              className="p-1 rounded-md text-nyx-muted hover:text-white hover:bg-white/[0.06] transition-colors"
              aria-label={hideBalances ? t.metrics.showBalance : t.metrics.hideBalance}
              title={hideBalances ? t.metrics.showBalance : t.metrics.hideBalance}
            >
              {hideBalances ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
            </button>
          )}
        </div>

        <div className="text-3xl sm:text-4xl font-semibold text-white tracking-tight tabular-nums font-sans flex items-baseline flex-wrap gap-x-3 gap-y-1">
          {hideBalances ? (
            <span className="tracking-widest text-nyx-muted select-none">••••••</span>
          ) : totals.length > 0 ? (
            totals.map(({ currency, total }, idx) => (
              <React.Fragment key={currency}>
                {idx > 0 && <span className="text-nyx-muted text-lg select-none">·</span>}
                <MoneyDisplay
                  value={total}
                  currency={currency}
                  symbolClassName="text-xl sm:text-2xl text-nyx-muted font-medium"
                />
              </React.Fragment>
            ))
          ) : (
            <MoneyDisplay
              value="0"
              currency="BRL"
              symbolClassName="text-xl sm:text-2xl text-nyx-muted font-medium"
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        <Link
          href={routes.transfers}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-nyx-primary hover:bg-nyx-primary-hover text-white text-xs font-semibold shadow-md shadow-nyx-primary/25 border border-nyx-highlight/20 transition active:scale-[0.98]"
        >
          <TransferIcon size={15} />
          <span>{t.mobile.quickActions.transfer}</span>
        </Link>
        <Link
          href={routes.pix}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-nyx-highlight/30 text-nyx-text hover:text-white text-xs font-medium transition active:scale-[0.98]"
        >
          <PixIcon size={15} className="text-[#32BCAD]" />
          <span>{t.nav.pix}</span>
        </Link>
        <Link
          href={routes.statement}
          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-nyx-highlight/30 text-nyx-text hover:text-white text-xs font-medium transition active:scale-[0.98]"
        >
          <ReceiptIcon size={15} />
          <span>{t.nav.statement}</span>
        </Link>
      </div>
    </section>
  );
}
