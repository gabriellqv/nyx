'use client';

import React, { useCallback, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { AlertIcon, EyeIcon, EyeOffIcon, MenuIcon, RefreshIcon } from '../icons';
import { NyxLogo } from '../nyx-logo';
import { Footer } from '../footer';
import { useI18n } from '../../lib/i18n';
import { ApiError } from '../../lib/api';
import { usePrivacy } from '../../lib/privacy';
import { useSession } from '../../lib/session/session-provider';
import { useAccounts, useTransfers } from '../../lib/queries';
import { DesktopNav, MobileNav } from './navigation';
import { NoticeBanner } from './notice';
import { SettingsModal } from './settings-modal';
import { pageTitle, routes } from './routes';

/**
 * Layout of every signed-in page: header with navigation, page heading, feedback banner, the
 * page itself, footer, settings dialog, and mobile bottom navigation.
 */
export function AppShell({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { user, signOut } = useSession();
  const { hideSensitiveData, toggleSensitiveData } = usePrivacy();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const accountsQuery = useAccounts();
  const transfersQuery = useTransfers();
  const isFetching = useIsFetching() > 0;
  const loadError = accountsQuery.error ?? transfersQuery.error;

  const handleSignOut = (): void => {
    signOut();
    router.replace(routes.overview);
  };
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const initial = user?.email ? user.email.charAt(0).toUpperCase() : 'N';

  return (
    <div className="min-h-dvh bg-nyx-background text-nyx-text flex flex-col overflow-x-clip">
      <header className="sticky top-0 z-40 bg-nyx-sidebar/95 backdrop-blur-md border-b border-nyx-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 lg:gap-8">
            <div className="flex items-center shrink-0">
              <NyxLogo height={24} />
            </div>
            <DesktopNav />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSensitiveData}
              aria-pressed={hideSensitiveData}
              className={`p-1.5 rounded-lg transition active:scale-[0.98] ${
                hideSensitiveData
                  ? 'text-nyx-highlight bg-white/[0.06] hover:bg-white/[0.1]'
                  : 'text-nyx-muted hover:text-white hover:bg-white/[0.06]'
              }`}
              title={hideSensitiveData ? t.header.showSensitiveData : t.header.hideSensitiveData}
              aria-label={
                hideSensitiveData ? t.header.showSensitiveData : t.header.hideSensitiveData
              }
            >
              {hideSensitiveData ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
            </button>

            <button
              type="button"
              onClick={() => void queryClient.invalidateQueries()}
              disabled={isFetching}
              className="hidden md:inline-flex p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition active:scale-[0.98]"
              title={t.header.refreshTitle}
              aria-label={t.header.refreshTitle}
            >
              <RefreshIcon size={16} className={isFetching ? 'animate-spin' : ''} />
            </button>

            <div
              className="w-7 h-7 rounded-full bg-nyx-card border border-nyx-border flex items-center justify-center font-mono text-xs font-bold text-nyx-highlight"
              title={hideSensitiveData ? undefined : (user?.email ?? 'User')}
            >
              {initial}
            </div>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-1.5 rounded-lg text-nyx-muted hover:text-white hover:bg-white/[0.06] transition active:scale-[0.98]"
              title={t.settings.title}
              aria-label={t.settings.title}
            >
              <MenuIcon size={19} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-4 md:py-5 pb-20 md:pb-4 flex flex-col gap-4 md:gap-5 flex-1">
        {pathname !== routes.overview &&
          pathname !== routes.pix &&
          pathname !== routes.transfers &&
          pathname !== routes.cards &&
          pathname !== routes.statement && (
            <div className="hidden md:flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nyx-border/60">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nyx-text font-sans">
                  {pageTitle(pathname, t)}
                </h1>
                <p className="text-xs text-nyx-muted mt-0.5">{t.header.subtitle}</p>
              </div>
            </div>
          )}

        <NoticeBanner />

        {loadError && (
          <div
            role="alert"
            className="p-3 rounded border text-xs flex items-center gap-2 bg-[#2d1622] border-[#5e223f] text-[#f87171]"
          >
            <AlertIcon size={15} />
            <span>
              {loadError instanceof ApiError
                ? loadError.message || t.notices.genericFailure
                : t.auth.apiOfflineWarning}
            </span>
          </div>
        )}

        {children}

        <Footer className="hidden md:block mt-auto" />

        {isSettingsOpen && (
          <SettingsModal
            onClose={closeSettings}
            onRefresh={() => void queryClient.invalidateQueries()}
            isRefreshing={isFetching}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      <MobileNav />
    </div>
  );
}
