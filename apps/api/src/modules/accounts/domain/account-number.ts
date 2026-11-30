import { randomInt } from 'node:crypto';

export const BRANCH_CODE = '0001';

/**
 * Mod-11 check digit over the branch and account number, weights descending from 11 to 2.
 */
export function accountCheckDigit(branch: string, number: string): string {
  const digits = `${branch}${number}`;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    sum += Number(digits[index]) * (digits.length + 1 - index);
  }
  const remainder = (sum * 10) % 11;
  return String(remainder === 10 ? 0 : remainder);
}

/**
 * Generates an account number in the "0001-123456-7" format: branch, six random digits from a
 * CSPRNG, and a check digit that catches typing mistakes.
 */
export function generateAccountNumber(): string {
  const number = String(randomInt(0, 1_000_000)).padStart(6, '0');
  return `${BRANCH_CODE}-${number}-${accountCheckDigit(BRANCH_CODE, number)}`;
}

export function isAccountNumberCollision(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'P2002') {
    return false;
  }
  const target = 'meta' in error ? JSON.stringify(error.meta) : '';
  return target.includes('account_number') || target.includes('accountNumber');
}

/**
 * Runs an operation that inserts a new account, retrying with a fresh account number if the
 * generated one is already taken.
 */
export async function withUniqueAccountNumber<T>(
  operation: (accountNumber: string) => Promise<T>,
  attempts = 5,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation(generateAccountNumber());
    } catch (error) {
      if (attempt >= attempts || !isAccountNumberCollision(error)) {
        throw error;
      }
    }
  }
}
