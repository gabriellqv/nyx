'use client';

import React from 'react';
import { useI18n } from '../lib/i18n';
import { NyxLogo } from './nyx-logo';

interface FooterProps {
  className?: string;
  compact?: boolean;
}

/**
 * Minimalist institutional footer for signed-in dashboard pages.
 */
export function Footer({ className = '' }: FooterProps): React.JSX.Element {
  const { t } = useI18n();

  const docsUrl = process.env.NEXT_PUBLIC_API_URL
    ? `${process.env.NEXT_PUBLIC_API_URL}/docs`
    : '/docs';

  return (
    <footer
      className={`mt-auto pt-6 pb-6 border-t border-white/[0.06] text-xs text-nyx-muted ${className}`}
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-center sm:text-left">
        <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3">
          <NyxLogo height={18} variant="wordmark" />
          <span className="text-[11px] text-nyx-muted/70 leading-relaxed">
            {t.footer.copyright}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <a
            href={docsUrl}
            target="_blank"
            rel="noreferrer"
            className="hover:text-white transition-colors text-[11px] text-nyx-highlight font-medium"
          >
            {t.footer.apiDocs}
          </a>
        </div>
      </div>
    </footer>
  );
}
