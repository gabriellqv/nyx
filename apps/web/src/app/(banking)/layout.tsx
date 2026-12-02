'use client';

import React from 'react';
import { QueryProvider } from '../../lib/queries';
import { PrivacyProvider } from '../../lib/privacy';
import { SessionProvider } from '../../lib/session/session-provider';
import { SessionGate } from '../../components/shell/session-gate';

/**
 * Every console page shares one query cache and one session. The gate shows the sign-in or
 * onboarding screen until there is a session for a customer or an operator.
 */
export default function BankingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>): React.JSX.Element {
  return (
    <QueryProvider>
      <SessionProvider>
        <PrivacyProvider>
          <SessionGate>{children}</SessionGate>
        </PrivacyProvider>
      </SessionProvider>
    </QueryProvider>
  );
}
