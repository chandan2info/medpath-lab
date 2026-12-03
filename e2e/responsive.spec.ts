import { expect, test } from '@playwright/test';

async function signIn(page: import('@playwright/test').Page) {
  const setupResponse = await page.request.get('http://127.0.0.1:8081/api/v1/auth/setup-status');
  expect(setupResponse.ok()).toBeTruthy();
  const setup = await setupResponse.json() as { setupRequired?: boolean };
  if (setup.setupRequired) {
    const created = await page.request.post('http://127.0.0.1:8081/api/v1/auth/setup', {
      data: { username: 'e2e.operator', displayName: 'E2E Operator', password: 'E2E-Local-Only-2026!' },
    });
    expect([201, 409]).toContain(created.status());
  }
  const loginProbe = await page.request.post('http://127.0.0.1:8081/api/v1/auth/login', {
    data: { username: 'e2e.operator', password: 'E2E-Local-Only-2026!' },
  });
  const loginProbeBody = await loginProbe.text();
  expect(loginProbe.status(), 'Backend login probe response: ' + loginProbeBody).toBe(200);
  await page.goto('/#/lis-home');
  await page.locator('#lp-user').fill('e2e.operator');
  await page.locator('#lp-pass').fill('E2E-Local-Only-2026!');
  await page.getByRole('button', { name: /Sign in to dashboard/ }).click();
  await expect(page).toHaveURL(/dashboard\/home/, { timeout: 15000 }).catch(async () => {
    const message = await page.getByRole('alert').first().textContent().catch(() => 'No login error message was rendered.');
    throw new Error('UI sign-in did not complete: ' + message);
  });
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

test('report PDF preview and actions stay inside phone, tablet, and desktop viewports', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/dashboard/reports');
  if (await page.locator('.report-row').count() === 0) {
    await expect(page.getByText('No reports found.')).toBeVisible();
    test.skip(true, 'Clean-install data directory has no report until the clinical lifecycle E2E creates one.');
  }
  await page.locator('.report-row').first().click();
  await page.getByRole('button', { name: 'Save as PDF' }).click();

  for (const viewport of [
    { width: 320, height: 740, label: 'small mobile' },
    { width: 390, height: 844, label: 'mobile' },
    { width: 768, height: 1024, label: 'tablet' },
    { width: 1024, height: 768, label: 'tablet landscape' },
    { width: 1440, height: 900, label: 'desktop' },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const dialog = page.locator('.pdf-preview-dialog');
    const saveButton = dialog.locator('.pdf-preview-actions .lis-btn--primary');
    const bounds = await dialog.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
        viewportWidth: document.documentElement.clientWidth, viewportHeight: document.documentElement.clientHeight };
    });
    expect(bounds.left, `preview should fit horizontally at ${viewport.label}`).toBeGreaterThanOrEqual(0);
    expect(bounds.right, `preview should fit horizontally at ${viewport.label}`).toBeLessThanOrEqual(bounds.viewportWidth + 1);
    expect(bounds.top, `preview should fit vertically at ${viewport.label}`).toBeGreaterThanOrEqual(0);
    expect(bounds.bottom, `preview should fit vertically at ${viewport.label}`).toBeLessThanOrEqual(bounds.viewportHeight + 1);
    await expect(saveButton, `Save as PDF should remain visible at ${viewport.label}`).toBeInViewport();
  }
});

test('PDF preview keeps standard defaults unless custom settings are enabled from Settings', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/dashboard/reports');
  if (await page.locator('.report-row').count() === 0) {
    await expect(page.getByText('No reports found.')).toBeVisible();
    test.skip(true, 'Clean-install data directory has no report until the clinical lifecycle E2E creates one.');
  }
  await page.locator('.report-row').first().click();
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  await expect(page.locator('.pdf-page-count')).toContainText('A4 · Portrait');
  await expect(page.locator('#pdf-paper-size')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Open Settings' })).toBeVisible();

  await page.goto('/#/dashboard/settings');
  const customSettingsSwitch = page.getByRole('switch', { name: 'Enable custom PDF settings' });
  await expect(customSettingsSwitch).toHaveAttribute('aria-checked', 'false');
  await customSettingsSwitch.click();
  await expect(customSettingsSwitch).toHaveAttribute('aria-checked', 'true');

  await page.goto('/#/dashboard/reports');
  await page.getByRole('button', { name: 'Save as PDF' }).click();
  await expect(page.locator('#pdf-paper-size')).toBeEnabled();
  await page.locator('#pdf-orientation').selectOption('landscape');
  await expect(page.locator('.pdf-page-count')).toContainText('Landscape preview');
});
