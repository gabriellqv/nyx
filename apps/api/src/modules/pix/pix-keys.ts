import type { PixKeyType } from '@nyx/contracts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Validates a CPF using its two check digits.
 */
export function isValidCpf(value: string): boolean {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }

  const checkDigit = (length: number): number => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(cpf[index]) * (length + 1 - index);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };

  return checkDigit(9) === Number(cpf[9]) && checkDigit(10) === Number(cpf[10]);
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Normalizes a phone number to E.164. The leading plus sign is required so that phone keys
 * cannot be confused with CPF keys, which also have 11 digits.
 */
export function normalizePhone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith('+')) {
    return null;
  }
  const digits = onlyDigits(trimmed);
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }
  return `+${digits}`;
}

/**
 * Normalizes a key typed by a payer into the canonical form it is stored under.
 */
export function normalizeLookupKey(raw: string): string {
  const value = raw.trim();
  if (value.includes('@')) {
    return normalizeEmail(value);
  }
  if (value.startsWith('+')) {
    return normalizePhone(value) ?? value;
  }
  if (UUID_PATTERN.test(value)) {
    return value.toLowerCase();
  }
  if (/^[\d.\-\s]+$/.test(value) && onlyDigits(value).length === 11) {
    return onlyDigits(value);
  }
  return value;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value) && value.length <= 77;
}

export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? '';
  if (parts.length <= 1) {
    return `${first.slice(0, 3)}***`;
  }
  const last = parts[parts.length - 1] ?? '';
  return `${first} ${last.slice(0, 1)}***`;
}

export function maskDocument(document: string): string {
  const digits = onlyDigits(document);
  if (digits.length === 11) {
    return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
  }
  if (digits.length === 14) {
    return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/****-**`;
  }
  return '***';
}

export function maskAccountNumber(accountNumber: string): string {
  return accountNumber.length <= 4 ? `***${accountNumber}` : `***${accountNumber.slice(-4)}`;
}

export function maskKeyValue(keyType: PixKeyType, keyValue: string): string {
  if (keyType === 'cpf') return maskDocument(keyValue);
  if (keyType === 'email') {
    const [local = '', domain = ''] = keyValue.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (keyType === 'phone') return `${keyValue.slice(0, 5)}*****${keyValue.slice(-2)}`;
  return `${keyValue.slice(0, 8)}...`;
}
