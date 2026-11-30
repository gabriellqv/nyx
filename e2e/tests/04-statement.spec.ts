import { test, expect } from '@playwright/test';
import { DEMO_USER, loginAs } from './helpers';

test.describe('Account Statement', () => {
  test('should display statement entries with running balance and filters', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    await page.goto('/statement');
    await page.waitForLoadState('networkidle');

    // Statement title visible
    await expect(page.getByRole('heading', { name: /(?:Statement|Extrato)/i }).first()).toBeVisible(
      {
        timeout: 10000,
      },
    );

    // Entries list has list items
    const statementItems = page.getByRole('listitem');
    await expect(statementItems.first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('body')).toContainText(/Balance after|Saldo após/i);

    // Verify filter buttons
    await expect(page.getByRole('button', { name: /(?:Money in|Entradas)/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /(?:Money out|Saídas)/i })).toBeVisible();

    // Click receipt button on the first entry
    const receiptBtn = page.getByRole('button', { name: /(?:Receipt|Comprovante)/i }).first();
    await receiptBtn.click();
    await expect(page.locator('body')).toContainText(
      /(?:Transaction Details|Receipt|Comprovante)/i,
    );
  });
});
