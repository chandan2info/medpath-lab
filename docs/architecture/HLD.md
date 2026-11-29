# MedPath LIS — High-Level Design (HLD)

> **Document status:** Proposed microservice target architecture, grounded in the current repository audit  
> **Repository:** `chandan2info/medpath-lab` · **Baseline branch:** `feature/nov-26`  
> **Audience:** Product owner, solution architect, engineering, QA and operations

## 1. Purpose and architecture decision

MedPath LIS is being designed as an offline-capable Laboratory Information System. The target backend uses **domain-oriented microservices**, with an Angular frontend, API Gateway/BFF, service-owned PostgreSQL databases and asynchronous domain events. **Only the backend/API is decomposed into microservices. The UI remains a single Angular SPA/application; its pages and feature areas are not microservices and will not be split into separately deployed micro-frontends.**

| Concern | Target decision |
|---|---|
| Frontend | Retain the existing Angular LIS experience and feature routes |
| Backend | Independently buildable/deployable Java + Spring Boot microservices |
| API edge | API Gateway / Backend-for-Frontend (BFF); UI calls only this entry point |
| Service boundaries | Identity, Patient, Catalogue, Order, Billing, Lab Operations, Results & Validation, Report, Audit |
| Synchronous communication | REST/JSON with versioned OpenAPI contracts |
| Asynchronous communication | RabbitMQ domain events with transactional outbox/inbox |
| Persistence | PostgreSQL database owned by each service; no shared schema or cross-service SQL |
| Deployment | Docker Compose on a local lab workstation or on-premise server; Kubernetes is not required for v1 |
| Offline operation | All core services, broker, databases, frontend assets and files run locally; internet is not required |
| Reports | Report service generates immutable PDF versions from approved result snapshots |
| Integrations | Instrument/export adapters are isolated and optional |

This supersedes the earlier modular-monolith + Electron + SQLite proposal. The implementation target is a local/on-premise microservice deployment, not an Electron application with a shared SQLite database.

## 2. Current-state assessment

The audited repository currently contains an Angular application with feature screens for registration, test ordering, review order, billing, sample collection, tracking, result entry, validation, reports, patient history, analytics and settings. `PatientFlowService`, `LabWorkflowMockService`, `PatientHistoryService`, `ReportsDataService` and `ResultValidationDataService` support the current UI workflow. The mock workflow store persists demo records in browser `localStorage`.

The current repository does **not** yet contain the target Spring Boot microservices, Gateway, RabbitMQ, service databases, production authentication or production audit pipeline. The checked-in package manifest audited for this design declares Angular 17.3.x; verify and upgrade the dependency baseline separately if Angular 20 is the intended target.

## 3. Goals and non-goals

### Goals
- Preserve the existing Angular UI and workflow while replacing mock persistence with service APIs.
- Keep patient, order, billing, specimen, result and report data consistent across service boundaries.
- Enforce authorization at the service that owns each operation.
- Keep clinical results and report versions immutable after approval/release.
- Run core workflows without internet access.
- Support a later multi-workstation LAN deployment without exposing databases or the broker to clients.
- Make each service independently testable, deployable and evolvable.

### Initial non-goals
- Public cloud SaaS or mandatory cloud identity.
- Multi-tenant hosting.
- Kubernetes for the first single-lab deployment.
- Full HIS/EMR, appointment management or automated interpretation.
- Direct integration with every analyser in the first release.

## 4. System context and logical architecture

```mermaid
flowchart TB
  Operator[Lab operator / reviewer]
  UI[Angular LIS]
  GW[API Gateway / BFF]
  subgraph Services[Domain microservices]
    IAM[Identity]
    PAT[Patient]
    CAT[Catalogue]
    ORD[Order and Visit]
    BILL[Billing]
    LAB[Lab Operations]
    RES[Results and Validation]
    REP[Report]
    AUD[Audit]
  end
  MQ[(RabbitMQ)]
  DB[(Separate PostgreSQL databases)]
  FS[(Local report and backup storage)]
  Operator --> UI --> GW
  GW --> IAM
  GW --> PAT
  GW --> CAT
  GW --> ORD
  GW --> BILL
  GW --> LAB
  GW --> RES
  GW --> REP
  PAT <--> MQ
  CAT <--> MQ
  ORD <--> MQ
  BILL <--> MQ
  LAB <--> MQ
  RES <--> MQ
  REP <--> MQ
  MQ --> AUD
  IAM --> DB
  PAT --> DB
  CAT --> DB
  ORD --> DB
  BILL --> DB
  LAB --> DB
  RES --> DB
  REP --> DB
  AUD --> DB
  REP --> FS
```

The shared database icon represents separate service-owned databases, not a shared database/schema. Each service has its own database user, migration stream and data ownership. The UI never connects directly to internal services, PostgreSQL or RabbitMQ.

### 4.1 Frontend/backend boundary

- **Frontend:** one Angular application containing the existing registration, order, billing, collection, tracking, results, validation, reports, history, analytics and settings features. It is built and deployed as one UI.
- **Backend:** independently buildable/deployable Spring Boot microservices behind the API Gateway.
- Angular calls only Gateway APIs. It does not call RabbitMQ, PostgreSQL or internal service endpoints directly.
- Keep shared UI components, theme tokens, routing and feature modules in the existing Angular codebase. No micro-frontend framework is required.

