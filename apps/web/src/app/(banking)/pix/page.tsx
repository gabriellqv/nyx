'use client';

import React from 'react';
import { PixManager } from '../../../components/pix-manager';
import { useAccounts, useInvalidateBalances } from '../../../lib/queries';
import { useSession } from '../../../lib/session/session-provider';

export default function PixPage(): React.JSX.Element {
  const { apiFetch, user } = useSession();
  const { data: accounts = [] } = useAccounts();
  const invalidateBalances = useInvalidateBalances();

  return (
    <PixManager
      accounts={accounts}
      apiFetch={apiFetch}
      onTransferSuccess={() => void invalidateBalances()}
      {...(user?.name ? { holderName: user.name } : {})}
    />
  );
}
