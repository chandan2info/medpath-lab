import { expect, test } from '@playwright/test';

async function signIn(page: import('@playwright/test').Page) {
  await page.goto('/#/lis-home');
  await page.locator('#lp-user').fill('ravi.anand');
  await page.locator('#lp-pass').fill('MedPath@2024');
  await page.getByRole('button', { name: /Sign in to dashboard/ }).click();
  await expect(page).toHaveURL(/dashboard\/home/);
}

test('dashboard routes fit and survive reload across mobile, tablet, and desktop viewports', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);

  const viewports = [
    { width: 320, height: 740, label: 'small mobile' },
    { width: 390, height: 844, label: 'mobile' },
    { width: 430, height: 932, label: 'large mobile' },
    { width: 768, height: 1024, label: 'tablet portrait' },
    { width: 820, height: 1180, label: 'large tablet portrait' },
    { width: 1024, height: 768, label: 'tablet landscape' },
    { width: 1280, height: 800, label: 'desktop' },
    { width: 1440, height: 900, label: 'large desktop' },
  ];
  const routes = [
    '/dashboard/home',
    '/dashboard/registration',
    '/dashboard/test-order',
    '/dashboard/review-order',
    '/dashboard/billing/new',
    '/dashboard/billing',
    '/dashboard/collection',
    '/dashboard/tracking',
    '/dashboard/results',
    '/dashboard/validation',
    '/dashboard/reports',
    '/dashboard/report-preview',
    '/dashboard/history',
    '/dashboard/analytics',
    '/dashboard/settings',
  ];
  const patientScopedRoutes = new Set([
    '/dashboard/test-order',
    '/dashboard/review-order',
    '/dashboard/billing/new',
    '/dashboard/collection',
  ]);

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of routes) {
      await page.goto(`/#${route}`);
      const expectedPath = patientScopedRoutes.has(route) ? '/dashboard/registration' : route;
      await expect.poll(() => new URL(page.url()).hash.slice(1)).toBe(expectedPath);
      await expect(page.locator('main').first(), `${route} should render at ${viewport.label}`).toBeVisible();
      const resolvedUrl = page.url();
      await page.reload();
      await expect(page.locator('main').first(), `${route} should remain rendered after reload at ${viewport.label}`).toBeVisible();
      expect(page.url(), `${route} should keep its resolved route after reload at ${viewport.label}`).toBe(resolvedUrl);
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }));
      expect(
        dimensions.document,
        `${route} has horizontal page overflow at ${viewport.label} (${dimensions.document}px > ${dimensions.viewport}px)`,
      ).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  }

  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
  for (const viewport of [
    { width: 390, height: 844, label: 'mobile' },
    { width: 820, height: 1180, label: 'tablet' },
    { width: 1280, height: 800, label: 'desktop' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    for (const route of routes) {
      await page.goto(`/#${route}`);
      const expectedPath = patientScopedRoutes.has(route) ? '/dashboard/registration' : route;
      await expect.poll(() => new URL(page.url()).hash.slice(1)).toBe(expectedPath);
      await page.reload();
      await expect(page.getByRole('button', { name: 'Switch to light mode' }), `${viewport.label} theme should persist after reload`).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }));
      expect(
        dimensions.document,
        `${route} has horizontal page overflow in dark mode at ${viewport.label} (${dimensions.document}px > ${dimensions.viewport}px)`,
      ).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  }
});