### 4.2 Service responsibilities

| Service | Responsibility | Owns |
|---|---|---|
| API Gateway / BFF | Routing, UI aggregation, auth enforcement at edge, correlation IDs | No clinical business records |
| Identity & Access | Local operator identity, roles, capabilities, sessions | Operators, roles, sessions |
| Patient | Registration, demographics, search, duplicate candidates, merge | Patient records |
| Catalogue | Test definitions, panels, parameter definitions, methods, prices and reference-range versions | Catalogue/master data |
| Order | Visits, order creation/confirmation, order items and catalogue snapshots | Visit and order records |
| Billing | Invoices, payments, reversals/refunds, receipts | Financial ledger |
| Lab Operations | Collection, sample labels, receipt, processing, rejection, recollection | Specimens and sample events |
| Results & Validation | Result drafts/versions, submission, review, approval, return/reopen | Results and validation decisions |
| Report | Immutable report versions, PDF rendering, print/export/dispatch | Report metadata, versions and file references |
| Audit | Append-only searchable audit events | Audit archive |

Visits are grouped with Order for v1. Split a Visit service only if encounter/scheduling functionality becomes a meaningful independent capability.

### 4.3 Communication rules

- REST/JSON for commands and queries requiring an immediate response.
- RabbitMQ for committed domain facts and cross-service projections.
- Transactional outbox in each producer; idempotent inbox in each consumer.
- At-least-once event delivery; consumers deduplicate by event ID.
- No distributed transactions or cross-service database joins.
- Cross-service workflows use sagas/process managers with explicit retries and compensating business actions.
- Gateway contains no domain rules; each service enforces its own invariants and permissions.

## 5. End-to-end workflow

```mermaid
flowchart TD
  A[Search / register patient] --> B[Open visit]
  B --> C[Select tests from Catalogue]
  C --> D[Create and confirm order]
  D --> E[Issue invoice and record payment]
  E --> F[Collect and label sample]
  F --> G[Receive and process sample]
  G --> H[Enter result draft]
  H --> I[Submit for validation]
  I --> J{Reviewer decision}
  J -->|Return| H
  J -->|Approve| K[Generate immutable report version]
  K --> L[Print / export / dispatch]
  L --> M[Patient history and analytics projections]
```

The workflow is not one distributed transaction. Each service commits its own state and publishes events through its outbox. Downstream work can be pending/retrying when a service or broker is temporarily unavailable. The UI must show those states and allow safe retry/reconciliation.

### 5.1 Core invariants
- An order contains at least one active test version and snapshots its price/specimen/method metadata.
- Payments are append-only; reversal/refund is a new linked record.
- A sample belongs to valid order items; recollection creates a new sample ID.
- Submitted result values are frozen; approval is immutable.
- A report can be generated only from an approved result-set version.
- A corrected report is a new version with a reason and a supersedes link.
- Report generation and dispatch are separate events.

## 6. Data architecture

- PostgreSQL is used for backend persistence, with a separate database and credentials per service.
- No foreign keys cross service boundaries. Store external UUID references and immutable snapshots where required.
- Flyway migrations are maintained independently by each service.
- Store money as integer paise, timestamps as UTC `timestamptz`, and identifiers as UUIDs.
- Use optimistic locking for mutable aggregates and idempotency keys for retryable commands.
- Store PDFs in a managed local filesystem volume; store file key, content hash, size and media type in Report DB.
- Keep patient/clinical/financial records out of browser localStorage. UI preferences such as theme may remain local.
- Patient history and analytics use event-driven read projections/BFF aggregation; they do not perform cross-service SQL joins.

## 7. Security, privacy and audit

### 7.1 Audit scope for sensitive reads and exports

Audit requirements include patient detail/history reads, report preview/content reads, print/download/export, bulk exports, critical-result views and acknowledgements, identity/key administration, and backup/restore. Record actor, capability, entity/version, time, outcome, purpose/reason where required, correlation ID and source workstation. Do not copy PHI or report/result content into audit payloads. Audit search/export is itself privileged and audited.


- Gateway is the only exposed application entry point. Internal service, PostgreSQL and RabbitMQ ports are not exposed to client workstations.
- Use Spring Security and signed access tokens; services enforce capability checks at their own boundaries.
- Suggested capabilities include patient read/write/merge, order create/confirm/cancel, billing issue/pay/refund, sample collect/receive/reject, result enter/submit/review/approve/reopen, report generate/dispatch, catalogue admin and user admin.
- Use local/offline identity; internet identity providers are not required.
- Protect service credentials, database volumes, report directories and encrypted backups with OS-level permissions.
- Minimize PHI in logs, events, metrics and traces. Do not log names, phone numbers, result values, credentials or full report content.
- The owning service records the business action and publishes a minimal audit event. Audit service stores an append-only searchable archive.
- Define retention/export policies with the lab owner and applicable legal/privacy requirements.

