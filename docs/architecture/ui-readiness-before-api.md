# MedPath LIS UI readiness before API implementation

**Purpose:** UI-side decisions and fixes required to define and safely integrate the MedPath backend.
**Basis:** current Angular screens and the production-readiness audit dated 27 November 2026, plus the corrected HLD/LLD on GitHub `feature/nov-26`.

## UI data-access structure added in this branch

Business data access is now organized by UI feature/domain. Shared transport details live under `core/http`; demo workflow storage lives outside `core`; feature API clients and current demo facades live with their feature.

```text
src/app/
  core/http/                       # Gateway URL, shared envelope/error contracts
  demo/
    data-access/                   # Cross-workflow local demo repository
    workflow/                      # Demo patient/order flow state
  features/
    patient-registration/data-access/  # Patient API client
    test-order/data-access/             # Catalogue and Order API clients
    billing/data-access/                # Billing API client
    specimens/data-access/              # Specimen API client + demo queue adapter
    results/data-access/                # Results API client + demo data/facades
    reports/data-access/                # Reports API client + demo facades
    dashboard/data-access/              # Dashboard API client + demo data/facade
```

The feature API clients use the same-origin Gateway base path `/api/v1`; the old unrelated `api.cryptoflow.dev` placeholder has been removed from environment files. They define typed Gateway operations, idempotency headers, and (where applicable) version headers. They do not call internal services directly. The existing UI is still connected to demo behavior because this repository has no backend. These API clients are integration scaffolding, not evidence that API endpoints are live.

**Integration rule:** screens must call stable feature facades; facades own transport calls, response mapping, and view state. Do not add `HttpClient` calls to components, import another feature's API client, or silently fall back to demo data after an API failure. The current branch has moved the existing demo services behind feature-oriented names and created API clients, but it has **not yet made the demo facades swappable with those clients**. Some components also read synchronous signals and local demo state. Before claiming “API ready,” each facade needs an explicit UI-facing contract and an API implementation for that contract, with loading/error/conflict state exposed in the same shape. The API operation methods and DTO-to-view-model mapping belong in `data-access`; components should only call the facade and render its state. Once those facade contracts are implemented, connecting a new API endpoint must not require endpoint-specific code in a page component.

### Required seam before API handoff

Use one pattern consistently per feature:

```text
page component → feature facade (UI contract + loading/error state)
                    ├─ demo adapter (development/demo configuration only)
                    └─ API adapter (production configuration)
                         → feature API client → Gateway `/api/v1`
```

- Define facade methods around user actions and view needs, not raw HTTP verbs. Keep the component-facing names stable.
- Define explicit DTO-to-view-model mappers in the feature data-access layer. Do not expose transport envelopes or backend DTOs to templates.
- Make remote reads asynchronous (Observable or signals derived from them) and add loading, empty, error, and stale-version states at the facade boundary. Do not disguise asynchronous API work behind synchronous local reads.
- Move demo constants, browser persistence, and fake-success behavior exclusively into demo adapters. Select the adapter through Angular DI/environment configuration; a production build must not select or fall back to a demo adapter.
- For command methods, return the server-confirmed resource/state. Keep idempotency keys stable across a retry of the same user action; do not create a new key for an automatic retry.
- Keep page handlers limited to calling facade actions and presenting state. No endpoint URLs, envelope parsing, DTO mapping, retry policy, or local mock mutation belongs in components.

**Current branch status:** folder boundaries and API client scaffolding are in place, and page imports have been moved to feature-facing service names. Facade contracts are not yet equivalent to the API client operations, and most facades still contain demo data/localStorage behavior. Therefore this branch is a data-access refactor in progress, not a zero-touch API integration guarantee. The remaining UI-side work is to complete the facade contracts/adapters and async state handling before backend handoff; after that, endpoint wiring should remain inside data-access services.

### API operation coverage prepared

- **Identity:** create, refresh, revoke sessions, password-reset request.
- **Patients:** search, detail, create, update, duplicate check, deactivate, merge, timeline, history export.
- **Catalogue and Orders:** active test/panel search, visit creation, order draft create/update/delete, review, confirm, cancel.
- **Billing:** invoice list/detail/issue, payment history/record/reversal, invoice void.
- **Specimens:** collection queue/detail/plan, collect, receive/process, reject, recollect, events, label data/reprint.
- **Results and Validation:** workspace, draft save, submit, review queue/detail, approve/return/reopen, critical values, value history.
- **Reports:** list/detail/version/content, generate/finalize from an approved result, correction, delivery/dispatch.
- **Dashboard and analytics:** summary, worklist alerts, search, notifications/acknowledgements, date-range analytics.
- **Cross-cutting HTTP:** common response/error envelopes, correlation ID, API base URL, and client-generated idempotency keys.

