import { expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

async function signIn(page: import('@playwright/test').Page) {
  const setupResponse = await page.request.get('http://127.0.0.1:8081/api/v1/auth/setup-status');
  expect(setupResponse.ok()).toBeTruthy();
  const setup = await setupResponse.json() as { setupRequired?: boolean };
  if (setup.setupRequired) {
    const created = await page.request.post('http://127.0.0.1:8081/api/v1/auth/setup', {
      data: { username: 'e2e.operator', displayName: 'E2E Operator', password: 'E2E-Local-Only-2026!' },
    });
    expect(created.status()).toBe(201);
  }
  await page.goto('/#/dashboard/registration');
  await expect(page).toHaveURL(/lis-home/);
  await page.locator('#lp-user').fill('e2e.operator');
  await page.locator('#lp-pass').fill('E2E-Local-Only-2026!');
  await page.getByLabel('Remember me').check();
  await page.getByRole('button', { name: /Sign in to dashboard/ }).click();
  await expect(page).toHaveURL(/dashboard\/home/, { timeout: 15000 }).catch(async () => {
    const message = await page.getByRole('alert').first().textContent().catch(() => 'No login error message was rendered.');
    throw new Error('UI sign-in did not complete: ' + message);
  });
}



test('home patient search uses one padded input and a single red clear control', async ({ page }) => {
  await signIn(page);
  const input = page.getByRole('textbox', { name: 'Search by patient ID, mobile number or patient name' });
  await expect(input).toHaveAttribute('type', 'text');
  const styles = await input.evaluate(element => {
    const computed = getComputedStyle(element);
    return { fontSize: computed.fontSize, paddingLeft: computed.paddingLeft };
  });
  expect(Number.parseFloat(styles.fontSize)).toBeGreaterThanOrEqual(14);
  expect(Number.parseFloat(styles.paddingLeft)).toBeGreaterThanOrEqual(8);

  await input.fill('chandan');
  const clear = page.getByRole('button', { name: 'Clear patient search' });
  await expect(clear).toBeVisible();
  const clearColor = await clear.evaluate(element => getComputedStyle(element).color);
  expect(clearColor).toBe('rgb(239, 68, 68)');
  await clear.click();
  await expect(input).toHaveValue('');
  await expect(clear).toHaveCount(0);
});

test('Phase 1 keeps multi-staff controls disabled in Settings', async ({ page }) => {
  await signIn(page);
  await page.reload();
  await page.goto('/#/dashboard/settings');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.locator('.operating-mode-card')).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Enable Multi-Staff Mode' })).toHaveCount(0);
});

test('patient-scoped pages do not restore stale patient details after sign-in', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('medpath.active-patient-flow.v1', JSON.stringify({
      patient: {
        id: 'PAT-STALE-001', firstName: 'Stale', lastName: 'Patient', dob: '1980-01-01',
        ageYears: '46 Years', gender: 'Male', bloodGroup: '', mobile: '9000000000', email: '',
        address: '', refDoctor: 'Demo Doctor', visitType: 'walk-in', fasting: 'unknown',
        collection: 'Lab collection', clinicalNotes: '', medications: '',
      },
      visitId: 'VIS-STALE-001', orderId: 'ORD-STALE-001', testIds: ['CBC'], priority: 'routine',
    }));
  });
  await signIn(page);
  await page.reload();
  await expect(page).toHaveURL(/dashboard\/home/);

  for (const path of ['/dashboard/test-order', '/dashboard/review-order', '/dashboard/billing/new']) {
    await page.goto(`/#${path}`);
    await expect(page).toHaveURL(/dashboard\/registration/);
    await expect(page.locator('.patient-card')).toHaveCount(0);
    await expect(page.getByText('PAT-STALE-001')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('medpath.active-patient-flow.v1'))).toBeNull();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('medpath.patient-directory.v1'))).toBeNull();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem('medpath.active-patient-flow.v2'))).toBeNull();
  }
});

