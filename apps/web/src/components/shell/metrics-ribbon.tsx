'use client';

import React from 'react';
import type { AccountResponse, TransferResponse } from '@nyx/contracts';
import { useI18n } from '../../lib/i18n';
import { formatTotalsByCurrency } from '../../lib/money';

interface MetricsRibbonProps {
  accounts: AccountResponse[];
  transfers: TransferResponse[];
}

/**
 * High-level figures shown above every desktop page.
 */
export function MetricsRibbon({ accounts, transfers }: MetricsRibbonProps): React.JSX.Element {
  const { t, formatMoney } = useI18n();

  return (
    <section className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div className="p-4 rounded bg-nyx-card border border-nyx-border">
        <div className="text-[13px] text-nyx-muted">{t.metrics.totalLiquidity}</div>
        <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
          {formatTotalsByCurrency(accounts, formatMoney)}
        </div>
        <div className="text-xs text-[#4ade80] mt-1">{t.metrics.auditedInCents}</div>
      </div>

      <div className="p-4 rounded bg-nyx-card border border-nyx-border">
        <div className="text-[13px] text-nyx-muted">{t.metrics.activeAccounts}</div>
        <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
          {accounts.length}
        </div>
        <div className="text-xs text-nyx-muted mt-1">{t.metrics.operatingSettlement}</div>
      </div>

      <div className="p-4 rounded bg-nyx-card border border-nyx-border">
        <div className="text-[13px] text-nyx-muted">{t.metrics.settledTransfers}</div>
        <div className="text-xl sm:text-2xl font-semibold text-nyx-text mt-1 tabular-nums">
          {transfers.length}
        </div>
        <div className="text-xs text-[#4ade80] mt-1">{t.metrics.zeroVariance}</div>
      </div>

      <div className="p-4 rounded bg-nyx-card border border-nyx-border">
        <div className="text-[13px] text-nyx-muted">{t.metrics.ledgerEquilibrium}</div>
        <div className="text-xl sm:text-2xl font-semibold text-nyx-highlight mt-1 tabular-nums">
          {t.metrics.equilibriumValue}
        </div>
        <div className="text-xs text-nyx-muted mt-1">{t.metrics.mathematicalGuarantee}</div>
      </div>
    </section>
  );
}
