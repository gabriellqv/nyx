import { z } from 'zod';
import { accountResponseSchema } from './accounts.contract.js';
import { customerResponseSchema } from './customers.contract.js';

export const MINIMUM_CUSTOMER_AGE = 18;

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Validates a CPF using its two check digits. Shared by the API and the web console.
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

/**
 * Whole years between a birth date (YYYY-MM-DD) and a reference date, in UTC.
 */
export function ageOn(birthDate: string, reference: Date): number {
  const [year, month, day] = birthDate.split('-').map(Number) as [number, number, number];
  let age = reference.getUTCFullYear() - year;
  const birthdayPassed =
    reference.getUTCMonth() + 1 > month ||
    (reference.getUTCMonth() + 1 === month && reference.getUTCDate() >= day);
  if (!birthdayPassed) {
    age -= 1;
  }
  return age;
}

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Use the YYYY-MM-DD format' })
  .refine(value => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'Invalid date')
  .refine(value => new Date(`${value}T00:00:00Z`).getTime() <= Date.now(), {
    message: 'Birth date cannot be in the future',
  });

/**
 * Turns a registered user into a customer with a checking account.
 */
export const onboardingRequestSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .refine(value => value.split(/\s+/).length >= 2, { message: 'Enter first and last name' }),
  documentNumber: z
    .string()
    .trim()
    .refine(isValidCpf, { message: 'CPF is invalid' })
    .transform(onlyDigits),
  birthDate: isoDateSchema,
});
export type OnboardingRequest = z.infer<typeof onboardingRequestSchema>;

export const onboardingResponseSchema = z.object({
  customer: customerResponseSchema,
  account: accountResponseSchema,
});
export type OnboardingResponse = z.infer<typeof onboardingResponseSchema>;
