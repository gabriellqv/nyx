'use client';

import React from 'react';
import { useI18n, type TranslationDictionary } from '../../lib/i18n';

interface CreditScoreCardProps {
  /** Score from 0 to 1000. Uses a placeholder value until the backend score engine is wired up. */
  score?: number;
  hideBalances?: boolean;
}

const MAX_SCORE = 1000;
const PLACEHOLDER_SCORE = 691;

function getScoreBand(
  score: number,
  t: TranslationDictionary,
): { label: string; barColor: string; badgeClass: string } {
  if (score <= 300) {
    return {
      label: t.cards.creditScoreLow,
      barColor: 'bg-rose-400',
      badgeClass: 'bg-rose-400 text-[#100f1d]',
    };
  }
  if (score <= 700) {
    return {
      label: t.cards.creditScoreRegular,
      barColor: 'bg-[#f5c142]',
      badgeClass: 'bg-[#f5c142] text-[#100f1d]',
    };
  }
  if (score <= 850) {
    return {
      label: t.cards.creditScoreGood,
      barColor: 'bg-emerald-400',
      badgeClass: 'bg-emerald-400 text-[#100f1d]',
    };
  }
  return {
    label: t.cards.creditScoreExcellent,
    barColor: 'bg-cyan-400',
    badgeClass: 'bg-cyan-400 text-[#100f1d]',
  };
}

/**
 * Credit score summary card on the overview page (ready to plug into the future backend score API).
 */
export function CreditScoreCard({
  score = PLACEHOLDER_SCORE,
  hideBalances = false,
}: CreditScoreCardProps): React.JSX.Element {
  const { t } = useI18n();
  const clamped = Math.max(0, Math.min(MAX_SCORE, Math.round(score)));
  const percent = (clamped / MAX_SCORE) * 100;
  const band = getScoreBand(clamped, t);

  return (
    <div className="h-full rounded-2xl bg-gradient-to-b from-[#16172e]/90 to-[#101122]/95 border border-white/[0.08] p-5 sm:p-6 shadow-sm flex flex-col justify-between gap-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm sm:text-base font-medium text-nyx-text">
          {t.cards.creditScoreTitle}
        </h2>
        <span className="text-[11px] font-mono text-nyx-muted">/{MAX_SCORE}</span>
      </div>

      <div
        className="w-full h-3 rounded-full bg-white/[0.1] overflow-hidden flex items-center"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={MAX_SCORE}
        aria-label={t.cards.creditScoreTitle}
      >
        <div
          className={`h-full rounded-l-full transition-all duration-500 ${band.barColor} ${
            percent < 100 ? 'border-r-[3px] border-[#131426]' : 'rounded-r-full'
          }`}
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        {hideBalances ? (
          <span className="text-2xl sm:text-3xl font-semibold tracking-widest text-nyx-muted select-none">
            •••
          </span>
        ) : (
          <span className="text-2xl sm:text-3xl font-semibold text-white tracking-tight tabular-nums font-sans">
            {clamped}
          </span>
        )}

        <span
          className={`px-3 py-1 rounded-lg text-xs font-semibold tracking-tight ${band.badgeClass}`}
        >
          {band.label}
        </span>
      </div>
    </div>
  );
}
