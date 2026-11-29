# MedPath LIS — Low-Level Design (LLD)

> **Document status:** Proposed microservice implementation design  
> **Parent:** [High-Level Design](./HLD.md)  
> **Repository baseline:** `feature/nov-26` source audit  
> **Architecture style:** Domain-oriented microservices, API gateway, asynchronous domain events  
> **Important:** This document describes the target architecture. The current repository remains an Angular application with mock workflow services and browser `localStorage` persistence.

## 1. Purpose and scope

This LLD defines implementable service boundaries, ownership, APIs, event contracts, persistence, workflow orchestration, security, deployment and test strategy for MedPath LIS using a **microservice architecture**.

The target preserves the existing Angular screens and workflow, but replaces the shared mock store with independently deployable backend services. **Microservices apply only to the backend/API layer. The UI remains one Angular application (a single frontend deployment), not a set of UI microservices or separately deployed micro-frontends.** Angular feature areas remain normal modules/features within that application and call backend capabilities through the API Gateway. The initial deployment may run all backend services on one lab workstation or a small on-premise server. Network access to the internet is not required for core operations.

### 1.1 Current implementation facts

The audited repository contains Angular routes/screens for registration, test order, review order, billing, collection, tracking, results, validation, reports, report preview, history, analytics and settings. `PatientFlowService`, `LabWorkflowMockService`, `PatientHistoryService`, `ReportsDataService` and `ResultValidationDataService` currently support the UI workflow. The mock workflow store persists demo records in browser `localStorage`.

The repository does not currently contain the production microservices, API gateway, message broker, service databases, authentication server or production audit pipeline described below. The checked-in package manifest was audited as Angular 17.3.x; verify the actual dependency baseline before planning Angular 20-specific implementation.

### 1.2 Architecture principles

1. Each microservice owns its business capability, data model and database.
2. A service never reads or writes another service's database directly.
3. Synchronous REST APIs are used for immediate commands/queries; domain events are used to propagate committed facts.
4. Cross-service workflows use a saga/process manager and compensating actions, not distributed database transactions.
5. Every event-producing service uses a transactional outbox; consumers are idempotent.
6. Clinical and financial records are traceable, versioned where required, and never silently overwritten.
7. The UI talks only to the API Gateway/BFF; it does not call internal services or the broker.
8. All core services run locally/on-premise for offline operation. Cloud services are not runtime dependencies.

## 2. Target architecture

### 2.1 Runtime topology

```mermaid
flowchart TB
  UI[Angular Web UI]
  GW[API Gateway / BFF]
  AUTH[Identity and Access Service]
  PAT[Patient Service]
  CAT[Catalogue Service]
  ORD[Order Service]
  BILL[Billing Service]
  LAB[Specimen / Lab Operations Service]
  RES[Results and Validation Service]
  REP[Report Service]
  AUD[Audit Service]
  MQ[(RabbitMQ)]
  DB[(Service-owned PostgreSQL databases)]
  FILES[(Local report and backup storage)]
  UI --> GW
  GW --> AUTH
  GW --> PAT
  GW --> CAT
  GW --> ORD
  GW --> BILL
  GW --> LAB
  GW --> RES
  GW --> REP
  PAT --> MQ
  CAT --> MQ
  ORD --> MQ
  BILL --> MQ
  LAB --> MQ
  RES --> MQ
  REP --> MQ
  MQ --> PAT
  MQ --> ORD
  MQ --> BILL
  MQ --> LAB
  MQ --> RES
  MQ --> REP
  MQ --> AUD
  PAT --> DB
  CAT --> DB
  ORD --> DB
  BILL --> DB
  LAB --> DB
  RES --> DB
  REP --> DB
  AUTH --> DB
  AUD --> DB
  REP --> FILES
```

The diagram's shared database symbol represents separate databases owned by each service, not a shared schema. Each service has its own database credentials and migration history.

### 2.2 Service catalogue and ownership

| Service | Owns | Primary responsibilities | Data it must not own |
|---|---|---|---|
| API Gateway / BFF | Routing/configuration only | UI-facing API, request validation, aggregation, rate limits, correlation IDs | Clinical or financial business records |
| Identity & Access | Operators, roles, capabilities, sessions | Login, token issuance, session lock, permission policy | Patient/order/result data |
| Patient | Patient demographics and identifiers | Registration, search, update, duplicate candidates, merge/deactivate | Visit/order/result records |
| Catalogue | Test definitions and versions | Test panels, parameters, specimen requirements, methods, pricing versions, reference-range definitions | Patient-specific results |
| Order | Visits, orders and order items | Visit context, order creation/confirmation/cancellation, order snapshots | Invoice/payment ledger, sample/result values |
| Billing | Invoices, payments, refunds/voids | Invoice issue, discounts, receipts, payment reconciliation | Order lifecycle state as source of truth |
| Lab Operations | Samples/specimens and events | Collection, labels, receipt, processing, rejection, recollection, work queues | Result values and report content |
| Results & Validation | Result sets, values and review decisions | Drafts, submit, approve, return, reopen/correction, validation queue | Report binary/PDF |
| Report | Report versions and dispatch attempts | Snapshot approved results, render PDF, print/export, dispatch tracking | Mutable result values |
| Audit | Immutable audit event archive | Append-only business/security audit, search/export | Ownership of source business entities |

**Boundary decision:** Visits are owned by the Order service as encounter context for ordering in v1. If scheduling/encounter management becomes a substantial independent capability, extract a Visit service later. Keep the initial service count deliberate.

### 2.3 Technology baseline

