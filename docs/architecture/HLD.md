# MedPath LIS — High-Level Design (HLD)

> **Document status:** Proposed target architecture, grounded in the current repository audit  
> **Repository:** `chandan2info/medpath-lab` · **Baseline branch:** `feature/nov-26`  
> **Audience:** Product owner, solution architect, engineering, QA and operations

## 1. Purpose

This document defines the target architecture for MedPath LIS, a single-lab, single-operator desktop Laboratory Information System (LIS). It describes system boundaries, major components, deployment topology, workflows, data ownership, security, operational qualities and the migration from the current Angular prototype to a durable offline-first application.

### 1.1 Architecture decision summary

| Concern | Proposed decision |
|---|---|
| User experience | Retain the existing Angular LIS experience and feature routes |
| Runtime | Desktop shell using Electron with a secured preload/IPC boundary |
| Local persistence | Embedded SQLite database; no server required for normal operation |
| Application shape | Modular monolith, single local installation and one active operator session |
| Domain boundary | Patient, visit, order, billing, specimen, results, validation, report and audit modules |
| Rendering | Angular renderer; business rules and database access stay outside the renderer |
| Reports | HTML report templates rendered to PDF/print through the desktop host |
| Offline operation | All core workflows execute locally; network is optional and not a runtime dependency |
| Future integration | Explicit adapters for instruments, messaging, export and optional remote sync; not required for v1 |

**Important:** Electron + SQLite is the recommended target, not an existing implementation. The current repository is an Angular web application using mock workflow services and browser storage. This document must not be read as evidence that the desktop host, SQLite database, production authentication or instrument interfaces already exist.

## 2. Current-state assessment

The repository audit of `feature/nov-26` found:

- Angular standalone components, lazy-loaded routes and an application shell with sidebar, topbar and router outlet.
- Feature screens for registration, test ordering, review order, billing, sample collection, tracking, result entry, validation, reports, patient history, analytics and settings.
- Shared domain types in `src/app/shared/models/lis.models.ts`.
- `PatientFlowService` for the active registration/order/billing flow.
- `LabWorkflowMockService` as the shared workflow store for visits, orders, invoices, samples, results and reports. It persists demo records in `localStorage` under `medpath.workflow.mock.v1`.
- Report and history adapters join workflow records for the UI. Result validation also delegates to the workflow mock store.
- Demo login/session state is stored in browser local storage. It is not production authentication.
- Playwright coverage exercises a synthetic lifecycle from registration through report dispatch and patient history.

### 2.1 Version and implementation note

The checked-in `package.json` declares Angular packages at **17.3.12** and Angular CLI/build tooling at **17.3.17**. Although the product roadmap may target Angular 20, the repository manifest inspected for this design is Angular 17.3.x. Confirm and upgrade the actual dependency baseline as a separate, tested change before implementation is described as Angular 20.

### 2.2 Current-state gaps

1. Browser local storage is not an appropriate system of record for clinical, billing or patient data.
2. Demo credentials and a local session blob do not provide production-grade authentication or authorization.
3. The repository has no production backend or relational database schema.
4. Mock workflow operations do not yet provide durable database transactions, concurrency controls or immutable audit history.
5. Test catalogue, reference ranges, pricing and sample metadata need managed, versioned master data.
6. Backup, restore, data retention, export and recovery procedures need explicit implementation and verification.
7. Instrument connectivity and external integrations are not evidenced by the current codebase.

## 3. Goals and non-goals

### 3.1 Goals

- Run the core laboratory workflow without internet access.
- Preserve the existing UI and domain workflow while replacing mock persistence behind stable service contracts.
- Keep patient, visit, order, invoice, sample, result and report records consistent.
- Prevent unreviewed or incomplete results from being released.
- Maintain traceability for edits, approvals, report generation, dispatch and financial transactions.
- Support predictable backup and restore for a single lab installation.
- Make the architecture testable, maintainable and ready for optional future integrations.

### 3.2 Non-goals for the initial release

- Multi-branch, multi-tenant or cloud-hosted SaaS operation.
- Concurrent multi-user access across multiple workstations.
- Full hospital information system, EMR or appointment platform.
- Automated instrument drivers for every analyser.
- Remote patient portal or cloud synchronization.
- Replacing the pathologist's clinical judgement with automated interpretation.

These may be future capabilities, but they should not complicate the first reliable offline release.

## 4. System context and boundaries

