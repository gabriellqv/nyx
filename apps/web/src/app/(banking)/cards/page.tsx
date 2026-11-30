'use client';

import React from 'react';
import { CardsManager } from '../../../components/cards-manager';
import { useAccounts } from '../../../lib/queries';
import { useSession } from '../../../lib/session/session-provider';

export default function CardsPage(): React.JSX.Element {
  const { apiFetch, isAdmin } = useSession();
  const { data: accounts = [] } = useAccounts();

  return <CardsManager accounts={accounts} apiFetch={apiFetch} isAdmin={isAdmin} />;
}
