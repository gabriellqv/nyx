import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Issuer identification prefix used for simulated cards. It is not routable on any card network.
 */
const SIMULATED_ISSUER_PREFIX = '4532';
const PAN_LENGTH = 16;
const CARD_VALIDITY_YEARS = 4;

export function luhnCheckDigit(partialNumber: string): string {
  let sum = 0;
  let double = true;
  for (let index = partialNumber.length - 1; index >= 0; index -= 1) {
    let digit = Number(partialNumber[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return String((10 - (sum % 10)) % 10);
}

export function isLuhnValid(cardNumber: string): boolean {
  if (!/^\d{12,19}$/.test(cardNumber)) {
    return false;
  }
  return luhnCheckDigit(cardNumber.slice(0, -1)) === cardNumber.slice(-1);
}

/**
 * Generates a Luhn-valid card number with a cryptographically secure random account section.
 */
export function generateCardNumber(): string {
  let body = SIMULATED_ISSUER_PREFIX;
  while (body.length < PAN_LENGTH - 1) {
    body += String(randomInt(0, 10));
  }
  return `${body}${luhnCheckDigit(body)}`;
}

export function maskCardNumber(cardNumber: string): string {
  return `**** **** **** ${cardNumber.slice(-4)}`;
}

/**
 * Opaque reference to the card. It is random and therefore cannot be reversed into a card number.
 */
export function generateCardToken(): string {
  return `card_${randomBytes(16).toString('hex')}`;
}

export function expirationDateFrom(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const year = String((now.getUTCFullYear() + CARD_VALIDITY_YEARS) % 100).padStart(2, '0');
  return `${month}/${year}`;
}

export function isExpired(expirationDate: string, now: Date): boolean {
  const [monthText, yearText] = expirationDate.split('/');
  const month = Number(monthText);
  const year = 2000 + Number(yearText);
  // A card is valid through the last day of its expiration month.
  const firstDayAfterExpiry = Date.UTC(year, month, 1);
  return now.getTime() >= firstDayAfterExpiry;
}

function cardVerificationKey(): Buffer {
  const configuredKey = process.env.CARD_VERIFICATION_KEY;
  if (configuredKey) {
    return Buffer.from(configuredKey, 'hex');
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CARD_VERIFICATION_KEY is required in production');
  }
  return createHash('sha256').update(`nyx-card-verification-${process.env.NODE_ENV}`).digest();
}

/**
 * Derives the card security code from a secret key, the way issuers compute it inside an HSM.
 * Because it can be recomputed on demand, the code itself is never stored.
 */
export function deriveSecurityCode(cardId: string, expirationDate: string): string {
  const digest = createHmac('sha256', cardVerificationKey())
    .update(`${cardId}:${expirationDate}`)
    .digest();
  return String(digest.readUInt32BE(0) % 1000).padStart(3, '0');
}

/**
 * Derives a stable, Luhn-valid 16-digit simulated card number without storing the PAN.
 * When `last4` is provided (e.g. for legacy or seeded cards), the derived number preserves
 * those exact trailing four digits while still satisfying the Luhn checksum.
 */
export function deriveCardNumber(cardId: string, cardToken: string, last4?: string): string {
  const digest = createHmac('sha256', cardVerificationKey())
    .update(`pan:${cardId}:${cardToken}`)
    .digest();

  let defaultBody = SIMULATED_ISSUER_PREFIX;
  for (let i = 0; defaultBody.length < PAN_LENGTH - 1; i += 1) {
    defaultBody += String(digest.readUInt8(i % digest.length) % 10);
  }
  const defaultPan = `${defaultBody}${luhnCheckDigit(defaultBody)}`;

  if (!last4 || !/^\d{4}$/.test(last4) || defaultPan.endsWith(last4)) {
    return defaultPan;
  }

  // Position 11 (0-indexed) has Luhn weight 1, so exactly one digit 0..9 makes the full
  // 16-digit PAN valid while preserving the exact stored last four digits.
  let middle = '';
  for (let i = 0; i < 7; i += 1) {
    middle += String(digest.readUInt8((i + 12) % digest.length) % 10);
  }
  for (let adjust = 0; adjust <= 9; adjust += 1) {
    const candidate = `${SIMULATED_ISSUER_PREFIX}${middle}${adjust}${last4}`;
    if (isLuhnValid(candidate)) {
      return candidate;
    }
  }
  return defaultPan;
}

export function isSecurityCodeValid(
  cardId: string,
  expirationDate: string,
  providedCode: string,
): boolean {
  const expected = Buffer.from(deriveSecurityCode(cardId, expirationDate));
  const provided = Buffer.from(providedCode);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