test('synthetic patient lifecycle flows from registration through history and reports', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  // PatientFlowFacade is provided in the root injector and loads the catalogue
  // on first construction, which can happen during sign-in/bootstrap. Observe
  // from the start of the test so the assertion cannot miss that request.
  const catalogueResponsePromise = page.waitForResponse(response => {
    const pathname = new URL(response.url()).pathname.replace(/\/+$/, '');
    return pathname === '/api/v1/test-catalog' && response.request().method() === 'GET';
  }).then(async response => ({
    url: response.url(),
    status: response.status(),
    headers: await response.allHeaders(),
    body: await response.text(),
  }));
  await signIn(page);
  await page.reload();
  await expect(page).toHaveURL(/dashboard\/home/);
  await page.goto('/#/dashboard/registration');

  const marker = `E2E${Date.now()}`;
  const firstName = 'Synthetic';
  const lastName = marker;
  await page.getByRole('switch', { name: 'Find existing patient' }).check();
  await page.locator('#patientSearch').fill(marker);
  await page.getByRole('button', { name: 'Register New Patient' }).click();
  await page.locator('#firstName').fill(firstName);
  await page.locator('#lastName').fill(lastName);
  await page.locator('#dob').click();
  await page.getByRole('button', { name: /\b20\d{2}\b/ }).click();
  await page.getByRole('button', { name: 'Previous decade' }).click();
  await page.getByRole('button', { name: 'Previous decade' }).click();
  await page.getByRole('button', { name: '1999', exact: true }).click();
  await page.getByRole('gridcell', { name: '15', exact: true }).click();
  await page.getByRole('button', { name: 'Male', exact: true }).click();
  await page.locator('#mobile').fill(String(6000000000 + (Date.now() % 999999999)).slice(0, 10));
  await page.getByRole('button', { name: /Continue to Clinical Details/ }).click();
  await expect(page.getByRole('heading', { name: 'Complete Patient Registration' })).toBeVisible();
  await expect(page.getByText('New Patient', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Clinical Information' })).toBeVisible();
  // A new patient must complete clinical/visit details before the patient and visit are created.
  await page.getByRole('button', { name: /Register Patient & Create Visit/ }).click();
  await expect(page.getByRole('heading', { name: 'Visit Registered Successfully' })).toBeVisible();
  await expect(page).toHaveURL(/dashboard\/test-order/, { timeout: 10000 });
  const catalogueResponse = await catalogueResponsePromise;
  let cataloguePayload: {
    data?: { items?: Array<{ id?: string; name?: string; active?: boolean }> };
    message?: string;
  } | null = null;
  try {
    cataloguePayload = JSON.parse(catalogueResponse.body);
  } catch {
    // Preserve the raw response below so a non-JSON/empty HTTP 200 is diagnosable.
  }
  const responseDetails = JSON.stringify({
    url: catalogueResponse.url,
    status: catalogueResponse.status,
    contentType: catalogueResponse.headers['content-type'] ?? null,
    body: catalogueResponse.body.slice(0, 2000),
  });
  expect(catalogueResponse.status, 'Backend test-catalog response should be successful; '
    + responseDetails).toBe(200);
  expect(cataloguePayload?.data?.items?.some(test => test.id === 'CBC' && test.active),
    'E2E Test Master workbook should return an active CBC record; response: '
    + responseDetails).toBe(true);

  // Searching/selecting the patient from Home is read-only and opens Patient Overview.
  await page.goto('/#/dashboard/home');
  await page.locator('#homePatientSearch').fill(marker);
  await expect(page.locator('.home-patient-row')).toHaveCount(1);
  await page.locator('.home-patient-row').getByRole('button', { name: /Select/ }).click();
  await expect(page).toHaveURL(/dashboard\/patients\//);
  await expect(page.locator('.overview-visits')).toContainText('Visits (1)');

  // New Visit uses a dedicated route and opens the clinical visit form directly.
  await page.getByRole('button', { name: 'New Visit' }).first().click();
  await expect(page).toHaveURL(/dashboard\/patients\/[^/]+\/visits\/new/);
  await expect(page.getByRole('heading', { name: 'Start New Visit' })).toBeVisible();
  await expect(page.getByText('Existing Patient', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Visit Details' })).toBeVisible();
  await page.getByRole('button', { name: /Create Visit & Continue/ }).click();
  await expect(page).toHaveURL(/dashboard\/test-order/, { timeout: 10000 });

  await expect(page.getByRole('heading', { name: 'Test Order' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Complete blood count CBC/ })).toBeVisible();
  await expect(page.locator('.patient-card')).toContainText(`${firstName} ${lastName}`);
  await page.getByRole('button', { name: /Complete blood count CBC/ }).click();
  await expect(page.getByText('1 tests selected')).toBeVisible();
  await expect(page.getByText('Subtotal · ₹200')).toBeVisible();
  await page.getByRole('button', { name: /Review Order/ }).click();
  await expect(page.getByRole('heading', { name: 'Review Order' })).toBeVisible();
  await expect(page.locator('.patient-card')).toContainText(`${firstName} ${lastName}`);
  const selectedTests = page.getByRole('list', { name: 'Selected tests' });
  await expect(selectedTests).toContainText('Complete blood count');
  await expect(selectedTests).toContainText('CBC');
  await expect(page.locator('.grand-total')).toContainText('₹200');
  await page.getByRole('button', { name: /Save Order & Continue to Billing/ }).click();
  await expect(page).toHaveURL(/dashboard\/billing\/new/);
  await expect(page.getByRole('heading', { name: 'Billing', exact: true })).toBeVisible();
  await expect(page.locator('.patient-card')).toContainText(`${firstName} ${lastName}`);
  await expect(page.locator('.invoice-panel')).toContainText('₹200');
  await page.getByRole('button', { name: /Confirm & Print Receipt/ }).click();
  await expect(page.getByRole('heading', { name: /Payment Recorded|Invoice Created/ })).toBeVisible();
  await page.evaluate(() => {
    const capture = window as Window & { __receiptHtml?: string; __printRequested?: boolean };
    capture.__receiptHtml = '';
    capture.__printRequested = false;
    capture.open = (() => ({
      document: {
        open: () => undefined,
        write: (html: string) => { capture.__receiptHtml = html; },
        close: () => undefined,
      },
      addEventListener: () => undefined,
      focus: () => undefined,
      print: () => { capture.__printRequested = true; },
    }) as unknown as Window) as typeof window.open;
  });
  await page.getByRole('button', { name: 'Print receipt', exact: true }).click();
  const printOutput = await page.evaluate(() => ({
    html: (window as Window & { __receiptHtml?: string }).__receiptHtml ?? '',
    printed: (window as Window & { __printRequested?: boolean }).__printRequested ?? false,
  }));
  expect(printOutput.printed, 'Print receipt should invoke the browser print action').toBe(true);
  expect(printOutput.html).toContain('MedPath Diagnostics');
  const printPreview = await page.context().newPage();
  await printPreview.setContent(printOutput.html);
  await expect(printPreview.locator('.lab-identity h1')).toHaveText('MedPath Diagnostics');
  await expect(printPreview.locator('.document-kind strong')).toHaveText('INVOICE');
  await expect(printPreview.locator('.patient-grid')).toContainText(`${firstName} ${lastName}`);
  const receiptRows = printPreview.locator('table tbody tr');
  await expect(receiptRows).toHaveCount(1);
  await expect(receiptRows.first()).toContainText('CBC');
  await expect(receiptRows.first()).toContainText('Complete blood count');
  await expect(printPreview.locator('.payment-box')).toContainText('Unpaid');
  const receiptPdf = await printPreview.pdf({ format: 'A4', printBackground: true });
  const pdfPageCount = (receiptPdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
  expect(pdfPageCount, 'receipt should print as one page for a single-test order').toBe(1);
  await writeFile(testInfo.outputPath('invoice-receipt.pdf'), receiptPdf);
  await printPreview.close();

  // Collection starts after the invoice reaches the visit's minimum payment.
  await page.goto('/#/dashboard/billing');
  await page.getByRole('searchbox', { name: 'Search billing records' }).fill(marker);
  const invoiceRow = page.getByRole('row').filter({ hasText: marker });
  await invoiceRow.getByRole('button', { name: /Collect payment for invoice/ }).click();
  await page.getByRole('button', { name: 'Confirm payment' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Payment recorded successfully' })).toBeVisible();

  await page.goto('/#/dashboard/collection');
  await expect(page).toHaveURL(/dashboard\/collection/);
  await expect(page.getByRole('heading', { name: 'Sample Collection' })).toBeVisible();
  const collectionRow = page.getByRole('row').filter({ hasText: marker });
  await expect(collectionRow).toContainText(`${firstName} ${lastName}`);
  await collectionRow.getByRole('button', { name: 'Collect' }).click();
  await expect(page).toHaveURL(/dashboard\/collection\//);
  await expect(page.locator('.patient-card')).toContainText(`${firstName} ${lastName}`);

  for (const item of await page.locator('.checklist-item').all()) await item.click();
  await page.getByRole('button', { name: /Mark as Collected/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sample Collected' })).toBeVisible();

  await page.goto('/#/dashboard/tracking');
  await page.getByRole('searchbox', { name: 'Search samples' }).fill(marker);
  await page.getByRole('row').filter({ hasText: marker }).click();
  await page.getByRole('searchbox', { name: 'Search samples' }).fill('No matching synthetic patient');
  await expect(page.getByRole('row').filter({ hasText: 'No samples match' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Receive sample' })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search samples' }).fill(marker);
  await expect(page.locator('.det-name')).toContainText(`${firstName} ${lastName}`);
  await page.getByRole('button', { name: 'Receive sample' }).click();
  await page.getByRole('button', { name: 'Start processing' }).click();
  await page.getByRole('button', { name: 'Mark ready for result entry' }).click();
  await page.setViewportSize({ width: 975, height: 819 });
  await page.getByRole('link', { name: 'Enter results' }).click();
  await expect(page.getByRole('heading', { name: 'Result Entry' })).toBeVisible();
  await expect(page.locator('.ordered-panel')).toBeVisible();
  await expect(page.locator('.parameter-table')).toBeVisible();
  await expect(page.locator('.parameter-table tbody tr')).toHaveCount(22);
  for (const input of await page.locator('.result-input:not([readonly])').all()) await input.fill('70');
  await page.getByRole('button', { name: 'Submit for Validation' }).click();
  const submissionDialog = page.getByRole('dialog', { name: 'Results sent for validation' });
  await expect(submissionDialog).toBeVisible();
  await expect(submissionDialog).toContainText(`${firstName} ${lastName}`);
  await expect(submissionDialog).toContainText(/Awaiting validation/);
  await submissionDialog.getByRole('button', { name: 'Go to Validation Queue' }).click();
  await expect(page).toHaveURL(/dashboard\/validation/);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('searchbox', { name: 'Search validation queue' }).fill(marker);
  await page.getByRole('row').filter({ hasText: marker }).getByRole('button', { name: /Review/ }).click();
  const returnDialog = page.getByRole('dialog', { name: 'Review submitted results' });
  const dialogBounds = await returnDialog.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return { top: bounds.top, bottom: bounds.bottom, viewportHeight: window.innerHeight };
  });
  expect(dialogBounds.top).toBeGreaterThanOrEqual(0);
  expect(dialogBounds.bottom).toBeLessThanOrEqual(dialogBounds.viewportHeight);
  await returnDialog.getByRole('button', { name: 'Return for correction' }).click();
  await expect(returnDialog.getByRole('alert')).toContainText('Add a correction note');
  await page.locator('#return-note').fill('Please verify the entered glucose value.');
  await page.getByRole('button', { name: 'Return for correction' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Results returned to Result Entry' })).toBeVisible();

  await page.goto('/#/dashboard/tracking');
  await page.getByRole('searchbox', { name: 'Search samples' }).fill(marker);
  await expect(page.getByRole('row').filter({ hasText: marker })).toContainText('Correction required');
  await expect(page.getByRole('link', { name: 'Enter results' })).toBeVisible();

  await page.setViewportSize({ width: 975, height: 819 });
  await page.goto('/#/dashboard/results');
  await page.getByRole('button', { name: /Returned for correction/ }).click();
  const returnedRow = page.getByRole('row').filter({ hasText: marker });
  await expect(returnedRow).toContainText('Returned for correction');
  await returnedRow.getByRole('button', { name: 'Correct results' }).click();
  await expect(page.locator('.result-input').first()).toBeVisible();
  await expect(page.locator('.result-input').first()).toHaveValue('70');
  await expect(page.getByLabel('Reviewer correction note')).toContainText('Please verify the entered glucose value.');
  await page.getByRole('button', { name: 'Submit for Validation' }).click();
  const resubmissionDialog = page.getByRole('dialog', { name: 'Results sent for validation' });
  await expect(resubmissionDialog).toBeVisible();
  await resubmissionDialog.getByRole('button', { name: 'Go to Validation Queue' }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('searchbox', { name: 'Search validation queue' }).fill(marker);
  await page.getByRole('row').filter({ hasText: marker }).getByRole('button', { name: /Review/ }).click();
  await page.getByRole('button', { name: 'Approve results' }).click();
  // Approval and report generation are separate backend operations. Do not
  // navigate to tracking until the report-generation operation has succeeded;
  // the generic validation notice also matches the partial-failure message.
  await expect(page.getByRole('status').filter({ hasText: /report .* generated successfully/i })).toBeVisible({ timeout: 15000 });
  await page.goto('/#/dashboard/tracking');
  await page.getByRole('searchbox', { name: 'Search samples' }).fill(marker);
  const validatedSampleRow = page.getByRole('row').filter({ hasText: marker });
  await expect(validatedSampleRow).toContainText('Report ready');

  await page.goto('/#/dashboard/results');
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('searchbox', { name: /Search result entry queue/ }).fill(marker);
  const validatedResultRow = page.getByRole('row').filter({ hasText: marker });
  await expect(validatedResultRow).toContainText('Report ready');
  await expect(validatedResultRow.getByRole('button', { name: 'Report ready' })).toBeDisabled();

  await page.goto('/#/dashboard/validation');
  await page.getByRole('tab', { name: /Validated/ }).click();
  await page.getByRole('searchbox', { name: 'Search validation queue' }).fill(marker);
  await expect(page.getByText('Report created')).toBeVisible();
  await page.goto('/#/dashboard/tracking');
  await page.getByRole('searchbox', { name: 'Search samples' }).fill(marker);
  await expect(page.getByRole('row').filter({ hasText: marker })).toContainText('Report ready');
  await page.goto('/#/dashboard/results');
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('searchbox', { name: /Search result entry queue/ }).fill(marker);
  await expect(page.getByRole('row').filter({ hasText: marker })).toContainText('Report ready');

  await page.goto('/#/dashboard/history');
  await page.locator('input[placeholder^="Search patient, mobile"]').fill(marker);
  await expect(page.getByText(new RegExp(marker)).first()).toBeVisible();

  await page.goto('/#/dashboard/reports');
  const reportSearch = page.getByRole('searchbox', { name: 'Search reports' });
  await expect(page.locator('.report-row')).toHaveCount(0);
  await reportSearch.fill(marker);
  const reportRow = page.getByRole('button').filter({ hasText: marker });
  await expect(reportRow).toBeVisible();
  await expect(reportRow.getByText('Generated')).toBeVisible();
  await reportRow.click();
  const reportIdentity = await reportRow.locator('.rr-identifiers').textContent();
  const reportId = reportIdentity?.match(/RPT-[\w-]+/)?.[0];
  expect(reportId).toBeTruthy();
  const resultRow = page.locator('.rpt-tbl tbody tr').first();
  await expect(resultRow.locator('td').nth(0)).toContainText('Haemoglobin');
  await expect(resultRow.locator('td').nth(1)).toContainText('70');
  await expect(resultRow.locator('td').nth(2)).toHaveText('g/dL');
  await expect(resultRow.locator('td').nth(3)).toHaveText('13.0 – 17.0');
  await expect(resultRow.locator('td').nth(4)).toHaveText('High');

  await page.getByRole('button', { name: 'Save as PDF' }).click();
  const pdfPreview = page.getByRole('dialog', { name: 'Save as PDF' });
  await expect(pdfPreview).toBeVisible();
  await expect(pdfPreview.locator('.pdf-preview-paper .report-sheet')).toBeVisible();
  await pdfPreview.getByRole('button', { name: 'Cancel' }).click();

  await page.evaluate(() => {
    window.print = () => { document.body.dataset.medpathPrintInvoked = 'true'; };
  });
  await page.getByRole('button', { name: 'Print', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-medpath-print-invoked', 'true');

  await page.getByRole('button', { name: 'Mark dispatched' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as dispatched' }).click();
  await expect(reportRow.getByText('Dispatched')).toBeVisible();

  await page.reload();
  await reportSearch.fill(marker);
  await expect(page.locator('.report-row')).toHaveCount(1);
  await expect(page.locator('.rr-identifiers')).toContainText(reportId!);
  await expect(page.locator('.report-row').getByText('Dispatched')).toBeVisible();

  await page.goto('/#/dashboard/history');
  await page.locator('input[placeholder^="Search patient, mobile"]').fill(marker);
  const patientRow = page.getByRole('row').filter({ hasText: marker });
  await patientRow.getByRole('button', { name: 'View patient' }).click();
  const patientDialog = page.getByRole('dialog', { name: 'Patient details' });
  await expect(patientDialog).toBeVisible();
  const modalBounds = await patientDialog.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
      width: window.innerWidth, height: window.innerHeight };
  });
  expect(modalBounds.left).toBeGreaterThanOrEqual(0);
  expect(modalBounds.right).toBeLessThanOrEqual(modalBounds.width + 1);
  expect(modalBounds.top).toBeGreaterThanOrEqual(0);
  expect(modalBounds.bottom).toBeLessThanOrEqual(modalBounds.height + 1);
  await page.getByRole('tab', { name: 'Reports' }).click();
  await expect(page.getByText(`Report ID: ${reportId}`)).toBeVisible();
  await expect(page.getByText('Dispatched', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: /Preview/ }).click();
  await expect(page).toHaveURL(/dashboard\/reports/);
  await expect(page.getByLabel('Report version history')).toBeVisible();
  await expect(page.locator('#report-version-select')).toHaveValue('1');
  await page.getByRole('button', { name: 'Create corrected version' }).click();
  const correctionDialog = page.getByRole('dialog', { name: 'Create corrected report' });
  await expect(correctionDialog).toBeVisible();
  await correctionDialog.locator('#report-correction-reason').fill('Corrected after a documented laboratory review.');
  await correctionDialog.getByRole('button', { name: 'Create revision' }).click();
  await expect(page.locator('#report-version-select')).toHaveValue('2');
  await expect(page.locator('#report-version-select option')).toHaveCount(2);
  await page.locator('#report-version-select').selectOption('1');
  await expect(page.getByText('Historical version · Read only')).toBeVisible();
  await expect(page.locator('.rpt-tbl tbody tr').first().locator('td').nth(1)).toContainText('70');
  await page.locator('#report-version-select').selectOption('2');
  await expect(page.locator('#report-version-select')).toHaveValue('2');
  await page.reload();
  await page.goto('/#/dashboard/reports');
  await page.getByRole('searchbox', { name: 'Search reports' }).fill(marker);
  await expect(page.locator('#report-version-select')).toHaveValue('2');
});

test('first login succeeds when browser contains an expired token', async ({ page }) => {
  const setupResponse = await page.request.get('http://127.0.0.1:8081/api/v1/auth/setup-status');
  const setup = await setupResponse.json() as { setupRequired?: boolean };
  if (setup.setupRequired) {
    const created = await page.request.post('http://127.0.0.1:8081/api/v1/auth/setup', {
      data: { username: 'e2e.operator', displayName: 'E2E Operator', password: 'E2E-Local-Only-2026!' },
    });
    expect(created.status()).toBe(201);
  }

  await page.goto('/#/lis-home');
  await page.evaluate(() => localStorage.setItem('medpath.auth.accessToken', 'expired-token-from-previous-session'));
  await page.locator('#lp-user').fill('e2e.operator');
  await page.locator('#lp-pass').fill('E2E-Local-Only-2026!');
  await page.getByRole('button', { name: /Sign in to dashboard/ }).click();
  await expect(page).toHaveURL(/dashboard\/home/, { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => localStorage.getItem('medpath.auth.accessToken')))
    .not.toBe('expired-token-from-previous-session');
});

test('Review Order redirects when no active patient visit exists', async ({ page }) => {
  await signIn(page);
  await page.goto('/#/dashboard/review-order');
  await expect(page).toHaveURL(/dashboard\/registration/);
  await expect(page.getByRole('heading', { name: /patient registration/i })).toBeVisible();
});

test('protected workflow redirects unauthenticated users to sign in', async ({ page }) => {
  await page.goto('/#/dashboard/results');
  await expect(page).toHaveURL(/lis-home/);
  await expect(page.getByRole('region', { name: 'Operator login' })).toBeVisible();
});


test('Sample Collection navigation opens the collection work queue, not the dashboard', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Sample Collection' }).click();
  await expect(page).toHaveURL(/dashboard\/collection(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'Sample Collection', exact: true })).toBeVisible();
  await expect(page.getByText('Patients ready for sample collection')).toBeVisible();
  await expect(page.getByRole('table', { name: /collection/i })).toBeVisible().catch(async () => {
    await expect(page.locator('.collection-queue-table')).toBeVisible();
  });
});
