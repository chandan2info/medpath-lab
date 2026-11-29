# MedPath Lab: production architecture and implementation notes

**Prepared:** 29 November 2026
**Repository reviewed:** `chandan2info/medpath-lab`, local Angular 17 checkout
**Purpose:** translate the current UI and two mock workflows into a backend/API/database delivery plan. This is an architecture proposal, not a claim of clinical, regulatory, or security certification.

## 1. What is here today

The checkout is a client-side Angular application. `HttpClient` is provided, but the inspected feature services do not call an application API. `LabWorkflowMockService` owns one in-memory signal and serializes visits, orders, invoices, samples, results, validations, and reports to `localStorage` key `medpath.workflow.mock.v1`. Other pages also have demo fixtures and local preferences. The local audit at `docs/qa/medpath-production-readiness-audit-2026-11-27.md` records the demo login, missing backend/database, build-budget failure, and known result-entry safety concerns.

This persistence is useful for a UI prototype and repeatable workflow demos. It is not a correct production method for patient or laboratory records: browser storage is user/device scoped, mutable by the client, not concurrency-safe, not centrally backed up, and cannot enforce access or clinical workflow rules. Keep it behind a clearly named demo adapter. The production UI should use API adapters, and the server must be the authority for every state transition, validation, payment, and release decision.

The current service has useful workflow concepts worth retaining in domain logic: distinct Visit/Order/Invoice/Sample/Result/Report IDs; payment ledger entries; explicit sample state transitions; submitted-only review; and validated-only report generation. Production implementations must add authenticated actor identity, permissions, immutable audit history, concurrency controls, idempotency, revisions, and validated catalogue/range data. The `Mock*` interfaces and `Record<string,string>` result payload are presentation conveniences, not durable schema contracts.

## 2. Pages, user actions, and backend responsibility

The routes below are from `src/app/app.routes.ts`. Button labels are grouped by behavior; modal close, dismiss, search-clear, paging, sorting, and filter controls are included when they affect work. All listed actions currently execute in-browser unless otherwise called out.

