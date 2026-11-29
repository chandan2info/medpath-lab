---
name: medpath-ui-audit
description: Audit and improve the MedPath LIS user interface end to end across desktop, tablet, and mobile, including workflows, reload behavior, accessibility basics, and print output. Use when asked to run a full UI audit, responsive QA pass, or end-to-end page review for this project.
---

# MedPath LIS UI Audit

Perform a reproducible end-to-end review of this repository's local application. Find user-visible defects, fix verified issues within the requested scope, and recheck the affected flows. Do not describe build success as proof that the UI or print layout works.

## Before testing

- Read the repository's `AGENTS.md`, `README.md`, `src/app/app.routes.ts`, `playwright.config.ts`, and existing `e2e/` tests.
- Use the local application and synthetic patient data only. Do not test against a live lab or send real patient data.
- Preserve unrelated work in the working tree. Do not commit, push, or deploy as part of an audit.
- Use the existing Playwright setup and browser tools when available. Do not rely on source inspection or a successful build as a substitute for opening and operating the application.

## Audit scope

Trace the routes in `src/app/app.routes.ts` and the connected lab workflow. Cover at least:

- Login, logout, session expiry, direct routes, refresh, and browser back/forward.
- Patient registration and lookup, test selection, Review Order, Billing, and Sample Collection.
- Sample Tracking, Result Entry, Result Validation, Reports/preview/printing, Patient History, Analytics, and Settings.
- Shared navigation, search, alerts, menus, dialogs, empty/error/success states, and any visible buttons or links on those pages.

At each relevant workflow step, verify that displayed patient, test, sample, invoice, amount, result, status, and report data agree across the next page. Check invalid, empty, success, and recovery states where they exist. Confirm that actions produce the feedback and navigation their labels promise.

## Responsive coverage

Operate the app at representative viewport widths:

- Mobile: 320, 390, and 430 px, portrait.
- Tablet/iPad: 768 and 820 px portrait, and 1024 px landscape.
- Desktop: 1280 and 1440 px.

Check light and dark themes where supported. At every width, look for clipped or overlapping content, horizontal page overflow, large unexplained blank areas, tiny or unreachable touch targets, sticky controls covering content, unusable tables, modal overflow, and scroll behavior that prevents reaching page actions. Verify both route entry and deeper page states, not only the initial viewport.

## Workflow and print validation

- Run the relevant existing end-to-end Playwright coverage (`npm run e2e`) and unit/build checks needed for the touched files. If a command fails, distinguish product defects from environment or pre-existing failures.
- Exercise important flows with realistic synthetic input. Include refresh on a protected deep route and confirm that an unexpired session restores the route and required workflow state; confirm that logout/session expiry clears active workflow state.
- For receipts and reports, inspect the actual generated print document in browser print preview or as a PDF/screenshot. Verify the lab header and footer, patient/document identifiers, itemized services, totals, payment/status details, readable typography, and page breaks. Test both a short document and a long document where possible. A print button click alone does not verify print output.
- If browser or print-preview access is unavailable, report that check as unverified; do not infer its result from CSS or a build.

## Fix and verify

For each confirmed defect, record the route, viewport, reproduction steps, expected behavior, and actual behavior before changing it. Fix the cause in the owning component or shared layout, not just the screenshot symptom. After a fix, repeat the same steps at the failing viewport and check a nearby viewport for regressions. Keep page behavior, clinical meaning, and existing workflow data consistent.

Do not invent lab contact, legal, clinical, or payment information. Reuse project-configured values and identify demo values as demo data. Do not silently change workflow rules to make a test pass.

## Completion report

Report:

1. Routes/workflows and viewports actually opened and checked.
2. Verified findings with severity and reproduction steps.
3. Fixes made and their affected files.
4. Commands/tests run and their outcomes.
5. Any unavailable or unverified checks and why.

Never say a screen size, workflow, or print result passed unless it was actually exercised and observed.
