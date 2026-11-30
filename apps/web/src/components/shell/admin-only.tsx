'use client';

import React from 'react';
import Link from 'next/link';
import { LockIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { useSession } from '../../lib/session/session-provider';
import { routes } from './routes';

/**
 * Renders its children only for administrators. Other users see a not-authorized message; the
 * API enforces the same rule, so this only avoids requests that would be rejected.
 */
export function AdminOnly({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { t } = useI18n();
  const { isAdmin } = useSession();

  if (isAdmin) {
    return <>{children}</>;
  }

  return (
    <section
      aria-labelledby="not-authorized-title"
      className="p-10 rounded-xl border border-dashed border-nyx-border bg-nyx-card/40 text-center flex flex-col items-center justify-center gap-4"
    >
      <div className="w-12 h-12 rounded-xl bg-nyx-sidebar border border-nyx-border flex items-center justify-center text-nyx-highlight">
        <LockIcon size={22} />
      </div>
      <div className="flex flex-col gap-1 max-w-sm">
        <h2 id="not-authorized-title" className="text-sm font-semibold text-nyx-text">
          {t.admin.notAuthorizedTitle}
        </h2>
        <p className="text-xs text-nyx-muted leading-relaxed">{t.admin.notAuthorizedText}</p>
      </div>
      <Link
        href={routes.overview}
        className="px-4 py-2 rounded-lg text-xs font-medium bg-nyx-primary hover:bg-nyx-primary-hover text-white transition active:scale-[0.98]"
      >
        {t.admin.backToOverview}
      </Link>
    </section>
  );
}
