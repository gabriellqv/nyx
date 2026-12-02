'use client';

import React, { useCallback, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { AlertIcon, RefreshIcon, SettingsIcon } from '../icons';
import { NyxLogo } from '../nyx-logo';
import { Footer } from '../footer';
import { useI18n } from '../../lib/i18n';
import { ApiError } from '../../lib/api';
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
              onClick={() => setIsSettingsOpen(true)}
              className="p-1.5 rounded-lg bg-nyx-card border border-nyx-border text-nyx-muted hover:text-nyx-text transition active:scale-[0.98]"
              title={t.settings.title}
              aria-label={t.settings.title}
            >
              <SettingsIcon size={14} />
            </button>

            <button
              type="button"
              onClick={() => void queryClient.invalidateQueries()}
              disabled={isFetching}
              className="hidden md:inline-flex p-1.5 rounded-lg bg-nyx-card border border-nyx-border text-nyx-muted hover:text-nyx-text transition active:scale-[0.98]"
              title={t.header.refreshTitle}
              aria-label={t.header.refreshTitle}
            >
              <RefreshIcon size={14} className={isFetching ? 'animate-spin' : ''} />
            </button>

            <div className="flex items-center gap-2 pl-2 border-l border-nyx-border">
              <div
                className="w-7 h-7 rounded-full bg-nyx-card border border-nyx-border flex items-center justify-center font-mono text-xs font-bold text-nyx-highlight"
                title={user?.email ?? 'User'}
              >
                {initial}
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="hidden sm:inline-block px-2.5 py-1 rounded-lg text-xs border border-nyx-border text-nyx-muted hover:text-nyx-text active:scale-[0.98] transition"
              >
                {t.auth.signOut}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 pb-36 md:pb-8 flex flex-col gap-6 flex-1">
        {/* Mobile identity and status bar */}
        <div className="md:hidden flex items-center justify-between p-3.5 rounded-2xl bg-nyx-card border border-nyx-border shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-nyx-sidebar border border-nyx-border flex items-center justify-center font-mono text-sm font-bold text-nyx-highlight">
              {initial}
            </div>
            <div>
              <div className="text-xs font-semibold text-nyx-text">
                {t.mobile.greeting(
                  user?.email ? user.email.split('@')[0] : t.settings.defaultOperator,
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-nyx-muted font-mono mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>{t.settings.activeSession}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 rounded-xl bg-nyx-sidebar border border-nyx-border text-nyx-muted hover:text-nyx-text active:scale-95 transition"
              title={t.settings.title}
              aria-label={t.settings.title}
            >
              <SettingsIcon size={15} />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-2.5 py-1.5 rounded-xl bg-nyx-sidebar border border-nyx-border text-[11px] text-nyx-muted hover:text-nyx-text active:scale-95 transition"
            >
              {t.auth.signOut}
            </button>
          </div>
        </div>

        {pathname !== routes.overview && (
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

        <Footer className="mt-12" />

        {isSettingsOpen && (
          <SettingsModal
            onClose={closeSettings}
            onRefresh={() => void queryClient.invalidateQueries()}
            isRefreshing={isFetching}
          />
        )}
      </main>

      <MobileNav />
    </div>
  );
}
