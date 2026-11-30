const MAX_MINOR_UNITS = 9223372036854775807n;

/**
 * Converts a user-typed major-unit amount ("19.99") into an exact minor-unit string ("1999")
 * without floating-point arithmetic. Accepts a comma as decimal separator. Returns null when the
 * value is not a positive amount with at most the currency's number of fraction digits.
 */
export function parseMajorAmountToMinorUnits(value: string, currency: string): string | null {
  const fractionDigits =
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const normalized = value.trim().replace(',', '.');
  const decimalPattern = fractionDigits > 0 ? `(?:\\.\\d{0,${fractionDigits}})?` : '';
  if (!new RegExp(`^\\d+${decimalPattern}$`).test(normalized)) {
    return null;
  }

  const [whole = '0', fraction = ''] = normalized.split('.');
  const amount = BigInt(`${whole}${fraction.padEnd(fractionDigits, '0')}`);
  if (amount <= 0n || amount > MAX_MINOR_UNITS) {
    return null;
  }
  return amount.toString();
}

/**
 * Formats minor units as a plain decimal string ("1999" -> "19.99"), used for payloads such as
 * the Pix BR Code that require a dot-separated amount.
 */
export function minorUnitsToDecimalString(minorUnits: string, fractionDigits = 2): string {
  const padded = minorUnits.padStart(fractionDigits + 1, '0');
  return `${padded.slice(0, -fractionDigits)}.${padded.slice(-fractionDigits)}`;
}

/**
 * Sums balances per currency. Amounts in different currencies are never added together.
 */
export function totalsByCurrency(
  items: ReadonlyArray<{ balance: string; currency: string }>,
): Array<{ currency: string; total: string }> {
  const totals = new Map<string, bigint>();
  for (const item of items) {
    totals.set(item.currency, (totals.get(item.currency) ?? 0n) + BigInt(item.balance));
  }
  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([currency, total]) => ({ currency, total: total.toString() }));
}

/**
 * Formats the per-currency totals side by side ("R$ 10,00 · US$ 5.00"), never summed together.
 * Falls back to a zero BRL amount when there are no balances.
 */
export function formatTotalsByCurrency(
  items: ReadonlyArray<{ balance: string; currency: string }>,
  formatMoney: (minorUnits: string, currency: string) => string,
): string {
  return (
    totalsByCurrency(items)
      .map(({ total, currency }) => formatMoney(total, currency))
      .join(' · ') || formatMoney('0', 'BRL')
  );
}
