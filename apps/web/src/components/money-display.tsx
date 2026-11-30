'use client';

import React from 'react';
import { useI18n } from '../lib/i18n';

export interface MoneyDisplayProps {
  value: string | number | bigint;
  currency?: string;
  className?: string;
  symbolClassName?: string;
  amountClassName?: string;
  prefix?: string;
  suffix?: string;
}

/**
 * Institutional monetary display adhering to modern fintech typography standards (Stripe/Linear/Mercury).
 * Separates the currency prefix from numerical value using clean sans-serif typography,
 * guaranteeing crisp tabular digits and an elegant, proportional currency glyph without blocky quirks.
 */
export function MoneyDisplay({
  value,
  currency = 'BRL',
  className = '',
  symbolClassName = '',
  amountClassName = '',
  prefix,
  suffix,
}: MoneyDisplayProps): React.JSX.Element {
  const { formatMoneyParts } = useI18n();
  const { symbol, amount, isNegative } = formatMoneyParts(value, currency);

  return (
    <span
      className={`inline-flex items-baseline font-sans tabular-nums tracking-tight ${className}`}
    >
      {prefix && <span className="mr-0.5 select-none">{prefix}</span>}
      {isNegative && <span className="mr-0.5">-</span>}
      <span
        className={`font-sans font-medium text-nyx-muted text-[0.75em] mr-1.5 select-none tracking-normal ${symbolClassName}`}
      >
        {symbol}
      </span>
      <span className={amountClassName}>{amount}</span>
      {suffix && <span className="ml-1 text-nyx-muted text-[0.8em]">{suffix}</span>}
    </span>
  );
}
