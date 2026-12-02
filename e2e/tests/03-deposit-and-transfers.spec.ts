import { test, expect } from '@playwright/test';
import { ADMIN_USER, DEMO_USER, loginAs } from './helpers';

test.describe('Deposits and Account Transfers', () => {
  test('should allow admin to deposit funds into a customer account', async ({ page }) => {
    await loginAs(page, ADMIN_USER.email, ADMIN_USER.password);

    // Deposit form is displayed for admin
    const depositInput = page.locator('input#deposit-amount');
    await expect(depositInput).toBeVisible({ timeout: 10000 });

    await depositInput.fill('100.00');
    const depositBtn = page.getByRole('button', { name: /(?:Deposit|Depositar)/i });
    await depositBtn.click();

    // Verify success notice
    await expect(page.locator('body')).toContainText(/(?:credited|creditado|Deposit of)/i, {
      timeout: 15000,
    });
  });

  test('should allow customer to transfer funds between accounts', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    // Navigate to transfers screen
    await page.goto('/transfers');
    await page.waitForLoadState('networkidle');

    const form = page.locator('form');
    await expect(form).toBeVisible();

    // Select different destination account if options available
    const selects = form.locator('select');
    if ((await selects.count()) >= 2) {
      await selects.nth(1).selectOption({ index: 1 });
    }

    // Select preset amount 10.00
    const presetBtn = form.getByRole('button', { name: /^(?:R\$\s*)?10[.,]00$/ });
    if (await presetBtn.isVisible()) {
      await presetBtn.click();
    } else {
      await form.locator('input[type="number"]').fill('10.00');
    }

    // Submit transfer
    const submitBtn = form.locator('button[type="submit"]');
    await expect(submitBtn).toBeEnabled({ timeout: 5000 });
    await submitBtn.click();

    // Verify confirmation notice
    await expect(page.locator('body')).toContainText(
      /(?:Transfer of|sent successfully|transferência enviada|sucesso)/i,
    );
  });
});