The LLD still needs to approve the result-history, history-export, and collection-plan endpoint details and assign notification ownership. Those are contract alignment decisions; the UI should not make up a second behavior for them.

## Recommendation

**Do not wait for a full UI redesign before API development.** The current screens and end-to-end flow are a useful basis. Before finalizing API contracts, settle the clinical and workflow rules below, map every meaningful button to a server command/query, and remove demo-only behavior from production paths. Loading, failure, retry, and conflict states can be implemented alongside each API vertical slice.

## P0 — Resolve before the Results API contract

### Result entry must distinguish valid, incomplete, and unsafe values

- Define field types per analyte: numeric, coded, qualitative text, boolean, and supported precision/format. Numeric fields must reject invalid text and must not count invalid input as completed.
- Stop treating client-side `flagFromValue()` as the clinical source of truth. The server should return the classification and the UI should display it with the unit, applicable reference interval, method, and source.
- Show a missing/ambiguous interval as **Unavailable**. Never display it as Normal. Do not allow submit/release to imply a safe result when the interval or value is unresolved.
- Keep draft, submitted, returned, and approved states clear. Submitted values should be visibly locked while awaiting review; corrections should create a new revision after an authorized return/reopen action.
- Remove the Result Entry page's demo “validate” shortcut. Approval must occur only in the separate Validation workflow for an authorized reviewer.

**Evidence:** audit findings D-01, D-06, and D-08. The corrected LLD now describes server-side deterministic interval selection; the UI needs to reflect those states and avoid a contradictory local interpretation.

### Validation review must show enough context to review

- Put value, unit, applicable interval, flag, method/source, and relevant prior version/history together in the review view.
- Show which exact submitted revision is being reviewed.
- Make approve and return distinct actions. Require a return reason; show the decision and reviewer identity/time after completion.
- Disable repeat submissions while pending and show stale-version/conflict feedback if another user changed the record.

## P1 — Settle workflow rules and button semantics before contract freeze

### Registration and order review

- Treat patient search as candidate matching, not automatic merge. Preserve the selected patient identity when filters change and clear stale details/actions when there is no match. The prior audit reports the stale-selection regression as fixed; keep that behavior.
- Capture fasting/preparation state explicitly. The current Review Order page labels fasting confirmation as an Action but allows continuation while the state remains unknown. Lab ownership must decide which states block collection; then the screen must capture the answer/acknowledgement and show the reason when blocked. Do not invent the policy in UI code.
- Define order draft vs confirmed order. A button that advances to Billing should explain whether it saves a draft, confirms an order, or merely opens the next screen.

### Billing

- Display server-authoritative line prices, discounts, taxes, totals, received amount, and balance; the browser can preview calculations but must reconcile with the server response.
- Confirm whether UPI/card transaction references are required before enforcing those fields. The audit observed UPI accepted with an empty transaction ID; this remains a payment-policy decision.
- Replace “delete invoice” language/action with a void/cancel workflow and reason. Preserve posted invoices and payment history. Show pending, failed, partial, paid, refunded/void states distinctly.
- Make retries safe in the UI: disable duplicate pay/confirm clicks while a request is pending and present the saved result after a timeout before allowing another attempt.

### Collection and tracking

- Align labels, buttons, and status transitions with the LLD state machine. The current UI includes `markReady`; document exactly what “Ready” means and whether it maps to a specimen state, test result eligibility, or only a queue label.
- Require rejection/recollection reasons where policy requires them. Recollection must display a new sample identifier linked to the rejected one.
- Label preview/print/reprint must be separate from marking a specimen collected. Show barcode/sample ID and print failure clearly.

### Reports

- Separate **preview**, **finalize/generate**, **print/download**, and **dispatch** in the UI. Printing does not mean the patient received the report.
- Show the approved result revision and report version in preview. A correction should create a new report version; do not overwrite a finalized report.
- “Mark dispatched” must become an explicit delivery/channel action with recipient and outcome when the backend supports delivery. Until then, label it as a demo action and keep it out of production behavior.

