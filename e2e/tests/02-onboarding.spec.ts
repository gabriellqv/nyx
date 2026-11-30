import { test, expect } from '@playwright/test';
import { generateValidCpf } from './helpers';

test.describe('Registration and Customer Onboarding', () => {
  test('should register a new user and complete onboarding to open an account', async ({
    page,
  }) => {
    await page.goto('/');

    // Switch to registration mode
    const switchBtn = page.getByRole('button', {
      name: /(?:Don't have an account|Não tem uma conta)/i,
    });
    await expect(switchBtn).toBeVisible();
    await switchBtn.click();

    // Fill registration form
    const uniqueEmail = `novocliente-${Date.now()}@nyx.local`;
    await page.locator('input#auth-name').fill('Lucas Oliveira');
    await page.locator('input#auth-email').fill(uniqueEmail);
    await page.locator('input#auth-password').fill('SenhaForte123!');
    await page.locator('button[type="submit"]').click();

    // Verify redirected to onboarding screen
    const cpfInput = page.locator('input#onboarding-cpf');
    await expect(cpfInput).toBeVisible({ timeout: 15000 });

    // Fill onboarding form
    const validCpf = generateValidCpf();
    await cpfInput.fill(validCpf);
    await page.locator('input#onboarding-birth').fill('1992-07-20');

    // Submit onboarding
    await page.locator('button[type="submit"]').click();

    // Verify redirected to overview with an opened account
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('body')).toContainText(/0001-/);
  });
});
