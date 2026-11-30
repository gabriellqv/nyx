'use client';

import React, { createContext, useContext, useMemo, useState } from 'react';
import { AlertIcon, CheckIcon, CloseIcon } from '../icons';
import { useI18n } from '../../lib/i18n';

export interface Notice {
  type: 'ok' | 'error';
  message: string;
}

interface NoticeContextValue {
  notice: Notice | null;
  showNotice: (notice: Notice) => void;
  clearNotice: () => void;
}

const NoticeContext = createContext<NoticeContextValue | null>(null);

/**
 * Holds the console-wide feedback banner (transfer, deposit, reconciliation, onboarding results).
 */
export function NoticeProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [notice, setNotice] = useState<Notice | null>(null);
  const value = useMemo<NoticeContextValue>(
    () => ({ notice, showNotice: setNotice, clearNotice: () => setNotice(null) }),
    [notice],
  );
  return <NoticeContext.Provider value={value}>{children}</NoticeContext.Provider>;
}

export function useNotice(): NoticeContextValue {
  const context = useContext(NoticeContext);
  if (!context) {
    throw new Error('useNotice must be used within a NoticeProvider');
  }
  return context;
}

export function NoticeBanner(): React.JSX.Element | null {
  const { t } = useI18n();
  const { notice, clearNotice } = useNotice();
  if (!notice) return null;

  return (
    <div
      role={notice.type === 'error' ? 'alert' : 'status'}
      className={`p-3 rounded border text-xs flex items-center justify-between gap-3 ${
        notice.type === 'ok'
          ? 'bg-[#142328] border-[#224840] text-[#4ade80]'
          : 'bg-[#2d1622] border-[#5e223f] text-[#f87171]'
      }`}
    >
      <div className="flex items-center gap-2">
        {notice.type === 'ok' ? <CheckIcon size={15} /> : <AlertIcon size={15} />}
        <span>{notice.message}</span>
      </div>
      <button
        type="button"
        onClick={clearNotice}
        className="hover:opacity-75"
        aria-label={t.settings.close}
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}