| Route / screen | Current flow and actions | Production API / server responsibility |
|---|---|---|
| `/lis-home` Public landing / login | Public navigation links scroll to sections; CTA scrolls to sign-in; theme/mobile-menu toggles; sign-in submit; password visibility; forgot-password info; demo credential fillers. | `POST /v1/auth/sessions`, `DELETE /v1/auth/sessions/current`, `POST /v1/auth/password-reset-requests`. Remove demo credential fillers and local password/session logic. Use the organization's IdP or server session with MFA policy. |
| `/dashboard/home` Operator home | Quick links to registration, test order, results, reports, tracking, history; alert action links. | `GET /v1/worklists/summary`, `GET /v1/alerts`; summary counts are permission-filtered server data, refreshed/paged as needed. |
| `/dashboard/registration` Patient registration | Search/select existing patient; start new/edit/cancel/clear selection; duplicate match/dismiss; demographics, DOB, gender, contact/address; next/back; visit type and collection type; save/continue; link to test order/home. | `GET /v1/patients?query=…`, `POST /v1/patients`, `PATCH /v1/patients/{id}`, `POST /v1/visits`; server duplicate candidates, field validation, audit, and patient/visit ID assignment. Prevent accidental merges; log demographic corrections. |
| `/dashboard/test-order` Test Order | Catalogue/packages/recent/favorites tabs; search/category; add/toggle tests or package; save/restore/delete draft; continue to review. | `GET /v1/catalog/tests`, `/packages`; `POST /v1/orders` or `/v1/order-drafts`; `PATCH /v1/order-drafts/{id}`. Validate active catalogue version, duplicates, prerequisites, specimen needs, price and required preparation on server. |
| `/dashboard/review-order` Review Order | Change priority; filter/close alerts; remove tests; back to order; continue to billing. Current continuation only checks test count and saving state. | `GET /v1/orders/{id}/review`; `PATCH /v1/orders/{id}`; backend evaluates fasting/preparation/collection constraints and returns blocking vs advisory alerts. Record explicit acknowledgements per approved lab policy before proceeding. |
| `/dashboard/billing/new` Billing | Discount reason/type/value; amount received; payment mode; receipt preview; confirm payment; proceed to sample; return to order. | `POST /v1/invoices` (idempotent); `POST /v1/invoices/{id}/payments`; `GET /v1/invoices/{id}`. Server calculates price/discount/tax/rounding, validates reason/limits and permissions, stores each tender as immutable payment. Gateway integrations must use signed callbacks and reconciliation. |
| `/dashboard/billing` Billing Overview | Overview/invoices/outstanding views; search/filter/pagination; open payment; confirm/cancel; request/confirm unpaid deletion. | `GET /v1/invoices` with cursor/filter; `POST /v1/invoices/{id}/payments`; `POST /v1/invoices/{id}/void` (reason + permission). Never delete a posted invoice; credit note/reversal workflow preserves accounting history. |
| `/dashboard/collection` Sample Collection | Return to billing/registration/tracking; print/preview tube labels; choose collection date/time; collector/site/condition/notes; checklist toggles; mark collected; open tracking. | `POST /v1/specimens` and `POST /v1/specimens/{id}/collection-events`; `GET /v1/orders/{id}/collection-plan`; label data endpoint. Server generates barcode IDs, verifies identity/order, collection requirements, site, actor, event time and duplicate collection. |
| `/dashboard/tracking` Sample Tracking | Search/filter/sort/clear; select sample; receive, process, mark ready; enter results; recollect/reject; print labels. | `GET /v1/worklists/specimens`; `POST /v1/specimens/{id}/transitions`; `POST /v1/specimens/{id}/recollection`; `POST /v1/specimens/{id}/rejection`. Enforce transition graph, permissions, required reason, timestamps and audit server-side. |
| `/dashboard/results` and `/dashboard/results/:sampleId` Result Entry | Queue search/status chips; choose sample; ordered-test search/filter/select; parameter value input; notes; restore/clear/history; critical notification dialog; save draft; submit for validation; navigate validation. | `GET /v1/worklists/results`; `GET /v1/specimens/{id}/results`; `PUT /v1/specimens/{id}/result-set`; `POST /v1/result-sets/{id}/submit`; `GET /v1/result-values/{id}/history`; `POST /v1/critical-notifications`. Server validates typed values/units/ranges, captures method/instrument, preserves revisions, flags unknown ranges as unavailable (never normal), and requires notification acknowledgement/escalation. |
| `/dashboard/validation` Result Validation | Pending/validated/returned tabs; search/priority filter; open review; note; approve or reject; generate report. | `GET /v1/worklists/validation`; `GET /v1/result-sets/{id}/review`; `POST /v1/result-sets/{id}/decisions`; `POST /v1/reports`. Enforce reviewer permission and separation of duties, show value + unit + applicable range + flag + provenance, lock reviewed revision, reject stale concurrent review, and allow report generation only for approved revision. |
| `/dashboard/reports` Reports | Search/status filters/pagination; select report; print/download preview; mark dispatched; confirm/cancel dispatch. | `GET /v1/reports`; `GET /v1/reports/{id}/document`; `POST /v1/reports/{id}/deliveries`. Generate immutable, versioned document from validated result snapshot; record recipient, channel, consent, delivery outcome, retries and actor. Download uses authorized short-lived URL or stream. |
| `/dashboard/report-preview` Report Preview | Desktop/mobile, zoom, template, reference/flag/note/QR/accreditation toggles, paper size/orientation, finalise/print; navigation back to reports/results/home. | `GET /v1/reports/{id}` and `POST /v1/reports/{id}/finalize`; rendering preferences may remain local, but clinical content and authorization blocks are server-generated. Finalization binds report to result revision and template version; printing alone is not dispatch. |
| `/dashboard/history` Patient History | Tabs/views, dates/test/result/payment/doctor/gender filters, search/reset, list/grid, CSV export; patient detail tabs; open report/invoice; order summary/new order; pagination; comparison/trend selections; print invoice. | `GET /v1/patients/{id}/timeline`, `/orders`, `/reports`, `/invoices`; `POST /v1/orders` for repeat order; `GET /v1/reports/{id}/document`; `POST /v1/exports`. Enforce patient-context access, export permission, minimum necessary fields, and export audit. |
| `/dashboard/analytics` Analytics | Refresh; date range/department; sortable tests and referring doctors; home link. | `GET /v1/analytics/summary?from=&to=&siteId=`. Use read models/aggregates, bounded date ranges, tenant/site scoping and role-based field access. Do not compute operational truth from fixture arrays. |
| `/dashboard/settings` Settings | Palette, theme, motion/interactions, cursor shape/color, PDF preferences. | UI preferences can remain client-side. Persist user-level preferences via `GET/PATCH /v1/users/me/preferences` if cross-device support is needed. Access/security, catalogue, notification, and lab configuration need separate privileged administration screens/APIs, not local preferences. |

