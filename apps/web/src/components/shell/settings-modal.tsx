'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AuditIcon, CloseIcon, OutboxIcon, RefreshIcon, SettingsIcon } from '../icons';
import { LanguageSwitch } from '../language-switch';
import { useI18n } from '../../lib/i18n';
import { usePrivacy } from '../../lib/privacy';
import { useSession } from '../../lib/session/session-provider';
import { routes } from './routes';

interface SettingsModalProps {
  onClose: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onSignOut?: () => void;
}

export function SettingsModal({
  onClose,
  onRefresh,
  isRefreshing = false,
  onSignOut,
}: SettingsModalProps): React.JSX.Element {
  const { t } = useI18n();
  const { user, isAdmin } = useSession();
  const { hideSensitiveData } = usePrivacy();

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtmlOverflow = html.style.overflow;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      html.style.overflow = previousHtmlOverflow;
      body.style.overflow = previousBodyOverflow;
      body.style.paddingRight = previousBodyPaddingRight;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150 overscroll-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-xl bg-nyx-card border border-nyx-border shadow-2xl p-6 flex flex-col gap-5 text-nyx-text"
        onClick={event => event.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h3
              id="settings-title"
              className="text-base font-semibold text-nyx-text flex items-center gap-2"
            >
              <SettingsIcon size={16} className="text-nyx-highlight" />
              <span>{t.settings.title}</span>
            </h3>
            <p className="text-xs text-nyx-muted mt-1 leading-relaxed">{t.settings.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-nyx-muted hover:text-nyx-text hover:bg-nyx-sidebar transition"
            aria-label={t.settings.close}
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-nyx-text">
              {t.settings.languageSectionTitle}
            </div>
            <div className="text-[11px] text-nyx-muted mt-0.5">
              {t.settings.languageSectionDescription}
            </div>
          </div>
          <LanguageSwitch />
        </div>

        {onRefresh && (
          <div className="md:hidden p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-nyx-text">{t.header.refreshTitle}</div>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="p-2 rounded-lg bg-nyx-card border border-nyx-border text-nyx-muted hover:text-nyx-text transition active:scale-[0.98] disabled:opacity-50 shrink-0"
              title={t.header.refreshTitle}
              aria-label={t.header.refreshTitle}
            >
              <RefreshIcon size={15} className={isRefreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        )}

        <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-nyx-text">
              {t.settings.operatorSectionTitle}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {t.settings.activeSession}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs pt-1 border-t border-nyx-border/40 font-mono">
            <span className="text-nyx-muted">{t.settings.operatorEmailLabel}</span>
            <span className="text-nyx-text font-medium">
              {hideSensitiveData ? '••••••••' : (user?.email ?? '-')}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-nyx-muted">{t.settings.operatorRoleLabel}</span>
            <span className="text-nyx-highlight font-medium">{user?.role ?? '-'}</span>
          </div>
        </div>

        {isAdmin && (
          <div className="p-4 rounded-lg bg-nyx-sidebar/60 border border-nyx-border/80 flex flex-col gap-3">
            <span className="text-xs font-semibold text-nyx-text">
              {t.settings.adminSectionTitle}
            </span>

            <div className="grid grid-cols-2 gap-2">
              <Link
                href={routes.reconciliation}
                onClick={onClose}
                className="px-2.5 py-1.5 rounded-lg text-xs border border-nyx-border bg-nyx-card hover:bg-nyx-border text-nyx-text transition flex items-center justify-center gap-1.5"
              >
                <AuditIcon size={14} className="text-nyx-highlight" />
                <span className="truncate">{t.settings.adminReconciliationButton}</span>
              </Link>

              <Link
                href={routes.outbox}
                onClick={onClose}
                className="px-2.5 py-1.5 rounded-lg text-xs border border-nyx-border bg-nyx-card hover:bg-nyx-border text-nyx-text transition flex items-center justify-center gap-1.5"
              >
                <OutboxIcon size={14} className="text-nyx-highlight" />
                <span className="truncate">{t.settings.adminOutboxButton}</span>
              </Link>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-nyx-border/50">
          {onSignOut ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/25 transition active:scale-[0.98]"
            >
              {t.auth.signOut}
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-sidebar hover:bg-nyx-border text-nyx-text border border-nyx-border transition active:scale-[0.98]"
          >
            {t.settings.close}
          </button>
        </div>
      </div>
    </div>
  );
}