```mermaid
flowchart LR
  Operator[Lab operator / authorised reviewer]
  LIS[MedPath LIS desktop application]
  LocalDB[(Local encrypted SQLite database)]
  Files[(Local reports and backup files)]
  Printer[Local printer / PDF]
  Instrument[Lab analyser / instrument]
  External[Optional future integrations]

  Operator -->|Registration, billing, collection, results| LIS
  LIS <-->|Transactional read/write| LocalDB
  LIS -->|PDF, print, export| Files
  LIS -->|Print job| Printer
  Instrument -.->|Optional validated import adapter| LIS
  LIS -.->|Explicit opt-in integration| External
```

### 4.1 Trust boundaries

- **Renderer boundary:** Angular UI is not trusted to access the filesystem or database directly.
- **Desktop host boundary:** Electron main process exposes a narrow, allow-listed IPC API.
- **Persistence boundary:** Only repository/data-access modules may execute SQL.
- **External boundary:** Imported files and instrument messages are untrusted input and must be validated before persistence.
- **Operator boundary:** Authentication, session timeout and privileged result approval are enforced by application services, not only by hidden UI controls.

## 5. Target logical architecture

```mermaid
flowchart TB
  subgraph UI[Presentation layer — Angular]
    Shell[Application shell, navigation, theme]
    PatientUI[Registration and patient history]
    OrderUI[Test order and review]
    BillingUI[Billing and payments]
    LabUI[Collection and tracking]
    ResultUI[Result entry and validation]
    ReportUI[Reports and analytics]
    SettingsUI[Settings and master data]
  end

  subgraph APP[Application layer — use cases]
    PatientUC[Patient and visit use cases]
    OrderUC[Order lifecycle use cases]
    BillingUC[Invoice and payment use cases]
    SampleUC[Specimen lifecycle use cases]
    ResultUC[Result and validation use cases]
    ReportUC[Report generation and dispatch use cases]
    AuditUC[Audit and operator session use cases]
  end

  subgraph DOMAIN[Domain layer]
    Entities[Entities and value objects]
    Rules[Workflow state machines and clinical rules]
    Ports[Repository and integration interfaces]
  end

  subgraph INFRA[Infrastructure — Electron main process]
    IPC[Validated IPC handlers]
    Repos[SQLite repositories and transaction manager]
    DB[(SQLite)]
    PDF[PDF and print adapter]
    Backup[Backup and restore service]
    Adapters[Optional instrument / export adapters]
  end

  UI --> APP
  APP --> DOMAIN
  APP --> IPC
  IPC --> Repos
  Repos --> DB
  IPC --> PDF
  IPC --> Backup
  IPC --> Adapters
```

### 5.1 Layer responsibilities

| Layer | Responsibility | Must not do |
|---|---|---|
| Presentation | Route, display, form state, accessibility and user feedback | SQL, filesystem access or authoritative business rules |
| Application | Orchestrate use cases, validate commands, manage transactions and permissions | Own UI-specific state or CSS/theme rules |
| Domain | Entities, invariants, state transitions, calculations and clinical workflow rules | Depend on Angular, Electron or SQLite |
| Infrastructure | SQLite, file I/O, PDF, backup, IPC and external adapters | Decide clinical workflow policy independently |

Use a **modular monolith**, not microservices. A single local desktop installation does not benefit from distributed service complexity.

## 6. Functional modules

| Module | Main responsibilities | Primary records |
|---|---|---|
| Patient | Create, search, update and de-duplicate patient demographics | Patient |
| Visit | Open a new encounter and retain visit-specific demographics/referral context | Visit |
| Test catalogue | Maintain test definitions, specimen requirements, TAT, pricing and packages | Test, TestVersion, TestPackage |
| Order | Select tests, set priority, review and lock an order | LabOrder, OrderItem |
| Billing | Invoice, discounts, payments, balance and receipt | Invoice, InvoiceLine, Payment |
| Specimen | Collection checklist, tube grouping, receipt, processing, rejection and recollection | Sample, SpecimenContainer, SampleEvent |
| Result entry | Capture parameter values, units, flags, comments and draft state | ResultSet, ResultValue |
| Validation | Review, approve or return for correction with reviewer identity and note | ValidationEvent |
| Reports | Generate immutable report versions, print/export and dispatch tracking | Report, ReportVersion, ReportDispatch |
| Patient history | Reconstruct patient visits and link orders, invoices, samples, results and reports | Read model over domain records |
| Analytics | Operational and financial aggregates | Read models / SQL views |
| Settings | Lab identity, operator, theme, print settings, backup and master data | LabSettings, Operator, AuditEvent |