The shared top bar also has global search, alert popover, theme toggle, and operator menu; the sidebar opens/closes/collapses and navigates. Route search should call a permission-scoped API (for example `GET /v1/search?q=`) and alerts should come from `GET /v1/alerts` or server events. UI-only theme/layout choices can stay local. Every mutating click should show pending/success/failure, prevent duplicate submits, preserve drafts, and surface conflict/retry behavior.

### End-to-end workflow to preserve

1. Register or select patient → create visit → compose order → review requirements → create invoice and payments.
2. Collection plan groups ordered tests by actual specimen/tube needs → collect and label → receive/process/reject/recollect specimen with actor/time/reason.
3. Enter typed observations against an order item and specimen → save revision → submit → independent authorized reviewer approves or returns that exact revision.
4. Generate a versioned report from the approved result revision → finalize/sign → deliver through an explicit channel and record delivery outcome.

Use server-side state machines and transactional outbox events. Do not model this as one mutable status string on a visit: partial collections, multiple specimens, multiple result revisions, split/partial payments, amended reports, and cancellations all need independent records.

## 3. Proposed service architecture and API contract

### Deployment shape

Define bounded contexts and API ownership now. The target is domain-oriented microservices as described in the project's HLD/LLD: each service owns its database and migration stream, while services may share a PostgreSQL server for the first local deployment if operationally appropriate. Do not share schemas or write across service boundaries. Revisit the deployment topology only through an explicit architecture decision if operational evidence favors a different shape. The target logical services are:

| Service | Owns | Storage / integrations |
|---|---|---|
| Identity & Access | users, roles, permissions, sessions, MFA integration | External OIDC IdP; local authorization mapping |
| Patient & Visit | patient identity, identifiers, demographics, visits, consent | PostgreSQL; optional master-patient-index later |
| Catalogue | tests, analytes, specimen requirements, packages, reference intervals, effective versions | PostgreSQL; governed clinical configuration |
| Order | orders, ordered tests, priorities, preparation/clinical acknowledgements | PostgreSQL |
| Specimen | specimen/container lifecycle, collection, receipt, rejection, recollection, barcode | PostgreSQL; label printer adapters |
| Result & Validation | typed observations, revisions, flags, instruments, reviewer decisions, critical alerts | PostgreSQL; analyzer interface / message broker |
| Billing | invoices, immutable line snapshots, payments, credits/refunds | PostgreSQL; payment provider reconciliation |
| Report & Delivery | immutable report versions, signatures, delivery attempts | PostgreSQL + object storage; email/SMS/portal adapters |
| Worklist / Analytics | query projections and dashboard aggregates | Read-optimized projection store; rebuild from domain events |
| Audit | append-only security and clinical access/action events | restricted append-only store or PostgreSQL with export/WORM retention |

Each service owns its database/schema and migrations. No service writes another service's tables. Use synchronous REST for commands and user-facing lookups; publish versioned domain events through an outbox to a broker (Kafka/RabbitMQ/SQS equivalent) for cross-service projections, notifications and integrations. Consumers are idempotent and tolerate duplicate/out-of-order delivery. A saga/orchestrator coordinates order→billing→specimen, but each local transaction is atomic and compensations are explicit (void/refund/cancel), never deletes. Keep a request correlation ID and tenant/site/actor context in logs/events.

