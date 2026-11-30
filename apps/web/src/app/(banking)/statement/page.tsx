'use client';

import React from 'react';
import { StatementManager } from '../../../components/statement-manager';
import { useAccounts } from '../../../lib/queries';

export default function StatementPage(): React.JSX.Element {
  const { data: accounts = [] } = useAccounts();
  return <StatementManager accounts={accounts} />;
}