| Layer | Proposed technology | Notes |
|---|---|---|
| Frontend | Existing Angular application | Keep theme/components and UI routes; replace mock service adapters |
| Backend services | Java 21 + Spring Boot 3.x (or current supported Spring Boot baseline at implementation time) | One independently buildable application per service |
| Service APIs | REST/JSON, OpenAPI | Version public contracts under `/api/v1` |
| Internal messaging | RabbitMQ | Durable queues, manual acknowledgements, dead-letter queues |
| Database | PostgreSQL | Separate database and credentials per service |
| Gateway | Spring Cloud Gateway or a lightweight BFF | Do not put domain rules in the gateway |
| Authentication | Spring Security OAuth2 Resource Server; local identity provider/service | Short-lived access tokens; local/offline token issuance |
| Migrations | Flyway | One migration stream per service |
| Observability | Micrometer + OpenTelemetry-compatible traces; local structured logs | Redact patient identifiers and sensitive payloads |
| Deployment | Docker Compose for single-lab on-premise installation | Kubernetes is not required for the first deployment |
| File storage | Local managed filesystem directory | Report PDFs and backups are not stored as database blobs by default |

Technology versions must be pinned and checked against supported compatibility matrices during implementation.

## 3. Service dependency and communication rules

### 3.1 Synchronous calls

Use REST when the caller needs an immediate answer to complete a user command, for example:
- Gateway → Patient: patient search/details.
- Gateway → Catalogue: active test and price lookup.
- Gateway → Order: create/confirm order.
- Gateway → Billing: issue invoice or record payment.
- Gateway → Lab Operations: collection and sample queue.
- Gateway → Results: save/submit/review result.
- Gateway → Report: generate/get report.
- Service → Identity: token validation is normally local JWT validation; introspection is not required on every request.

Do not create long chains of synchronous service calls. Prefer events and local projections for read models and workflow progress.

### 3.2 Asynchronous events

Use RabbitMQ for facts that have already committed. Events are published from an outbox table and consumed asynchronously. Example exchange: `medpath.domain.events` (topic exchange). Routing keys use `<domain>.<aggregate>.<event>.v1`, e.g. `order.order.confirmed.v1`.

### 3.3 Forbidden patterns

- Shared database/schema across services.
- Cross-service SQL joins or foreign keys.
- One service updating another service's tables.
- Distributed two-phase commit.
- Publishing a message before the owning database transaction commits.
- Treating event delivery as exactly-once.
- Putting business workflows in Angular or the API Gateway.
- Using localStorage as the authoritative patient/clinical/financial store.

## 4. Service API contracts

All endpoints are JSON over HTTPS (including localhost deployment). Use UUID identifiers. Use ISO-8601 UTC timestamps. Monetary values are integer paise. Every write request accepts an `Idempotency-Key` header where retries could duplicate a business operation.

Common response envelope:

```json
{
  "data": {},
  "meta": {
    "correlationId": "uuid",
    "requestId": "uuid"
  }
}
```