## 7. End-to-end workflow

```mermaid
flowchart TD
  A[Search or register patient] --> B[Open visit]
  B --> C[Select tests and priority]
  C --> D[Review and confirm order]
  D --> E[Create invoice]
  E --> F[Record payment or credit]
  F --> G[Collect and label specimen]
  G --> H[Receive specimen in lab]
  H --> I[Process specimen]
  I --> J[Enter and save result draft]
  J --> K[Submit for validation]
  K --> L{Reviewer decision}
  L -->|Return for correction| J
  L -->|Approve| M[Generate report version]
  M --> N[Print / export / dispatch]
  N --> O[Patient history and analytics]
```

### 7.1 Workflow invariants

- An order must contain at least one active test.
- A sample must reference an existing order item or a valid grouped set of order items.
- Result entry is allowed only for a sample in a result-eligible state.
- A result submitted for validation is not silently editable; correction requires a recorded return/reopen action.
- Only an authorised reviewer may approve a submitted result.
- A report may be generated only from an approved result set.
- A generated report version is immutable. Corrections create a new version with a reason and link to the superseded version.
- Dispatch is a separate event from generation and must be traceable.
- Payments are append-only transactions; deleting an invoice with payments is prohibited.
- Patient and clinical records are not hard-deleted through normal UI workflows. Use controlled correction/voiding with audit history.

## 8. Data architecture

### 8.1 Persistence choice

Use embedded SQLite as the local system of record. Enable foreign keys and WAL mode; use transactions for multi-record workflows. Keep the database in the operating system's application-data directory, not in the installation folder or browser storage.

Recommended baseline:

- SQLite with schema migrations and explicit repository interfaces.
- Database encryption at rest using a vetted SQLCipher distribution if required by the deployment threat model; assess packaging and licensing before adoption.
- OS-protected secret storage for encryption keys; never hardcode keys in source or store them beside the database.
- UTC timestamps stored in ISO-8601 form; render in the lab's configured timezone.
- Monetary values stored as integer paise (or a documented fixed-precision representation), never binary floating point.
- Versioned test definitions and reference ranges, preserving the version used when a result was recorded.

### 8.2 Core entity relationships

```mermaid
erDiagram
  PATIENT ||--o{ VISIT : has
  VISIT ||--o{ LAB_ORDER : creates
  LAB_ORDER ||--|{ ORDER_ITEM : contains
  TEST ||--o{ ORDER_ITEM : selected_as
  LAB_ORDER ||--o| INVOICE : billed_by
  INVOICE ||--o{ PAYMENT : receives
  ORDER_ITEM ||--o{ SAMPLE_ITEM : fulfilled_by
  SAMPLE ||--|{ SAMPLE_ITEM : contains
  SAMPLE ||--o{ SAMPLE_EVENT : records
  SAMPLE ||--o{ RESULT_SET : produces
  RESULT_SET ||--|{ RESULT_VALUE : contains
  RESULT_SET ||--o{ VALIDATION_EVENT : reviewed_by
  RESULT_SET ||--o{ REPORT : published_as
  REPORT ||--o{ REPORT_DISPATCH : dispatched_by
  PATIENT ||--o{ AUDIT_EVENT : subject_of
```

The LLD defines the proposed columns, constraints and indexes.

## 9. Security, privacy and audit

- Keep the renderer isolated: `contextIsolation: true`, `nodeIntegration: false`, sandbox enabled where compatible, restrictive Content Security Policy and a minimal preload bridge.
- IPC handlers validate payload shape, identifier format, size, allowed enum values and operator permissions.
- Do not expose arbitrary filesystem paths, SQL, shell execution or generic IPC channels to Angular.
- Replace demo login with local operator authentication and OS-backed secret handling. Enforce session lock/timeout and re-authentication for privileged actions.
- Use role/capability checks even in a single-user deployment: operator, reviewer/pathologist and administrator capabilities may be assigned to the same person but remain distinct actions.
- Maintain append-only audit events for create/update/void, result changes, review decisions, report versions, dispatch, payments, master-data changes, backup and restore.
- Audit records include actor, action, entity type/id, timestamp, reason, correlation ID and before/after snapshots or a safely redacted change set.
- Avoid logging patient names, phone numbers, report contents or credentials in diagnostic logs.
- Provide data export and deletion/retention controls only through documented, authorised workflows and applicable policy.

## 10. Reliability, backup and recovery