## 8. Reliability, offline deployment and recovery

### 8.4 Operational readiness decisions

For a single lab handling approximately 10 patients/day, 4 vCPU, 8 GB RAM and 100 GB usable SSD may be used only as a provisional sizing hypothesis; report and backup storage must be sized separately. Benchmark the complete offline stack with representative synthetic data on minimum supported hardware before approving a production configuration.

RPO/RTO must be agreed with the lab owner. Planning values for discussion only are RPO ≤ 24 hours with verified daily backups and RTO ≤ 4 hours for a single-workstation restore. These are not service guarantees until an isolated restore drill verifies every service database, report files, configuration and identity-key recovery, with integrity checks and recorded elapsed time/data loss.


### 8.1 Initial deployment
Run the stack locally using Docker Compose:
- Angular static assets and API Gateway.
- Identity, Patient, Catalogue, Order, Billing, Lab Operations, Results, Report and Audit services.
- RabbitMQ.
- PostgreSQL with separate service databases/users (or separate instances if isolation requires).
- Local report and backup volumes.

Bundle/pin container images and dependencies for installation. Core workflows must not require public internet, cloud telemetry, remote license validation or external identity services.

### 8.2 Multi-workstation path
For a future lab LAN deployment, host services and databases on an on-premise server and expose only Gateway to authenticated workstations. Never expose PostgreSQL or RabbitMQ to client PCs.

### 8.3 Backup and restore
Back up all service databases and report files to a consistent restore point. Include configuration and secure key-recovery instructions. Verify checksums and perform restore drills in an isolated environment. Define RPO/RTO with the lab owner; do not present untested targets as guarantees.

## 9. Non-functional requirements

| Quality | Design response |
|---|---|
| Offline availability | Entire core stack runs locally/on-premise without internet |
| Data integrity | Service-local ACID transactions, outbox/inbox, idempotency, state guards |
| Availability | Independent service health; unrelated capabilities should remain usable during a service outage |
| Performance | Indexed queues/search, pagination, bounded synchronous call chains |
| Security | Least privilege, service-owned authorization, protected secrets and PHI-minimized telemetry |
| Maintainability | Bounded contexts, versioned API/event contracts, independent migrations |
| Observability | Correlation IDs, structured local logs, queue/DLQ/outbox monitoring |
| Recovery | Coordinated multi-database and file backup/restore with tested drills |
| Portability | Versioned Docker Compose deployment and pinned images |

Numeric latency, throughput, RPO and RTO targets must be agreed and measured on supported lab hardware before release.

## 10. Migration roadmap

> This is a future implementation sequence, not authorization to build backend services, databases, migrations or deployment artifacts as part of this documentation update. The current task changes architecture documentation only.


| Phase | Deliverable | Exit criteria |
|---|---|---|
| 0 — Architecture baseline | Confirm boundaries, contracts, local deployment, security and data ownership | HLD/LLD approved |
| 1 — Platform foundation | Repo/build conventions, Gateway, Identity, PostgreSQL, RabbitMQ, Compose, CI | Local stack starts offline; health checks pass |
| 2 — Patient + Catalogue | APIs, migrations, tests, Angular API adapters | Registration/search/catalogue work without mock store |
| 3 — Order + Billing | Visit/order snapshots, invoice/payment ledger, outbox/inbox | Order-to-payment vertical slice passes |
| 4 — Lab Operations | Collection, tracking, rejection/recollection | Specimen lifecycle integration tests pass |
| 5 — Results & Validation | Versioned results, approval permissions, audit | Submit/return/approve lifecycle passes |
| 6 — Report | PDF, immutable versions, dispatch and history events | Approved result generates traceable report |
| 7 — Read models and hardening | History/analytics projections, backup/restore, observability, offline packaging | Full lifecycle and recovery drill pass |

## 11. Key decisions and open questions

| Decision | Recommendation | Owner confirmation |
|---|---|---|
| Backend language | Java + Spring Boot | Supported Java/Spring baseline |
| Database | PostgreSQL database per service | One instance with separate DBs vs isolated instances |
| Broker | RabbitMQ | Queue retention and dead-letter operations |
| Deployment | Docker Compose, local/on-premise | Single workstation now vs LAN server from day one |
| Authentication | Local identity service with roles/capabilities | Operator/reviewer identity and password policy |
| Report storage | Managed local file volume | Retention and encryption |
| Service boundaries | Use boundaries in this HLD/LLD | Confirm before implementation starts |

## 12. Acceptance criteria

- The complete registration-to-report lifecycle works with internet disconnected.
- UI calls only the Gateway; internal services own and validate their commands.
- Each service owns its database; no shared schema or cross-service SQL exists.
- Event publication uses outbox/inbox and consumers safely handle duplicates/retries.
- A downstream service outage does not silently lose a committed upstream operation.
- An unapproved result cannot generate a released report.
- Result approvals and report versions are immutable and auditable.
- Backup restores all service databases and report files to a consistent state.
- Patient/clinical/financial records are not persisted as the browser system of record.
- Existing Angular themes remain presentation-only and do not affect domain behavior or clinical data.
