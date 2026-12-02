'use client';

import React, { useState } from 'react';
import { useI18n } from '../../lib/i18n';
import { formatTotalsByCurrency } from '../../lib/money';
import { useAccounts } from '../../lib/queries';
import { useSession } from '../../lib/session/session-provider';
import { useRunReconciliation } from '../reconciliation/use-run-reconciliation';
import { AccountsGrid } from './accounts-grid';
import { CreditCardSection } from './credit-card-section';
import { CreditLimitCard } from './credit-limit-card';
import { CreditScoreCard } from './credit-score-card';
import { DepositForm } from './deposit-form';
import { MobileHero } from './mobile-hero';
import { MetricsRibbon } from '../shell/metrics-ribbon';

const DEPOSIT_AMOUNT_INPUT_ID = 'deposit-amount';

/**
 * Accounts and balances, credit summary cards, and the administrator deposit form.
 */
export function OverviewDashboard(): React.JSX.Element {
  const { formatMoney } = useI18n();
  const { isAdmin } = useSession();
  const [hideBalances, setHideBalances] = useState(false);
  const accountsQuery = useAccounts();
  const accounts = accountsQuery.data ?? [];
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

      <CreditCardSection hideBalances={hideBalances} />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <div className="md:col-span-7 lg:col-span-8">
          <CreditLimitCard hideBalances={hideBalances} />
        </div>
        <div className="md:col-span-5 lg:col-span-4">
          <CreditScoreCard hideBalances={hideBalances} />
        </div>
      </div>

      {isAdmin && <DepositForm accounts={accounts} amountInputId={DEPOSIT_AMOUNT_INPUT_ID} />}
    </div>
  );
}
