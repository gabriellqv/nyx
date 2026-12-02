'use client';

import React from 'react';
import { useI18n } from '../../lib/i18n';
import { formatTotalsByCurrency } from '../../lib/money';
import { usePrivacy } from '../../lib/privacy';
import { useAccounts } from '../../lib/queries';
import { useSession } from '../../lib/session/session-provider';
import { CreditCardSection } from './credit-card-section';
import { CreditLimitCard } from './credit-limit-card';
import { CreditScoreCard } from './credit-score-card';
import { DepositForm } from './deposit-form';
import { MobileHero } from './mobile-hero';
import { MetricsRibbon } from '../shell/metrics-ribbon';

const DEPOSIT_AMOUNT_INPUT_ID = 'deposit-amount';

/**
 * Total balance hero, credit card summary, credit limit, score, and administrator deposit form.
 */
export function OverviewDashboard(): React.JSX.Element {
  const { formatMoney } = useI18n();
  const { isAdmin } = useSession();
  const { hideSensitiveData } = usePrivacy();
  const accountsQuery = useAccounts();
  const accounts = accountsQuery.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <MobileHero
        totalBalanceLabel={formatTotalsByCurrency(accounts, formatMoney)}
        hideBalances={hideSensitiveData}
        isAdmin={isAdmin}
        depositInputId={DEPOSIT_AMOUNT_INPUT_ID}
      />

      <MetricsRibbon accounts={accounts} hideBalances={hideSensitiveData} />

      <CreditCardSection hideBalances={hideSensitiveData} />

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <div className="md:col-span-7 lg:col-span-8">
          <CreditLimitCard hideBalances={hideSensitiveData} />
        </div>
        <div className="md:col-span-5 lg:col-span-4">
          <CreditScoreCard hideBalances={hideSensitiveData} />
        </div>
      </div>

      {isAdmin && <DepositForm accounts={accounts} amountInputId={DEPOSIT_AMOUNT_INPUT_ID} />}
    </div>
  );
}