### API conventions

- Base path `/v1`; JSON; OpenAPI contract in source control; UUIDs for internal identifiers, separate human-readable accession/barcode numbers.
- `Authorization: Bearer …` from OIDC; server derives actor, tenant and permissions. Never trust an actor ID supplied in request body.
- `Idempotency-Key` required on create/payment/collection/submit/review/finalize/delivery commands. Store key + request hash + response per tenant/route; reject same key with different body.
- Mutations accept `If-Match: "<version>"` (or explicit `version`) and return `409 Conflict` on stale update. Commands return updated resource/version.
- List endpoints use cursor pagination (`limit`, `cursor`), stable ordering, allowlisted filters; no unbounded export/list. Use RFC 3339 UTC timestamps and ISO 4217 currency codes.
- Errors use `application/problem+json` with stable `code`, human `detail`, field errors, `traceId`; never expose SQL or clinical data in logs/errors.
- Audit every PHI read/export and all mutations; apply least privilege, site scopes, rate limits, encryption in transit/at rest, managed secrets, retention/deletion policy and tested backup/restore. Establish local legal/privacy requirements before go-live.

Representative API surface (the full page-to-action mapping is above):

```text
POST   /v1/auth/sessions                         # or OIDC redirect/callback
GET    /v1/patients?query=&cursor=&limit=
POST   /v1/patients                              PATCH /v1/patients/{patientId}
POST   /v1/visits                                GET   /v1/patients/{patientId}/timeline
GET    /v1/catalog/tests?siteId=&activeAt=
POST   /v1/orders                                GET   /v1/orders/{orderId}/review
POST   /v1/invoices                              POST  /v1/invoices/{invoiceId}/payments
POST   /v1/specimens                             POST  /v1/specimens/{specimenId}/transitions
GET    /v1/worklists/specimens                   GET   /v1/worklists/results
PUT    /v1/specimens/{specimenId}/result-set     # creates a revision with typed observations
POST   /v1/result-sets/{resultSetId}/submit
POST   /v1/result-sets/{resultSetId}/decisions   # approve/return; reviewer + reason/note
POST   /v1/reports                               GET   /v1/reports/{reportId}/document
POST   /v1/reports/{reportId}/finalize           POST  /v1/reports/{reportId}/deliveries
GET    /v1/analytics/summary?from=&to=&siteId=
GET    /v1/search?q=                             GET   /v1/alerts
```

Example result submission request:

```json
{
  "specimenId": "uuid",
  "orderItemId": "uuid",
  "expectedVersion": 4,
  "observations": [
    {"analyteId": "uuid", "valueNumeric": "13.4", "unitId": "uuid", "methodId": "uuid", "source": "manual"}
  ]
}
```

The server resolves the applicable effective-dated interval using patient demographics, specimen, site, method, and catalogue version. It returns `flag=unavailable` when no interval applies and blocks release according to a lab-approved policy. The UI must not calculate or invent a clinical interpretation.

### Real-time updates

For dashboard/worklist freshness, prefer short polling or SSE initially (tenant/site-filtered, authenticated, reconnect with `Last-Event-ID`). WebSocket is justified for bidirectional analyzer/device sessions, not required for ordinary page refresh. Domain events can update projections such as `SpecimenStatusChanged`, `ResultSubmitted`, `ResultDecisionRecorded`, `CriticalNotificationAcknowledged`, `ReportFinalized`, `ReportDeliveryUpdated`, and `PaymentRecorded`. Never put unnecessary PHI in event payloads; use opaque IDs and fetch authorized details.

## 4. Production relational schema

The linked [001_initial_schema.sql](./001_initial_schema.sql) is an executable **single-database reference draft only**. It does not match the target HLD/LLD, which requires separate service-owned databases, no cross-service foreign keys, and integer paise (`BIGINT`) for money. **Do not apply it as the target deployment migration.** Split and reconcile its entities into separate service migrations, replace cross-service foreign keys with opaque IDs/projections, and convert its monetary columns before implementation. The reference draft's tenant row policies also do not represent the HLD's initial single-lab deployment model.

