'use client';

import React from 'react';
import type { AccountResponse, TransferResponse } from '@nyx/contracts';
import { ShieldCheckIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { totalsByCurrency } from '../../lib/money';
import { MoneyDisplay } from '../money-display';

interface MetricsRibbonProps {
  accounts: AccountResponse[];
  transfers: TransferResponse[];
}

/**
 * High-level summary figures shown at the top of the desktop overview page.
 */
export function MetricsRibbon({ accounts, transfers }: MetricsRibbonProps): React.JSX.Element {
  const { t } = useI18n();
  const totals = totalsByCurrency(accounts);

  return (
    <section className="hidden md:grid grid-cols-2 gap-3.5">
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-emerald-500/30 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-emerald-500/50">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.totalLiquidity}</span>
          <ShieldCheckIcon size={20} className="text-emerald-400 shrink-0" />
        </div>
        <div className="text-xl sm:text-2xl font-semibold text-white tracking-tight tabular-nums font-sans flex items-baseline flex-wrap gap-x-2 gap-y-1">
          {totals.length > 0 ? (
            totals.map(({ currency, total }, idx) => (
              <React.Fragment key={currency}>
                {idx > 0 && <span className="text-nyx-muted text-sm select-none">·</span>}
                <MoneyDisplay value={total} currency={currency} />
              </React.Fragment>
            ))
          ) : (
            <MoneyDisplay value="0" currency="BRL" />
          )}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-cyan-500/30 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-cyan-500/50">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.settledTransfers}</span>
          <TransferIcon size={20} className="text-cyan-400 shrink-0" />
        </div>
        <div className="text-xl sm:text-2xl font-semibold text-white tracking-tight tabular-nums font-sans">
          {transfers.length}
        </div>
      </div>
    </section>
  );
}
