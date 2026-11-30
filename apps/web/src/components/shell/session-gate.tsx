'use client';

import React from 'react';
import type { OnboardingResponse } from '@nyx/contracts';
import { AuthScreen } from '../auth-screen';
import { OnboardingScreen } from '../onboarding-screen';
import { NyxLogo } from '../nyx-logo';
import { useI18n } from '../../lib/i18n';
import { useSession } from '../../lib/session/session-provider';
import { AppShell } from './app-shell';
import { NoticeProvider, useNotice } from './notice';

/**
 * Decides what a visitor sees: a splash while the session is being restored, the sign-in screen
 * when there is no session, onboarding for users who are not customers yet, and otherwise the
 * console page inside the application shell.
 */
export function SessionGate({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { user } = useSession();
  // A new provider per user, so feedback from one session never shows up in the next.
  return (
    <NoticeProvider key={user?.id ?? 'signed-out'}>
      <GateContent>{children}</GateContent>
    </NoticeProvider>
  );
}

function GateContent({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { t } = useI18n();
  const { showNotice } = useNotice();
  const { accessToken, user, restoring, apiFetch, applySession, signOut, completeOnboarding } =
    useSession();

  if (!accessToken && restoring) {
    return (
      <main
        className="min-h-dvh bg-nyx-background flex items-center justify-center"
        aria-busy="true"
      >
        <NyxLogo height={28} />
      </main>
    );
  }

  if (!accessToken) {
    return <AuthScreen onAuthenticated={applySession} />;
  }

  if (user?.role === 'user' && !user.customerId) {
    const handleOnboarded = (result: OnboardingResponse): void => {
      completeOnboarding(result.customer.id);
      showNotice({ type: 'ok', message: t.onboarding.completed(result.account.accountNumber) });
    };
    return (
      <OnboardingScreen
        user={user}
        apiFetch={apiFetch}
        onCompleted={handleOnboarded}
        onSignOut={signOut}
      />
    );
  }

  return <AppShell>{children}</AppShell>;
}