Once the per-service migrations are reviewed, apply them through Flyway in deployment, test them on disposable databases, use least-privileged runtime credentials, and have the DBA configure encrypted backups, point-in-time recovery, restore drills, monitoring, connection pooling and retention. Do not apply migrations to an existing database without a reviewed migration plan.

### Domain constraints to keep

- Patient vs visit vs order vs order item vs specimen vs result revision vs report version are separate identities.
- Catalogue and reference ranges are effective-dated and immutable once referenced by an order/result; record the exact catalogue/range/method version used.
- Result observations preserve raw input, normalized typed value, unit, method, instrument, flag, reference text/version, entered-by, and timestamp. Corrections create a new revision; no overwrite after submission/review.
- Only the current submitted revision can be decided. Reviewer must differ from author when lab policy requires independent review. Decisions are append-only; return requires reason.
- Report references a specific approved result revision. Amendments create new report versions that point back to superseded versions.
- Payments are append-only; void/refund/credit are separate ledger transactions. Invoice amounts and line-price snapshots cannot be silently recomputed from a changed catalogue.
- State transitions and site/tenant ownership are validated transactionally. Record audit actor, action, resource, timestamp, request/trace ID, reason and before/after metadata with PHI minimization.
- Outbox publish status/retry is durable in the same transaction as its business change; consumers deduplicate by event ID.

## 5. Current mock method: verdict and remediation plan

**Verdict:** correct for an explicitly labeled, synthetic, single-browser UI prototype; incorrect for real-time production operation or real patient data. It is not an API simulation of network failure, concurrency, authorization, or server validation. The main issue is architectural trust and durability, not the fact that the Angular UI uses signals.

### Strengths to preserve

- Clear workflow seam through one repository adapter and distinct domain IDs.
- Explicit workflow operations and transition checks instead of scattered page-only status changes.
- Payment history and a report gate at validation status in the demo repository.
- Standalone route lazy loading, shared models/components, signals and `OnPush` are reasonable frontend choices.

### High-priority gaps to address

1. **No trust boundary:** login/guard are browser-only; hardcoded demo operator and visible credentials do not authenticate requests. A client can bypass the guard and mutate storage.
2. **No shared durable source of truth:** localStorage state is per browser, mutable, has no locking/transaction isolation/central backup, and can become stale across tabs/users.
3. **Mock data leakage into product code:** UI pages combine fixtures and mock repository contracts; demo messages are embedded in production-facing components. Environment config still names unrelated placeholder API host.
4. **Clinical result safety:** audit found non-numeric values accepted as complete/normal, missing reference intervals can become normal, review omits context, and demo validation is available within Result Entry. Define approved laboratory policy and fix before real data.
5. **Workflow integrity:** some page actions only delay then navigate; cross-page state is held in a client flow/session; sample/invoice deletion and status transitions have no server authorization or durable audit.
6. **Financial correctness:** local totals, discount, partial-payment behavior and payment identifiers are not reconciled against a ledger/provider; deleting an unpaid invoice is a demo affordance, not accounting treatment.
7. **Reports/notifications:** print preview is not a validated immutable report, local “dispatch” does not send, and critical notification is recorded in mock state only.
8. **Operations and maintainability:** no backend deployment, migration, observability, backup/restore, CI API contract, or demonstrated offline safety; production build currently fails documented component style budgets and lint target is absent (see audit).

### Fix plan, ordered by dependency

**Phase 0 — Freeze the safety boundary (before real data).** Keep current app demo-only; remove or gate seed patients/credentials from production builds; display a clear demo-only label; ensure no production endpoint placeholder can be used. Obtain lab owner decisions for age/method reference ranges, nonnumeric/qualitative input rules, unavailable ranges, fasting requirements, critical value escalation, reviewer separation, retention, report sign-off and payment reversals. The existing audit correctly says these clinical policy changes require owner approval; this plan does not invent those policies.