## P1 — Remove demo behavior from production paths

- Remove public demo-credential fillers and hardcoded login acceptance from production builds. Keep demo login only in a clearly isolated demo provider/environment.
- Do not treat the Angular route guard or `localStorage` session as authentication or authorization. Wire route/session state to the future identity adapter; every backend action still depends on server permissions.
- The cross-workflow mock repository now lives under `src/app/demo/data-access/`. UI pages depend on stable feature facades and the shared `LabWorkflowFacade`, which currently delegates to that demo repository. Replace the demo backing implementation with the API adapter/provider before production. Do not silently fall back to local mock data when an API call fails.
- Remove messages that say an operation was “saved,” “validated,” “notified,” or “dispatched” when only browser state changed. Use truthful demo labels until server behavior exists.
- Do not persist patient, order, result, invoice, or report records in browser storage. Theme/layout preferences may remain local.
- Patient and order selection is transient for the active UI workflow: app startup does not restore a patient from browser storage, and operator sign-out clears the active selection. This prevents a remembered operator session from implicitly selecting the previous patient's record. Legacy active-flow snapshots are removed on startup.

## P1 — Make every workflow action API-ready

Create a page/action mapping before endpoint work is considered complete. At minimum map:

- Patient search, duplicate candidates, register, update, visit creation.
- Catalogue search, package selection, order draft save/restore/delete, review, confirm/cancel.
- Invoice issue, payment, payment status/history, void/refund.
- Specimen collection, label read/reprint, receive, process, reject, recollect.
- Result draft save, submit, result history, return, approve, critical alert/acknowledgement.
- Report generation/version, preview/content, print/download, delivery attempts.
- Patient timeline/export, global search, alerts/notifications, analytics.

For each action, record the owner service, request data, response data, permission, expected state change, idempotency/retry behavior, and error states. Keep UI-only controls such as theme, zoom, paper preview, and palette local unless cross-device persistence is explicitly required.

## Implement alongside each API vertical slice

These do not need to block initial API design, but every connected screen must add them before that slice is accepted:

- Initial loading, refresh loading, empty state, and no-search-results state.
- Field-level validation using server errors as well as client checks.
- Permission-denied, not-found, server-error, offline, timeout, and retry states.
- Duplicate-submit protection and idempotent retry feedback.
- Version conflict handling (refresh/reload or compare; never silently overwrite).
- Clear success feedback only after the server confirms the command.
- Accessible focus and announcement behavior for validation errors, modals, and async updates.
- Route parameters should use server-issued IDs so a page can be refreshed or opened directly without relying on an in-memory patient/order selection.

## Suggested order of work

1. Lab owner signs off fasting, result typing/range, critical notification, reviewer, and payment policies.
2. UI and backend owners agree the page/action-to-API matrix and server-owned state transitions.
3. Fix Result Entry and Validation safety presentation; remove the demo validation shortcut.
4. Align billing, specimen, and report button labels/semantics with the approved state machines.
5. Isolate demo auth/mock persistence from production configuration.
6. Integrate one vertical slice at a time, adding loading/error/retry/conflict states with each slice.

## Current known UI blockers from the audit

| Priority | Screen | Known issue / decision |
|---|---|---|
| P0 | Result Entry → Report Preview | Missing reference interval can be represented as Normal; requires the corrected unavailable behavior and approved policy. |
| P0 | Result Entry | Non-numeric input can count as complete and remain Normal; define analyte types and reject invalid numeric values. |
| P0 | Authentication / all protected pages | Demo login, local session, and browser guard are not production access controls. |
| P1 | Result Validation | Review lacked units, intervals, and flags; show review context and revision identity. |
| P1 | Review Order → Collection | Fasting action did not block continuation or record confirmation; policy decision required. |
| Decision | Billing | UPI transaction ID appeared optional; confirm payment-provider/lab policy before validation. |
| Fixed in prior audit | Sample Tracking | Stale selection after filtering was fixed and regression-checked; preserve that behavior. |

## Out of scope for the pre-API UI gate

A full visual redesign, replacing Angular, or completing every responsive/style cleanup is not a prerequisite for starting the API. Prioritize clinical correctness, workflow semantics, production/demo separation, and clear asynchronous states. Existing build-budget and lint issues remain separate engineering release gates.