- Commit each business operation atomically.
- Use SQLite integrity checks and foreign-key checks during backup/restore verification.
- Use SQLite's online backup API or a safe checkpoint/copy process; do not copy a live database file naïvely.
- Create automatic daily backup plus a pre-migration backup. Retain configurable rolling generations.
- Allow encrypted backup to a user-selected external drive. Offline operation must not depend on a cloud account.
- Restore must be an explicit, confirmed operation, with pre-restore backup and post-restore integrity validation.
- Define recovery objectives with the lab owner. Proposed starting target: RPO no worse than one business day when daily backup is enabled; RTO target under 60 minutes for a single workstation. These are targets to validate, not measured guarantees.

## 11. Non-functional requirements

| Quality | Target / design response |
|---|---|
| Offline availability | All core workflows available with network disconnected |
| Data integrity | FK constraints, transactions, state guards, immutable audit and report versions |
| Performance | Patient search and work queues indexed; UI lists paginated/virtualized when needed |
| Usability | Keyboard-friendly workflows, clear queue states, recoverable validation errors |
| Accessibility | Semantic labels, focus management, keyboard navigation and sufficient contrast |
| Maintainability | Feature modules, use-case boundaries, repository interfaces and migration tests |
| Portability | Versioned installer and database migrations; backup/restore across supported OS versions |
| Observability | Rotating local logs with PII redaction and support bundle export |
| Security | Hardened Electron boundary, encrypted storage where selected, least privilege |
| Recovery | Verified backup, restore drill and schema migration rollback strategy |

Numeric performance thresholds should be baselined against realistic lab data before release. Suggested initial acceptance targets: patient lookup under 500 ms for 100k patients on supported hardware; normal save/transition under 1 second excluding PDF rendering.

## 12. Deployment topology

### 12.1 Initial deployment

- One workstation.
- One installed desktop application.
- One local SQLite database.
- Local report/PDF output and printer.
- User-controlled encrypted backup destination.
- No mandatory network connection.

### 12.2 Upgrade and migration

1. Close the application and create a verified backup.
2. Check current schema version.
3. Run ordered, transactional migrations.
4. Validate row counts, foreign keys and critical workflow records.
5. Start the application only if migration validation succeeds.
6. Preserve a recovery copy and write a migration audit event.

## 13. Migration roadmap

| Phase | Deliverable | Exit criteria |
|---|---|---|
| 0 — Baseline | Confirm Angular version, feature contracts, workflow invariants and data ownership | Approved architecture and dependency baseline |
| 1 — Desktop foundation | Electron shell, secure preload, IPC allow-list, packaging | Renderer cannot access Node/filesystem directly |
| 2 — Persistence | SQLite schema, migrations, repositories, transaction manager | Workflow persists after restart; migration and integrity tests pass |
| 3 — Domain use cases | Patient/visit/order/billing/specimen/result/validation/report commands | Existing E2E lifecycle passes against SQLite |
| 4 — Security and audit | Local operator auth, capability checks, audit, encryption decision | Security review and audit verification pass |
| 5 — Operations | PDF, backup/restore, diagnostics, installer/updater strategy | Restore drill and offline acceptance pass |
| 6 — Integrations | Instrument import/export and optional external adapters | Each integration independently validated and disabled by default |

## 14. Key architecture decisions and open questions

| Decision | Recommendation | Needs owner confirmation |
|---|---|---|
| Desktop host | Electron to reuse Angular and TypeScript skills | Supported OS targets |
| Database | SQLite local file | Encryption requirement and SQLCipher packaging |
| Deployment | Single workstation / single active operator | Whether future multi-PC access is required |
| Authentication | Local account + OS-protected secret | Operator vs pathologist identity model |
| Reference ranges | Versioned by test, method, age/sex/profile and effective date | Lab-approved source and governance |
| Report correction | Immutable version + supersedes link | Approval/signature policy |
| Backup | Daily local + external encrypted copy | Retention and backup destination |
| Integration | Optional adapters after core offline release | Instrument models and protocols |

## 15. Acceptance criteria

- The complete registration-to-dispatch lifecycle works with Wi-Fi/network disconnected.
- Closing and reopening the app preserves committed patient, order, invoice, sample, result, validation and report data.
- A failed multi-step save leaves no partial business transaction.
- An unapproved result cannot generate a released report.
- Every result edit and approval/return action is auditable.
- A report correction creates a new version and preserves the original.
- Backup can be restored on a clean installation and passes integrity checks.
- The Angular renderer has no direct database or unrestricted filesystem access.
- Existing visual themes remain presentation-only and do not affect domain behavior or persisted clinical data.
