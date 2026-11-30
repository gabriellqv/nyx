'use client';

import React from 'react';
import Link from 'next/link';
import { CreditCardIcon, PixIcon, PlusIcon, ReceiptIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { routes } from '../shell/routes';

interface MobileHeroProps {
  totalBalanceLabel: string;
  isAdmin: boolean;
  /** Id of the deposit amount input, focused by the admin "Deposit" quick action. */
  depositInputId: string;
}

const tileClass =
  'rounded-2xl bg-[#16172a] hover:bg-[#1d1f36] border border-white/[0.04] py-3 px-1.5 flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group shadow-sm';
const tileLabelClass =
  'text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight';

/**
 * Balance card and quick actions shown at the top of the overview on small screens.
 */
export function MobileHero({
  totalBalanceLabel,
  isAdmin,
  depositInputId,
}: MobileHeroProps): React.JSX.Element {
  const { t } = useI18n();

  const focusDeposit = (): void => {
    const depositInput = document.getElementById(depositInputId);
    depositInput?.focus();
    depositInput?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="md:hidden flex flex-col gap-4 p-5 rounded-2xl bg-gradient-to-b from-[#151527] to-[#100F1D] border border-nyx-border shadow-xl">
      <div>
        <span className="text-[11px] text-nyx-muted uppercase tracking-wider font-medium">
          {t.metrics.totalLiquidity}
        </span>
        <div className="text-3xl font-bold text-nyx-text tracking-tight tabular-nums mt-1 font-sans">
          {totalBalanceLabel}
        </div>
        <div className="mt-2 text-[11px] text-nyx-muted">{t.metrics.auditedInCents}</div>
      </div>

      <div className="grid grid-cols-4 gap-2 pt-3 border-t border-nyx-border/60">
        <Link href={routes.pix} className={tileClass}>
          <div className="text-[#32BCAD] group-hover:scale-110 transition-transform duration-200">
            <PixIcon size={20} />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.pix}</span>
        </Link>

        {isAdmin ? (
          <button type="button" onClick={focusDeposit} className={tileClass}>
            <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
              <PlusIcon size={20} />
            </div>
            <span className={tileLabelClass}>{t.mobile.quickActions.deposit}</span>
          </button>
        ) : (
          <Link href={routes.transfers} className={tileClass}>
            <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
              <TransferIcon size={20} />
            </div>
            <span className={tileLabelClass}>{t.mobile.quickActions.transfer}</span>
          </Link>
        )}

        <Link href={routes.cards} className={tileClass}>
          <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
            <CreditCardIcon size={20} />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.cards}</span>
        </Link>

        <Link href={routes.statement} className={tileClass}>
          <div className="text-[#a78bfa] group-hover:scale-110 transition-transform duration-200">
            <ReceiptIcon size={20} />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.statement}</span>
        </Link>
      </div>
    </div>
  );
}
