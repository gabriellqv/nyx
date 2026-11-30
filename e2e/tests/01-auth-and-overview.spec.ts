import { test, expect } from '@playwright/test';
import { DEMO_USER, loginAs } from './helpers';

test.describe('Authentication and Overview Dashboard', () => {
  test('should display login screen when unauthenticated', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('input#auth-email')).toBeVisible();
    await expect(page.locator('input#auth-password')).toBeVisible();
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test('should sign in successfully and view accounts and balances', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    // Verify main navigation
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav).toBeVisible();

    // Verify account cards rendered
    const accountCards = page.locator('article, [data-testid="account-card"], .grid > div');
    await expect(accountCards.first()).toBeVisible({ timeout: 10000 });

    // Verify presence of BRL currency symbol or balance
    await expect(page.locator('body')).toContainText(/R\$|BRL/);

    // Verify footer API docs link
    const docsLink = page.getByRole('link', { name: /(?:API Documentation|Documentação da API)/i });
    await expect(docsLink).toBeVisible();
    await expect(docsLink).toHaveAttribute('href', /.*\/docs$/);
  });
});
