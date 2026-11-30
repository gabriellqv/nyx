import { test, expect } from '@playwright/test';
import { DEMO_USER, loginAs } from './helpers';

test.describe('Cards and Pix Operations', () => {
  test('should display debit cards and daily limits', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    await page.goto('/cards');
    await page.waitForLoadState('networkidle');

    // Heading
    await expect(page.getByRole('heading', { name: /(?:Cards|Cartões)/i }).first()).toBeVisible({
      timeout: 10000,
    });

    // Verify card display
    await expect(page.locator('body')).toContainText(/MARINA/i);
    await expect(page.locator('body')).toContainText(/(?:Daily limit|Limite diário)/i);
  });

  test('should view and manage Pix keys', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    await page.goto('/pix');
    await page.waitForLoadState('networkidle');

    // Pix heading
    await expect(page.getByRole('heading', { name: /Pix/i }).first()).toBeVisible({
      timeout: 10000,
    });

    // Switch to Pix keys tab
    const keysTab = page.locator('button', { hasText: /(?:My Keys|Minhas Chaves|Chaves)/i });
    await expect(keysTab).toBeVisible();
    await keysTab.click();

    // Verify key management panel is visible
    await expect(
      page.locator('button', { hasText: /(?:Register Key|Cadastrar Chave|Nova Chave)/i }),
    ).toBeVisible({ timeout: 10000 });
  });
});
