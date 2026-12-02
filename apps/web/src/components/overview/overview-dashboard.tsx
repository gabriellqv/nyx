'use client';

import React, { useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { formatTotalsByCurrency } from '../../lib/money';
import { useAccounts, useTransfers } from '../../lib/queries';
import { useSession } from '../../lib/session/session-provider';
import { useRunReconciliation } from '../reconciliation/use-run-reconciliation';
import { AccountsGrid } from './accounts-grid';
import { CreditLimitCard } from './credit-limit-card';
import { DepositForm } from './deposit-form';
import { MobileHero } from './mobile-hero';
import { RecentTransfers } from './recent-transfers';
import { MetricsRibbon } from '../shell/metrics-ribbon';

const DEPOSIT_AMOUNT_INPUT_ID = 'deposit-amount';

/**
 * Accounts and balances, the administrator deposit form, and the latest transfers.
 */
export function OverviewDashboard(): React.JSX.Element {
  const { formatMoney } = useI18n();
  const { isAdmin } = useSession();
  const [hideBalances, setHideBalances] = useState(false);
  const accountsQuery = useAccounts();
  const transfersQuery = useTransfers();
  const accounts = accountsQuery.data ?? [];
  const transfers = transfersQuery.data ?? [];
  const reconciliation = useRunReconciliation(accounts);

  return (
    <div className="flex flex-col gap-6">
      <MobileHero
        totalBalanceLabel={formatTotalsByCurrency(accounts, formatMoney)}
        isAdmin={isAdmin}
        depositInputId={DEPOSIT_AMOUNT_INPUT_ID}
      />

      <MetricsRibbon
        accounts={accounts}
        hideBalances={hideBalances}
        onToggleHideBalances={() => setHideBalances(prev => !prev)}
      />

      <AccountsGrid
        accounts={accounts}
        loading={accountsQuery.isPending}
        hideBalances={hideBalances}
        onReconcile={accountId => void reconciliation.run(accountId)}
      />

      <CreditLimitCard hideBalances={hideBalances} />

      {isAdmin && <DepositForm accounts={accounts} amountInputId={DEPOSIT_AMOUNT_INPUT_ID} />}

      <RecentTransfers
        transfers={transfers}
        accounts={accounts}
        loading={transfersQuery.isPending}
      />
    </div>
  );
}
