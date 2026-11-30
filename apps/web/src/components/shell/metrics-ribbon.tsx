'use client';

import React from 'react';
import type { AccountResponse, TransferResponse } from '@nyx/contracts';
import { ActivityIcon, LedgerIcon, ShieldCheckIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { totalsByCurrency } from '../../lib/money';
import { MoneyDisplay } from '../money-display';

interface MetricsRibbonProps {
  accounts: AccountResponse[];
  transfers: TransferResponse[];
}

/**
 * High-level figures shown above every desktop page with institutional polish.
 */
export function MetricsRibbon({ accounts, transfers }: MetricsRibbonProps): React.JSX.Element {
  const { t } = useI18n();
  const totals = totalsByCurrency(accounts);

  return (
    <section className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-emerald-500/30 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-emerald-500/60 before:via-emerald-500/20 before:to-transparent">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.totalLiquidity}</span>
          <div className="w-6 h-6 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <ShieldCheckIcon size={14} />
          </div>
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
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>{t.metrics.auditedInCents}</span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-[#7963b5]/40 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-[#7963b5]/60 before:via-[#7963b5]/20 before:to-transparent">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.activeAccounts}</span>
          <div className="w-6 h-6 rounded-md bg-[#7963b5]/10 border border-[#7963b5]/20 flex items-center justify-center text-nyx-highlight">
            <LedgerIcon size={14} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-semibold text-white tracking-tight tabular-nums font-sans">
          {accounts.length}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-nyx-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-[#7963b5]" />
          <span>{t.metrics.operatingSettlement}</span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-cyan-500/30 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-cyan-500/60 before:via-cyan-500/20 before:to-transparent">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.settledTransfers}</span>
          <div className="w-6 h-6 rounded-md bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
            <TransferIcon size={14} />
          </div>
        </div>
        <div className="text-xl sm:text-2xl font-semibold text-white tracking-tight tabular-nums font-sans">
          {transfers.length}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-cyan-400 font-medium">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
          <span>{t.metrics.zeroVariance}</span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#16172e]/90 to-[#111222]/90 border border-white/[0.07] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-sm hover:border-purple-500/30 transition-colors before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-gradient-to-r before:from-purple-500/60 before:via-purple-500/20 before:to-transparent">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-nyx-muted">{t.metrics.ledgerEquilibrium}</span>
          <div className="w-6 h-6 rounded-md bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
            <ActivityIcon size={14} />
          </div>
        </div>
        <div className="text-base sm:text-lg font-semibold text-[#e5e0f0] tracking-tight font-sans truncate">
          {t.metrics.equilibriumValue}
        </div>
        <div className="flex items-center gap-1.5 text-[11px] text-purple-300/80">
          <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
          <span>{t.metrics.mathematicalGuarantee}</span>
        </div>
      </div>
    </section>
  );
}
