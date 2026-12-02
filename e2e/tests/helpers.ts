import { type Page, expect } from '@playwright/test';

export const DEMO_USER = {
  email: process.env.NYX_DEMO_EMAIL ?? 'cliente@nyx.app',
  password: process.env.NYX_DEMO_PASSWORD ?? 'NyxClient2026!#Secure',
};

export const ADMIN_USER = {
  email: process.env.GABRIEL_EMAIL ?? 'gabriel@nyx.app',
  password: process.env.GABRIEL_PASSWORD ?? 'Gabriel2026!#Nyx',
};

/**
 * Generates an 11-digit CPF with valid check digits.
 */
export function generateValidCpf(): string {
  const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));

  const checkDigit = (length: number, values: number[]): number => {
    let sum = 0;
    for (let i = 0; i < length; i++) {
      sum += values[i] * (length + 1 - i);
    }
    const rem = (sum * 10) % 11;
    return rem === 10 ? 0 : rem;
  };

  const d9 = checkDigit(9, digits);
  digits.push(d9);
  const d10 = checkDigit(10, digits);
  digits.push(d10);

  return digits.join('');
}

/**
 * Signs in a user through the UI form.
 */
export async function loginAs(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/');

  // If already logged in, open settings and sign out first
  const settingsBtn = page.getByRole('button', { name: /(?:Settings|Configurações)/i }).first();
  if (await settingsBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await settingsBtn.click();
    const signOutBtn = page.getByRole('button', { name: /(?:Sign out|Sair)/i }).first();
    await expect(signOutBtn).toBeVisible({ timeout: 5000 });
    await signOutBtn.click();
    await page.waitForLoadState('networkidle').catch(() => undefined);
  }

  // Ensure we are on login form
  const emailInput = page.locator('input#auth-email');
  await expect(emailInput).toBeVisible({ timeout: 10000 });

  await emailInput.fill(email);
  await page.locator('input#auth-password').fill(password);
  await page.locator('button[type="submit"]').click();

  // Wait until authenticated: header menu button or onboarding visible
  await expect(
    page
      .getByRole('button', { name: /(?:Settings|Configurações)/i })
      .first()
      .or(page.locator('#onboarding-name')),
  ).toBeVisible({ timeout: 15000 });
}