**Phase 1 — Contracts and backend foundation.** Approve the bounded contexts, OpenAPI resources, roles/permissions matrix, state machines, event catalog and schema migration. Build identity integration, server-side tenant/site authorization, audit pipeline, idempotency store, optimistic concurrency and transactional outbox. Set up separate dev/test/stage environments, secret management, CI migration checks, telemetry, backup and restore verification.

**Phase 2 — Persist patient-to-order-to-collection.** Implement Patient/Visit, Catalogue, Order, Billing and Specimen APIs. Replace patient search, registration, order drafts/review, invoice and collection/tracking adapters with `HttpClient` API clients. Server computes price, verifies policy acknowledgements, allocates human IDs/barcodes and commits each command atomically. Preserve unsaved drafts locally only with explicit non-PHI boundaries; do not cache patient records/results in browser storage.

**Phase 3 — Safe result and review workflow.** Introduce typed value kinds and validation per analyte; store immutable result revisions and provenance; connect analyzer interfaces through a normalized adapter; implement interval resolution and critical alert workflow. Remove direct validation shortcut from Result Entry; require a separate authorized reviewer; show units, references, flags, method and history; handle stale edits with conflict UI. Block invalid/unavailable values per signed lab policy.

**Phase 4 — Report and delivery integrity.** Render server-side or from a controlled versioned template; bind finalized PDF/hash/signature metadata to exact approved revision; support amendments/supersession; record print/download/read access as policy requires; implement delivery retries/receipts with explicit patient contact preferences and consent. Reconcile invoice/payment ledger and implement void/refund/credit-note flows.

**Phase 5 — Move to service deployment and prove operations.** Split modules into services only with independent ownership, deployment, SLOs and on-call capacity. Add analyzer/gateway integration, event-driven worklists, dashboards and alerting. Validate tenant isolation, role matrix, concurrency, duplicate retries, outages/recovery, migration rollback, backup restore, audit review, data retention, load, accessibility, and end-to-end workflows in a non-production environment. The audit’s current production-build CSS budget issue and missing lint configuration should be resolved as release pipeline gates.

## 6. Migration from this UI

1. Define TypeScript DTOs from OpenAPI, distinct from persistence records and view models. Add typed API services per bounded context; keep UI components calling feature facades, not `LabWorkflowMockService`.
2. Provide `DemoWorkflowRepository` only in an explicit demo/dev provider. Provide `ApiWorkflowRepository` in production. Do not silently fall back to local mock data when API calls fail.
3. Replace synthetic fixtures with seeded synthetic backend data in a dedicated non-production environment. Add a banner/watermark and prevent production credential/config from reaching that environment.
4. Map each existing mock method (`createVisit`, `createOrder`, `recordInvoice`, `addPayment`, `createSample`, `updateSampleStatus`, `saveResults`, `submitResults`, `reviewResults`, `generateReport`, `dispatchReport`) to an explicit command endpoint and contract test. Avoid a single generic CRUD endpoint for workflow actions.
5. Remove browser `localStorage` as a source of truth for auth, PHI and clinical workflow data. Keep local storage for non-sensitive theme/layout preferences; use short-lived memory state for search/filter state. Any offline mode requires a separately designed encrypted local database, sync conflict model, device management and approved clinical safety policy.
6. Add contract, integration, authorization, migration, concurrency, idempotency and e2e tests. This architecture review did not run tests or change existing behavior.

## 7. Open decisions before implementation

- Which identity provider, MFA/session policy, role matrix, tenant model and site hierarchy are authoritative?
- Which PostgreSQL version/hosting, object store, broker and deployment platform fit the lab's availability and data residency needs?
- What exact LIS/analyzer standards and vendors must integrate (e.g. HL7 v2, ASTM, FHIR at defined boundaries)?
- What validated test catalogue, method, unit, interval, critical limits, age/sex applicability and effective-date approval workflow will the lab supply?
- What are approved policies for fasting/consent, critical alerts, independent review, report signature/amendment, payment gateways/refunds, retention and patient access?
- What are volume, response-time, recovery-point, recovery-time, uptime, offline and audit-retention targets?
