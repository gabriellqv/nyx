'use client';

import React from 'react';
import Link from 'next/link';
import { CreditCardIcon, PixIcon, PlusIcon, ReceiptIcon, TransferIcon } from '../icons';
import { useI18n } from '../../lib/i18n';
import { routes } from '../shell/routes';

interface MobileHeroProps {
  totalBalanceLabel: string;
  hideBalances?: boolean;
  isAdmin: boolean;
  /** Id of the deposit amount input, focused by the admin "Deposit" quick action. */
  depositInputId: string;
}

const tileClass =
  'flex flex-col items-center justify-center gap-2 transition-all duration-200 active:scale-95 group';
const tileCircleClass =
  'w-14 h-14 rounded-full bg-[#16172a] group-hover:bg-[#1d1f36] border border-white/[0.06] group-hover:border-nyx-highlight/30 flex items-center justify-center shadow-sm transition-all duration-200';
const tileLabelClass =
  'text-[11px] font-medium text-[#d4ceee] group-hover:text-white transition-colors truncate max-w-full tracking-tight';

/**
 * Balance card and quick actions shown at the top of the overview on small screens.
 */
export function MobileHero({
  totalBalanceLabel,
  hideBalances = false,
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
    <div className="md:hidden flex flex-col gap-3.5 p-4 rounded-3xl bg-gradient-to-b from-[#151527] to-[#100F1D] border border-nyx-border shadow-xl">
      <div>
        <span className="text-[11px] text-nyx-muted uppercase tracking-wider font-medium">
          {t.metrics.totalLiquidity}
        </span>
        <div className="text-3xl font-bold text-nyx-text tracking-tight tabular-nums mt-0.5 font-sans">
          {hideBalances ? (
            <span className="tracking-widest text-nyx-muted select-none">••••••</span>
          ) : (
            totalBalanceLabel
          )}
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 pt-3.5 border-t border-nyx-border/60">
        <Link href={routes.pix} className={tileClass}>
          <div className={`${tileCircleClass} text-[#32BCAD]`}>
            <PixIcon
              size={21}
              className="group-hover:scale-110 transition-transform duration-200"
            />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.pix}</span>
        </Link>

        {isAdmin ? (
          <button type="button" onClick={focusDeposit} className={tileClass}>
            <div className={`${tileCircleClass} text-[#a78bfa]`}>
              <PlusIcon
                size={21}
                className="group-hover:scale-110 transition-transform duration-200"
              />
            </div>
            <span className={tileLabelClass}>{t.mobile.quickActions.deposit}</span>
          </button>
        ) : (
          <Link href={routes.transfers} className={tileClass}>
            <div className={`${tileCircleClass} text-[#a78bfa]`}>
              <TransferIcon
                size={21}
                className="group-hover:scale-110 transition-transform duration-200"
              />
            </div>
            <span className={tileLabelClass}>{t.mobile.quickActions.transfer}</span>
          </Link>
        )}

        <Link href={routes.cards} className={tileClass}>
          <div className={`${tileCircleClass} text-[#a78bfa]`}>
            <CreditCardIcon
              size={21}
              className="group-hover:scale-110 transition-transform duration-200"
            />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.cards}</span>
        </Link>

        <Link href={routes.statement} className={tileClass}>
          <div className={`${tileCircleClass} text-[#a78bfa]`}>
            <ReceiptIcon
              size={21}
              className="group-hover:scale-110 transition-transform duration-200"
            />
          </div>
          <span className={tileLabelClass}>{t.mobile.quickActions.statement}</span>
        </Link>
      </div>
    </div>
  );
}