Common error envelope:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request could not be completed",
    "fieldErrors": { "mobile": "Invalid mobile number" }
  },
  "meta": { "correlationId": "uuid" }
}
```

### 4.1 API Gateway routes

| External route | Internal owner | Operation |
|---|---|---|
| `/api/v1/auth/**` | Identity | Login, logout, refresh, session |
| `/api/v1/patients/**` | Patient | Search, register, update, details |
| `/api/v1/catalogue/**` | Catalogue | Tests, panels, prices, parameters |
| `/api/v1/visits/**` | Order | Visit context |
| `/api/v1/orders/**` | Order | Draft, confirm, cancel, details |
| `/api/v1/billing/**` | Billing | Invoice, payment, refund, receipt |
| `/api/v1/samples/**` | Lab Operations | Collection, receipt, processing, rejection, queue |
| `/api/v1/results/**` | Results | Workspace, draft, submit, queue |
| `/api/v1/validation/**` | Results | Review, approve, return, reopen |
| `/api/v1/reports/**` | Report | Generate, preview, dispatch, history |
| `/api/v1/history/**` | Gateway BFF/read projection | Patient timeline assembled from local projections |
| `/api/v1/analytics/**` | Gateway BFF/read projection | Operational and financial summaries |

### 4.2 Patient service

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/patients?query=&page=&size=` | Search and paginated results |
| GET | `/patients/{patientId}` | Patient details |
| POST | `/patients` | Register patient |
| PATCH | `/patients/{patientId}` | Update demographics |
| POST | `/patients/{patientId}/deactivate` | Controlled deactivation |
| POST | `/patients/duplicate-check` | Return possible duplicate candidates |
| POST | `/patients/merge` | Privileged, audited merge command |

### 4.3 Catalogue service

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/catalogue/tests?query=&active=true` | Search tests |
| GET | `/catalogue/tests/{testId}` | Test definition and current version |
| GET | `/catalogue/tests/{testId}/versions/{versionId}` | Immutable test version |
| GET | `/catalogue/panels` | Test panels/packages |
| POST | `/catalogue/tests` | Create test definition |
| POST | `/catalogue/tests/{testId}/versions` | Publish new version |
| POST | `/catalogue/reference-ranges` | Create versioned range definition |

### 4.4 Order service

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/visits` | Open visit |
| GET | `/visits/{visitId}` | Visit context |
| POST | `/orders` | Create draft order |
| GET | `/orders/{orderId}` | Order details |
| POST | `/orders/{orderId}/confirm` | Confirm order and publish event |
| POST | `/orders/{orderId}/cancel` | Controlled cancellation |

Order service obtains test details/pricing from Catalogue during command validation and stores immutable snapshots (test code/name/version/price/specimen metadata) on order items. It does not query Catalogue's database.

### 4.5 Billing service

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/invoices` | Issue invoice for confirmed order |
| GET | `/invoices/{invoiceId}` | Invoice details |
| GET | `/invoices?orderId=` | Find invoice by order |
| POST | `/invoices/{invoiceId}/payments` | Record payment |
| POST | `/payments/{paymentId}/reverse` | Reverse/refund payment |
| POST | `/invoices/{invoiceId}/void` | Controlled invoice void |

Billing consumes `order.order.confirmed.v1` and may create an invoice automatically only if that workflow is explicitly selected. Otherwise the UI invokes invoice issue after confirmation. The invoice creation endpoint must be idempotent by order ID.

### 4.6 Lab Operations service

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/samples/collections` | Collect and label specimens |
| GET | `/samples/{sampleId}` | Sample details |
| GET | `/samples/queue?status=&priority=&page=&size=` | Work queue |
| POST | `/samples/{sampleId}/receive` | Receive sample |
| POST | `/samples/{sampleId}/start-processing` | Start processing |
| POST | `/samples/{sampleId}/reject` | Reject with reason |
| POST | `/samples/{sampleId}/recollect` | Create linked replacement sample |
| GET | `/samples/{sampleId}/events` | Specimen event history |

### 4.7 Results & Validation service

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/results/workspaces/{sampleId}` | Result-entry workspace |
| PUT | `/results/workspaces/{sampleId}/draft` | Save draft idempotently |
| POST | `/results/{resultSetId}/submit` | Submit immutable version |
| GET | `/validation/queue?status=&page=&size=` | Review queue |
| POST | `/validation/{resultSetId}/approve` | Approve submitted result |
| POST | `/validation/{resultSetId}/return` | Return with mandatory reason |
| POST | `/validation/{resultSetId}/reopen` | Privileged correction workflow |

The service owns both result values and validation decisions so approval can be atomic with result-state change. The reviewer capability is checked from signed identity claims and revalidated by the service policy.

### 4.8 Report service

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/reports` | Generate from approved result-set ID |
| GET | `/reports/{reportId}` | Report metadata/current version |
| GET | `/reports/{reportId}/versions/{version}` | Version metadata |
| GET | `/reports/{reportId}/versions/{version}/content` | Authorized PDF stream |
| POST | `/reports/{reportId}/versions/{version}/dispatch` | Record print/export/dispatch attempt |
| POST | `/reports/{reportId}/corrections` | Generate corrected version with reason |

Report generation is idempotent for the same approved result-set version and template version unless an explicit regeneration/correction operation is requested.


### 4.9 Additional UI-facing API contracts

These are contract requirements for the future API design; they do not create or implement endpoints in this documentation-only change. All routes are exposed through Gateway. Owning capabilities enforce authorization, validation, audit and idempotency.

| Method | Gateway endpoint | Owner | Contract / behavior |
|---|---|---|---|
| GET | /api/v1/patients/{patientId}/history?from=&to=&cursor=&limit= | History BFF | Cursor-paginated timeline with source IDs, event times and projection freshness |
| GET | /api/v1/analytics/summary?from=&to=&groupBy= | Analytics read model | Permission-filtered operational/financial summaries with as-of timestamp |
| GET | /api/v1/search?query=&types=&cursor=&limit= | Search BFF | Authorized cross-capability search; each hit identifies entity type, ID and source version |
| GET | /api/v1/notifications?status=&cursor=&limit= | Notification read model | User-scoped critical/workflow notifications with minimum necessary display data |
| POST | /api/v1/notifications/{notificationId}/acknowledgements | Notification capability | Idempotent acknowledgement; does not alter or suppress the underlying clinical alert |
| GET | /api/v1/alerts?severity=&status=&cursor=&limit= | Results/Notification | Critical-result and operational alert queue; access audited |
| POST | /api/v1/alerts/{alertId}/acknowledgements | Results/Notification | Actor, time and acknowledgement note; cannot suppress required escalation |
| POST | /api/v1/samples/{sampleId}/labels/reprints | Lab Operations | Requires reason and idempotency key; records actor, time, count and label version |
| GET | /api/v1/samples/{sampleId}/labels | Lab Operations | Current authorized label payload/version |
| GET | /api/v1/results/{resultSetId}/critical-values | Results | Server-classified critical parameters and notification state |
| GET | /api/v1/notifications/{notificationId} | Notification capability | Authorized detail view; opening PHI-bearing notifications is audited |

History/search/analytics are projections, not alternate owners of source records. Responses should expose asOf, projectionLagSeconds where measurable, nextCursor and partial-source status. Stale/unavailable projections must be identified as such. Each operation requires a documented request/response schema, error model and authorization rule before backend implementation.


## 5. Domain model and service-owned persistence

### 5.4 Migration design and scope (documentation only)

This LLD defines the future migration ownership and conventions; it does **not** include executable SQL, Flyway files, database creation, or backend implementation. No migration is to be applied as part of this architecture-documentation task.

When backend implementation is separately approved:
- Each service owns its own Flyway migration directory and schema-history table; migration credentials are limited to that service's database.
- Use ordered, immutable, forward-only versioned migrations (for example, V1__baseline.sql) and review each migration with the owning service.
- Keep service-specific DDL and seed/reference data with that service; never create one shared-schema migration spanning multiple services.
- Use BIGINT integer paise for monetary amounts, UUID identifiers and timestamptz UTC timestamps, consistent with this LLD.
- Add constraints/indexes that enforce documented invariants; avoid cross-service foreign keys.
- Test migrations against an empty database and the immediately preceding released schema. Back up before production migration and document rollback as restore/forward-fix rather than editing an applied migration.
- Treat any earlier single-schema SQL draft or decimal-currency draft as non-authoritative; do not apply it. Reconcile its entities and types against service ownership and integer-paise rules before any future migration is authored.


### 5.4 Migration design and scope (documentation only)

This LLD defines the future migration ownership and conventions; it does **not** include executable SQL, Flyway files, database creation, or backend implementation. No migration is to be applied as part of this architecture-documentation task.

When backend implementation is separately approved:
- Each service owns its own Flyway migration directory and schema-history table; migration credentials are limited to that service's database.
- Use ordered, immutable, forward-only versioned migrations (for example, V1__baseline.sql) and review each migration with the owning service.
- Keep service-specific DDL and seed/reference data with that service; never create one shared-schema migration spanning multiple services.
- Use BIGINT integer paise for monetary amounts, UUID identifiers and timestamptz UTC timestamps, consistent with this LLD.
- Add constraints/indexes that enforce documented invariants; avoid cross-service foreign keys.
- Test migrations against an empty database and the immediately preceding released schema. Back up before production migration and document rollback as restore/forward-fix rather than editing an applied migration.
- Treat any earlier single-schema SQL draft or decimal-currency draft as non-authoritative; do not apply it. Reconcile its entities and types against service ownership and integer-paise rules before any future migration is authored.


### 5.1 Data ownership map

| Database | Tables/aggregates owned |
|---|---|
| `identity_db` | operator, role, capability, operator_role, refresh_session, login_attempt |
| `patient_db` | patient, patient_identifier, patient_merge, patient_audit_reference |
| `catalogue_db` | test_definition, test_version, test_parameter_version, reference_range_version, panel, panel_item |
| `order_db` | visit, lab_order, order_item, order_item_snapshot, order_saga_state |
| `billing_db` | invoice, invoice_line, payment, payment_reversal |
| `labops_db` | sample, sample_item, sample_event, recollection_link |
| `results_db` | result_set, result_value, validation_event, result_audit |
| `report_db` | report, report_version, report_dispatch, report_template_version, report_file_reference |
| `audit_db` | audit_event, audit_export_job |
| Every service DB | outbox_event, inbox_processed_message, schema history |

No database has foreign keys into another service database. Cross-service IDs are stored as opaque UUID references. A service validates external references through APIs/events and preserves relevant immutable snapshots.

### 5.2 Core entity definitions

| Entity | Owner | Important fields |
|---|---|---|
| Patient | Patient | patientId, patientCode, names, DOB, sex, mobile, email, address, active, timestamps |
| Visit | Order | visitId, patientId, visitNumber, visitDate, visitType, referral, notes, status |
| TestDefinition / Version | Catalogue | testId, code, name, version, pricePaise, specimen/container, method, effective dates |
| TestParameterVersion | Catalogue | parameterCode, label, datatype, unit, method, version |
| ReferenceRangeVersion | Catalogue | parameterCode, age/sex/profile bounds, low/high/text, unit, critical bounds, effective dates |
| LabOrder | Order | orderId, visitId, patientId snapshot reference, orderNumber, priority, status, totals |
| OrderItem | Order | orderItemId, testId, testVersionId, test snapshot, pricePaise, status |
| Invoice | Billing | invoiceId, orderId, invoiceNumber, totalPaise, paidPaise, balancePaise, status |
| Payment | Billing | paymentId, invoiceId, amountPaise, mode, reference, receivedAt, reversalOf |
| Sample | Lab Operations | sampleId, sampleNumber, orderId, patientId, status, priority, collectedAt, receivedAt |
| SampleItem | Lab Operations | sampleItemId, sampleId, orderItemId, specimenType, containerType |
| ResultSet | Results | resultSetId, sampleId, version, status, enteredBy, submittedAt |
| ResultValue | Results | parameterCode, label/value/unit/range snapshots, numericValue, flag, comment |
| ValidationEvent | Results | resultSetId, decision, reviewerId, note, decidedAt |
| ReportVersion | Report | reportId, version, resultSetId, templateVersion, contentHash, fileReference, correctionReason |
| AuditEvent | Audit | actorId, action, entityType, entityId, occurredAt, reason, correlationId, redacted change set |

### 5.3 Database conventions

- PostgreSQL database per service; separate DB user/credentials and schema migrations per service.
- Use UUID primary keys generated securely by the service.
- Use `timestamptz` in UTC.
- Use `BIGINT` integer paise for money.
- Use explicit status constraints and optimistic locking (`version` column) for mutable aggregates.
- Do not hard-delete clinical or financial records through normal APIs.
- Use indexes for patient code/mobile/name, visit patient/date, order status/date, sample queue status/priority, result queue status/submitted time, invoice number/order ID and report patient/date.
- Store report PDFs in managed local file storage; database stores an opaque file key, hash, size and media type.
- Use Flyway per service; migrations are forward-only in production. Backup before applying a release migration.

## 6. Event contracts and messaging

### 6.1 Standard event envelope

```json
{
  "eventId": "uuid",
  "eventType": "order.order.confirmed",
  "eventVersion": 1,
  "occurredAt": "2026-11-29T10:15:30Z",
  "producer": "order-service",
  "aggregateType": "LabOrder",
  "aggregateId": "uuid",
  "aggregateVersion": 3,
  "correlationId": "uuid",
  "causationId": "uuid",
  "actorId": "uuid",
  "payload": {}
}
```

Do not include unnecessary patient demographics, result values, credentials or full report content in event payloads. Use IDs plus the minimum immutable snapshot needed by consumers. Treat broker messages as at-least-once delivery.

### 6.2 Initial event catalogue

| Event | Producer | Consumers | Purpose |
|---|---|---|---|
| `patient.patient.registered.v1` | Patient | Order, Audit | Establish patient reference/projection |
| `patient.patient.updated.v1` | Patient | Order, Audit, Report | Update permitted display projections |
| `catalogue.test-version.published.v1` | Catalogue | Order, Audit | Notify new catalogue version |
| `order.visit.opened.v1` | Order | Audit | Visit lifecycle |
| `order.order.confirmed.v1` | Order | Billing, Lab Operations, Audit | Start downstream workflows |
| `order.order.cancelled.v1` | Order | Billing, Lab Operations, Audit | Trigger cancellation checks |
| `billing.invoice.issued.v1` | Billing | Order projection, Audit | Invoice status projection |
| `billing.payment.recorded.v1` | Billing | Audit | Payment audit/projection |
| `labops.sample.collected.v1` | Lab Operations | Results, Audit | Create result workspace eligibility |
| `labops.sample.received.v1` | Lab Operations | Results, Audit | Update work queues |
| `labops.sample.rejected.v1` | Lab Operations | Order, Audit | Rejection and recollection status |
| `results.result.submitted.v1` | Results | Report (optional prefetch), Audit | Review lifecycle |
| `results.result.approved.v1` | Results | Report, Audit | Permit report generation |
| `results.result.returned.v1` | Results | Lab Operations/read projections, Audit | Correction queue |
| `report.report.generated.v1` | Report | Patient history projection, Audit | Report availability |
| `report.report.dispatched.v1` | Report | Patient history projection, Audit | Dispatch history |
| `identity.session.security-event.v1` | Identity | Audit | Login/lock/security trail |

### 6.3 Outbox and inbox implementation

Each service that publishes events writes the business change and an `outbox_event` row in the same local database transaction. A background publisher claims pending rows, publishes to RabbitMQ with publisher confirms, then marks them published. A consumer inserts `eventId` into its `inbox_processed_message` table in the same transaction as its local projection/update. A unique constraint on `eventId` prevents duplicate processing.

Required outbox fields: event_id, event_type, aggregate_type, aggregate_id, aggregate_version, payload_json, occurred_at, published_at, attempt_count, last_error. Required inbox fields: event_id, consumer_name, processed_at.

Failed messages go to a dead-letter queue after bounded retries. Provide an operator-visible diagnostics view and a safe replay procedure; never silently discard a failed clinical workflow event.

## 7. Cross-service workflows (sagas)

A saga coordinates multiple local transactions. It does not make the workflow globally atomic. Every step must be retryable and have a defined failure/reconciliation path.

### 7.1 Confirm order → invoice → specimen work queue

1. UI submits order confirmation to Order service.
2. Order validates visit and test snapshots, commits order status and outbox event.
3. Billing consumes `order.order.confirmed.v1`; if auto-invoice is enabled, it creates one invoice using an idempotency key derived from order ID. Otherwise invoice is created through an explicit UI command.
4. Lab Operations consumes the same event and creates an order-work projection for eligible order items.
5. UI queries each service through Gateway or uses a composed read projection.
6. If Billing is unavailable, order remains confirmed; a pending billing status is visible and the event retries. Do not roll back a confirmed order because a downstream service is temporarily offline.

### 7.2 Sample → result workspace

1. Lab Operations commits sample/items and `labops.sample.collected.v1`.
2. Results consumes the event and creates/updates a result-workspace projection keyed by sample ID.
3. Result entry API validates the sample eligibility against the local projection and current sample status snapshot.
4. If the event is delayed, Results may synchronously verify sample status through Lab Operations before accepting first write.
5. Duplicate event delivery is ignored through the inbox table.

### 7.3 Result approval → report

1. Results validates completeness and reviewer capability.
2. Results commits immutable approved result-set version and validation event, then publishes `results.result.approved.v1`.
3. Report consumes approval event and marks report generation eligible.
4. UI or configured auto-generation policy calls Report service with the exact resultSetId and template version.
5. Report fetches immutable result snapshot through a secured Results API, plus patient/order display snapshots through APIs/projections.
6. Report stores immutable version metadata and PDF file; then publishes `report.report.generated.v1`.
7. Dispatch is a separate command and event.

If PDF rendering/storage fails, the result remains approved and the report remains not generated. Retry report generation safely using the same result-set/template version.

### 7.4 Cancellation and compensation

- Order cancellation is rejected once specimen processing or a financial/clinical irreversible step has occurred unless a privileged workflow explicitly handles it.
- If an invoice exists, Billing must void/refund according to payment state; Order does not directly edit Billing.
- If a sample has been collected, Lab Operations records cancellation/rejection disposition; it does not delete the sample.
- Compensation is a new business action with audit history, not deletion of prior events.

## 8. State machines and invariants

### 8.1 Order

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> confirmed
  draft --> cancelled
  confirmed --> in_progress
  confirmed --> cancelled
  in_progress --> completed
  in_progress --> cancelled: privileged disposition only
```

### 8.2 Specimen

```mermaid
stateDiagram-v2
  [*] --> collected
  collected --> received
  received --> processing
  processing --> results_entered
  results_entered --> awaiting_validation
  awaiting_validation --> validated
  awaiting_validation --> results_entered: returned for correction
  collected --> rejected
  received --> rejected
  processing --> rejected
  rejected --> [*]
```

Recollection creates a new sample ID linked to the rejected sample. It never reuses the old sample ID.

### 8.3 Result set

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted
  submitted --> approved
  submitted --> returned
  returned --> draft
  approved --> superseded: authorised correction
```

Submitted values are frozen. Approval is immutable. A post-approval correction creates a new result-set version and requires a reason and privileged authorization.

### 8.4 Invoice and report

- Invoice: unpaid → partial → paid; void/refund is a controlled, audited operation.
- Payments are append-only. Reversal/refund references the original payment.
- Report version is immutable and tied to the exact approved result-set version.
- Dispatch attempts are append-only; a failed attempt does not invalidate the generated report.

## 9. Transaction boundaries and consistency

### 9.1 Local transactions

Each service owns ACID transactions only within its database. Example Result approval transaction:
1. Load result set with optimistic lock.
2. Verify state is submitted and required values are complete.
3. Verify reviewer capability and required reason/policy.
4. Insert validation event.
5. Mark result set approved and immutable.
6. Insert outbox event `results.result.approved.v1`.
7. Commit.

### 9.2 Consistency strategy

| Data/use case | Consistency |
|---|---|
| Patient registration/update | Strong within Patient DB |
| Order creation and test/price snapshot | Strong within Order DB; Catalogue API validation before commit |
| Invoice/payment arithmetic | Strong within Billing DB |
| Sample transition/event | Strong within Lab Operations DB |
| Result save/submit/approve | Strong within Results DB |
| Report version and file reference | Strong within Report DB plus verified file operation |
| Cross-service status/history | Eventual via projections |
| Permission decision | Signed token claims + service-side capability policy |

Do not promise cross-service atomicity. UI must represent pending, failed/retrying and completed downstream states distinctly.

### 9.3 Idempotency and concurrency

- Require idempotency keys for create/confirm/payment/collection/report-generation commands.
- Store key, request hash, response reference and expiry in the owning service DB.
- Reusing a key with a different request body returns `IDEMPOTENCY_KEY_REUSE`.
- Use aggregate version numbers and HTTP `ETag/If-Match` or explicit expectedVersion for concurrent updates.
- Consumers must be idempotent by event ID and aggregate version.

## 10. Security and privacy

### 10.1 Required audit coverage for sensitive reads and exports

Audit at minimum: patient detail/history reads; patient searches (record query category/count rather than raw free text by default); report preview/content reads; report print/download/export; bulk history/analytics exports; critical-result views and acknowledgements; identity/key administration; and backup/restore. Audit search/export itself is privileged and audited.

Each event records actor, capability, action, entity/version ID, timestamp, outcome, reason/purpose where required, correlation/request ID, source workstation and a redacted change summary. Never place credentials, full patient demographics, result values or report bodies in audit payloads. For protected reads/exports, audit persistence failure must follow a documented fail-closed or durable-queue policy; it must not silently bypass audit.

### 10.2 Offline identity signing-key recovery

- Keep the signing private key out of source control, container images, logs and ordinary application configuration. Protect the active key using OS-level secret storage and restrictive service-account permissions.
- Maintain an encrypted offline recovery copy under dual control. A non-secret manifest records key ID, algorithm, lifecycle dates and public-key fingerprint only.
- Document a recovery ceremony: suspend token issuance; verify two authorized custodians; restore key material to a clean host; verify fingerprint/key ID; restore verification configuration; rotate/revoke affected sessions as policy requires; test login and token validation; and record the operation in audit.
- Support planned key rotation with an overlap period for public-key verification. If key material is lost or compromised, fail closed and use the documented recovery/rotation process; do not silently generate a replacement key.
- Define recovery media custody, lost-key and compromised-key procedures, and administrator succession before go-live.


- Gateway terminates TLS; local deployment uses a locally trusted certificate or secure localhost binding. Do not expose service ports to the LAN by default.
- All service endpoints require authenticated service/user identity. Internal service credentials are separate from user access tokens.
- Use role/capability authorization at the service owning the operation; hiding a button is not authorization.
- Suggested capabilities: PATIENT_READ/WRITE/MERGE, ORDER_CREATE/CONFIRM/CANCEL, BILLING_ISSUE/PAY/REFUND, SAMPLE_COLLECT/RECEIVE/REJECT, RESULT_ENTER/SUBMIT, RESULT_REVIEW/APPROVE/REOPEN, REPORT_GENERATE/DISPATCH, CATALOGUE_ADMIN, USER_ADMIN, BACKUP_RESTORE.
- Keep access tokens short-lived; refresh sessions are revocable and stored securely.
- Encrypt backups and protect database volumes and report directories with OS-level permissions. Decide on database-at-rest encryption based on deployment threat model.
- Minimize PHI in logs, events, metrics and traces. Use patient IDs only where necessary; do not include names, phone numbers, result values or report bodies in telemetry.
- Audit business actions in the owning service and publish a minimal audit event. Audit service stores append-only normalized records; it is not the only copy of source transaction history.
- Apply retention, export and deletion policy only after lab-owner/legal review.

## 11. Angular integration and migration

### 11.1 Frontend architecture boundary

The frontend is intentionally **not microservices-based**. Keep one Angular SPA, one routing/application shell, one shared design system and the existing feature pages. Do not split Registration, Billing, Results, Reports, etc. into separately deployed frontend applications or micro-frontends for this architecture. The microservice boundary exists behind the API Gateway in the backend only. Angular feature services are API clients/adapters, not independently deployed services.

### 11.2 Frontend structure

Keep Angular as a presentation client. Introduce a typed API client per capability:
- `PatientApiService`
- `CatalogueApiService`
- `OrderApiService`
- `BillingApiService`
- `LabOperationsApiService`
- `ResultsApiService`
- `ReportApiService`
- `IdentityApiService`

All clients use the Gateway base URL, attach access token and correlation ID, map the common response/error envelope, and handle 401/403/409/422 consistently. The Angular app must never connect directly to RabbitMQ or service databases.

### 11.3 Existing-to-target mapping

| Current code | Target |
|---|---|
| `LabWorkflowMockService` | Remove as system of record; replace with capability API clients |
| `PatientFlowService` | UI-only draft state plus Order API commands |
| `ResultEntryDataService` | Results API client |
| `ResultValidationDataService` | Results/Validation API client |
| `ReportsDataService` | Report API client |
| `PatientHistoryService` | Gateway BFF history projection |
| `UserSessionService` | Identity API + token/session adapter |
| localStorage workflow records | Service-owned PostgreSQL databases |
| static test arrays | Catalogue service |
| demo report constants | Explicit demo fixtures, disabled in production |

Keep localStorage only for non-sensitive UI preferences (e.g. theme) where appropriate. Do not store access tokens or clinical records in it; use secure cookie strategy or in-memory token handling appropriate to deployment.

## 12. Validation rules by capability

### Patient
- Require first/last name and validate DOB is not in the future.
- Normalize mobile numbers; duplicate check returns candidates and never silently merges.
- Patient merge is privileged, reasoned and audited.

### Catalogue and orders
- Only active/effective test versions can be ordered.
- Order stores immutable test name/code/version, specimen requirements, method and price snapshots.
- Discounts are server-calculated and authorization-controlled.
- Duplicate test items are rejected unless the catalogue explicitly permits repeats.

### Billing
- Use integer paise.
- Payment amount must be positive and not exceed balance unless explicit advance/credit policy is implemented.
- Reversal requires reason, actor and original payment reference.
- Invoice is never deleted after payment.

### Specimen
- Collection checklist and tube grouping must satisfy catalogue snapshots.
- Receipt requires valid collected state.
- Rejection requires reason.
- Recollection creates a new sample ID and link.

### Results and validation

### 12.1.1 Deterministic reference-interval selection and unsafe-value handling

The Results service is the authoritative classifier. The Angular UI may preview but must not calculate or persist clinical flags.

**Inputs required:** parameter code/datatype, locale-independent numeric input, unit, specimen, method, patient date of birth, the explicitly configured demographic profile used by the lab's range policy, collection timestamp, and the immutable catalogue parameter/range version captured by the order. Calculate age at collection time. Never infer a sex-specific profile from a name or other unrelated field.

**Selection policy:**
1. Reject malformed values, NaN/infinity, overflow, unsupported notation and values exceeding configured precision/scale. Preserve raw input for audit; never coerce invalid input to zero.
2. Resolve parameter and expected unit from the order snapshot. Unit conversion is permitted only through an explicitly configured, dimensionally valid conversion; otherwise return UNIT_MISMATCH.
3. Consider only range versions effective at collection time and matching parameter, specimen, method and configured profile. A missing required dimension is not a wildcard.
4. Match age using explicit age units and a closed-open interval (lower inclusive, upper exclusive). Do not approximate age bands.
5. Apply deterministic precedence: exact specimen + method + profile + narrowest age band; then exact specimen + method + explicitly profile-neutral + narrowest age band; then a broader fallback only when the lab has explicitly enabled it for that parameter. An equal-precedence tie or overlapping ambiguous configuration is an error, not first-row-wins.
6. Apply configured inclusive/exclusive low/high boundaries. Evaluate critical thresholds independently from ordinary low/high limits. Persist the selected range version, unit, bounds, boundary policy and resulting classification with the result.
7. If no unique applicable range exists, classify as UNAVAILABLE and return REFERENCE_RANGE_NOT_CONFIGURED. Do not mark Normal. Approval/report release is blocked when the parameter's lab-approved policy requires a range; otherwise the report must visibly state that no applicable range was configured.
8. Invalid numeric values are rejected with field-level errors. Ambiguous range configuration fails closed with REFERENCE_RANGE_CONFIGURATION_ERROR.

Allowed classifications: LOW, NORMAL, HIGH, CRITICAL_LOW, CRITICAL_HIGH, UNAVAILABLE and NOT_APPLICABLE. NOT_APPLICABLE is allowed only for a parameter explicitly configured as qualitative or interval-exempt. Critical notifications are generated from server-side classification and do not replace reviewer approval.

Persist raw and normalized value, unit, parameter/test version, collection timestamp, profile inputs used, selected range version or unavailable reason, classification, actor/time and any override reason. An override creates a new result version and audit event; it never edits an approved result in place.

Range changes require lab-authority approval, effective dates, method/specimen/unit scope and second-person review. Demo ranges must be marked non-clinical and cannot be promoted automatically. This design defines selection behavior, not universal clinical thresholds; the laboratory must validate its own method-specific ranges before use.

- Parameter datatype, unit, method and reference range are versioned and snapshotted.
- Never infer missing unit/range; show unavailable and block misleading report output per lab policy.
- Critical thresholds are configured and approved by lab authority; never hardcode universal clinical thresholds.
- Submit requires completeness; approval requires reviewer capability.
- Approved result sets are immutable.

### Reports
- Generate only from an approved result-set version.
- Preserve template version, content hash, generator identity and source result version.
- Print/export is not equivalent to patient dispatch.
- Correction requires a new version and mandatory reason.

## 13. Observability and operations

### 13.1 Provisional sizing and release measurements

For a single lab handling approximately 10 patients/day, 4 vCPU, 8 GB RAM and 100 GB usable SSD may be used as a provisional planning hypothesis only; report and backup storage are additional and must be sized from retention and PDF volume. It is not a capacity guarantee. Benchmark the complete stack on minimum supported hardware with representative synthetic data. Record p50/p95/p99 latency, CPU/RAM, disk growth, queue lag and report-generation duration; agree acceptance thresholds with the lab owner before release.

Monitor disk free space, database growth, backup age, oldest unpublished outbox event, queue/DLQ depth and failed backup jobs.

### 13.2 Recovery objectives and drill evidence

RPO/RTO require explicit lab-owner approval. Suggested planning values for discussion only are RPO ≤ 24 hours with verified daily backups and RTO ≤ 4 hours for a single-workstation restore. These are not guarantees until demonstrated.

A restore drill must use an isolated environment and cover every service database, report files, configuration and identity-key recovery. Verify cross-record/file references and hashes. Retain drill date, host profile, backup manifest, elapsed recovery time, measured data loss, defects and owner sign-off. Repeat after material schema, storage, key-management or deployment changes.


- Propagate `traceparent`, `correlationId`, `causationId` and request ID across REST and event messages.
- Emit structured logs with service name, version, severity, correlation ID and redacted error context.
- Metrics: request latency/error rate, DB pool health, queue depth, oldest outbox age, consumer retry/DLQ count, report generation duration, backup result and disk free space.
- Provide local health endpoints: liveness and readiness per service; Gateway aggregates readiness without making every downstream outage fatal to unrelated functions.
- Add a local support bundle with redacted logs, service versions, migration versions and queue health. Never include report PDFs or patient demographics by default.
- Monitor disk space and database backup age; surface actionable warnings in Settings.

## 14. Offline deployment

### 14.1 Initial topology

Run services on one on-premise workstation or dedicated small lab server using Docker Compose:
- Angular static web app served by Gateway or a local web server.
- API Gateway.
- Identity, Patient, Catalogue, Order, Billing, Lab Operations, Results, Report and Audit services.
- RabbitMQ.
- PostgreSQL instance with separate databases/users per service (or separate PostgreSQL instances if isolation requirements demand it).
- Local report/backup volume.

The stack must start and operate without internet. Container images, OS packages, database migrations and frontend assets are bundled/provisioned before deployment. No external identity provider, cloud telemetry or remote license check may be required for core workflow.

### 14.2 Scale-out path

If multiple lab workstations are required, keep backend services and databases on the on-premise server and allow authenticated LAN access through Gateway only. Do not expose PostgreSQL or RabbitMQ to client workstations. Kubernetes can be considered only when deployment scale/operations justify it.

### 14.3 Backup and restore

- Use PostgreSQL native backup tools with a coordinated service-level backup manifest; include database dumps, report files, configuration and encryption key recovery instructions.
- Verify checksums and restore into an isolated test environment.
- Ensure report file references resolve after restore.
- A restore procedure must stop writes, restore all service DBs and files to a consistent backup point, run integrity checks, then restart services.
- Define and test RPO/RTO with the lab owner; do not claim unmeasured guarantees.

## 15. Testing strategy

### Unit
- Domain policies, state transitions, price/payment arithmetic, reference-range selection and report versioning.
- Service use cases with repository fakes.
- Event serialization/schema compatibility and idempotency handlers.

### Service integration
- Each service against its own PostgreSQL test container and Flyway migrations.
- Outbox publishing, inbox deduplication, retry and dead-letter behavior.
- Authorization and API contract tests.
- File storage/report hash tests.

### Contract
- OpenAPI compatibility tests between Angular/Gateway and services.
- Event schema compatibility tests; additive evolution preferred.
- Consumer-driven tests for every event producer/consumer pair.

### End-to-end
- Registration → visit → order → invoice/payment → sample collection/receipt → result entry → validation → report → dispatch → history.
- Downstream service unavailable during order confirmation/payment/report generation.
- Duplicate HTTP retries and duplicate broker messages.
- Broker restart, delayed event and dead-letter replay.
- App/server restart and offline network operation.
- Backup/restore of all service databases and report files.

Use synthetic data only in CI and screenshots. Keep the existing Playwright lifecycle as a UI regression contract, then add backend integration/E2E suites.

## 16. Implementation sequence

> This sequence describes future backend work only. It is not part of the current documentation change. No backend service, database, migration, API or deployment artifact is being implemented or created by this update.


1. **Architecture foundation:** confirm service boundaries, API/event schemas, local deployment model and security model.
2. **Platform:** create repository build structure, shared contract conventions, Gateway, Identity, PostgreSQL, RabbitMQ, Flyway and local Docker Compose.
3. **Patient + Catalogue:** implement registration/search and versioned test catalogue; replace those UI mock calls.
4. **Order:** implement visits/order snapshots and order confirmation; add outbox/inbox.
5. **Billing:** implement invoice/payment ledger, idempotency and reversal.
6. **Lab Operations:** implement collection, sample lifecycle, events and queues.
7. **Results & Validation:** implement result versioning, review permissions and immutable approval.
8. **Report:** implement approved-result snapshot, PDF storage, versioning and dispatch.
9. **Read projections:** implement patient history and analytics projections; reconcile event lag and rebuild projections.
10. **Hardening:** audit, backup/restore, observability, offline installer, security review and recovery drills.
11. **Cutover:** migrate synthetic/demo data only as appropriate; remove mock workflow persistence from production build.

Do not start by splitting every screen into a service. Build one vertical slice at a time and keep each service independently testable/deployable.

## 17. Definition of done

> The following are future implementation acceptance criteria, not claims about the current repository state.


- Every service owns its database and migrations; no cross-service database access exists.
- UI communicates only through Gateway/BFF.
- Every cross-service event uses outbox/inbox and idempotent consumers.
- No workflow relies on a distributed transaction.
- Service APIs enforce validation and authorization at the owning boundary.
- Result approval and report versions are immutable and auditable.
- Core workflow works with internet disconnected.
- Service failure/retry states are visible and recoverable.
- Backup/restore includes every service database and report files and has passed a restore drill.
- Existing Angular workflow is retained unless a separately approved UX change is required.
