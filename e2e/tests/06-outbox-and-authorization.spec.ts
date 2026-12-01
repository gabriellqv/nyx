import { test, expect } from '@playwright/test';
import { ADMIN_USER, DEMO_USER, loginAs } from './helpers';

test.describe('Admin Outbox and Authorization Boundaries', () => {
  test('should reject non-admin access to admin routes', async ({ page }) => {
    await loginAs(page, DEMO_USER.email, DEMO_USER.password);

    // Try accessing /admin/outbox
    await page.goto('/admin/outbox');
    await expect(page.locator('#not-authorized-title')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('#not-authorized-title')).toContainText(
      /(?:Administrators only|Not authorized|Acesso restrito)/i,
    );

    // Try accessing /admin/reconciliation
    await page.goto('/admin/reconciliation');
    await expect(page.locator('#not-authorized-title')).toBeVisible({ timeout: 10000 });
  });

  test('should allow admin to view outbox and trigger event dispatch', async ({ page }) => {
    await loginAs(page, ADMIN_USER.email, ADMIN_USER.password);

    // Access /admin/outbox as admin
    await page.goto('/admin/outbox');
    await page.waitForLoadState('networkidle');

    // Title should be visible
    await expect(
      page
        .getByRole('heading', { name: /(?:Webhook Endpoints|Deliveries|Fila de Webhooks)/i })
        .first(),
    ).toBeVisible({ timeout: 10000 });

    // Dispatch button
    const dispatchBtn = page.getByRole('button', {
      name: /(?:Dispatch pending now|Dispatch now|Despachar)/i,
    });
    await expect(dispatchBtn).toBeVisible();

    // Trigger dispatch
    await dispatchBtn.click();

    // Verify summary or success state
    const statusBox = page.locator('div[role="status"]').first();
    await expect(statusBox).toBeVisible({ timeout: 10000 });
    await expect(statusBox).toContainText(/(?:Processed|Processad)/i);
  });
});
