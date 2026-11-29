# MedPath LIS — Low-Level Design (LLD)

> **Document status:** Proposed implementation design  
> **Parent:** [High-Level Design](./HLD.md)  
> **Baseline:** `feature/nov-26` source audit

## 1. Scope and implementation boundary

This LLD translates the HLD into concrete modules, TypeScript contracts, SQLite tables, use cases, state transitions, IPC messages, validation rules and test scenarios.

### 1.1 Facts from the current codebase

The current Angular application already has routes and screens for:

- `/dashboard/registration`, `test-order`, `review-order`, `billing/new`, `billing`, `collection`, `tracking`, `results`, `results/:sampleId`, `validation`, `reports`, `report-preview`, `history`, `analytics` and `settings`.
- `PatientFlowService` owns the in-progress patient/order flow and a local session draft.
- `LabWorkflowMockService` exposes visit, order, invoice, sample, result and report records and methods including `createVisit`, `createOrder`, `recordInvoice`, `addPayment`, `createSample`, `updateSampleStatus`, `saveResults`, `submitResults`, `reviewResults`, `generateReport` and `dispatchReport`.
- `PatientHistoryService` and `ReportsDataService` derive screen data by joining workflow records.
- `ResultValidationDataService` delegates validation actions to the mock workflow service.
- The mock repository uses `localStorage`; it is demo persistence and must be replaced for production.

The proposed design preserves the existing page/service boundaries where useful, but replaces the mock implementation with application use cases and SQLite-backed repositories.

## 2. Proposed source layout

```text
src/
  app/
    core/
      auth/                 # local session, capabilities, lock/timeout
      ipc/                  # typed renderer-side IPC client only
      theme/                # existing theme and palette preferences
      error/                # typed application errors and mapping
    features/
      patients/
      visits/
      test-catalogue/
      orders/
      billing/
      specimens/
      results/
      validation/
      reports/
      history/
      analytics/
      settings/
    shared/
      components/
      models/               # transport/view types; no SQL row models
  desktop/
    main/
      main.ts               # BrowserWindow and app lifecycle
      security/             # CSP, window restrictions, permission policy
      ipc/                  # validated handlers
      database/
        connection.ts
        migrations/
        repositories/
        transaction-manager.ts
      services/
        backup.service.ts
        pdf.service.ts
        audit.service.ts
        auth.service.ts
      adapters/
        instrument/
        export/
    preload/
      index.ts              # narrow contextBridge API
      api.d.ts              # shared type declarations
  docs/
    architecture/
      HLD.md
      LLD.md
```

Keep Electron main-process code out of Angular bundles. Share only serializable DTO types between renderer and preload/main. Domain services in the main process must not import Angular.

## 3. Module and dependency rules

| Module | Owns | Depends on |
|---|---|---|
| Patients | Patient create/search/update/merge candidates | Patient repository, audit |
| Visits | Visit open/close and visit context | Patient repository, visit repository |
| Catalogue | Tests, panels, specimen requirements, TAT, price and reference profile versions | Catalogue repository |
| Orders | Order draft, confirmation, priority and order items | Patient, visit, catalogue |
| Billing | Invoice, discount, payment, receipt and void rules | Order, invoice/payment repositories |
| Specimens | Collection, container assignment, receipt, processing, rejection | Order, specimen repository |
| Results | Draft values, flags, comments and submission | Specimen, catalogue/reference range |
| Validation | Review queue, approve, return, reopen | Results, audit |
| Reports | Immutable report version, print/PDF and dispatch | Validated result, patient/visit/order |
| History | Read-only patient timeline | Query/read repositories |
| Analytics | Read-only operational/financial aggregates | Query/read repositories |
| Settings | Lab profile, operator capabilities, backup, print and UI preferences | Settings/auth/backup services |

Dependency direction is inward: features call application services; application services call domain policies and repository interfaces; infrastructure implements repositories. A feature must not import another feature's component or query its private state.

## 4. Domain model

### 4.1 Entity definitions

| Entity | Identifier | Important fields |
|---|---|---|
| Patient | `patientId` | patientCode, firstName, lastName, DOB, sex, mobile, email, address, createdAt, updatedAt, active |
| Visit | `visitId` | patientId, visitNumber, visitDate, visitType, referral, clinicalNotes, fastingStatus, status |
| TestDefinition | `testId` | code, name, category, active, specimen type, tube type, TAT, method |
| TestVersion | `testVersionId` | testId, version, pricePaise, effectiveFrom, effectiveTo |
| ReferenceRange | `rangeId` | testVersionId, parameterCode, sex/profile/age bounds, low/high/text range, unit, method |
| LabOrder | `orderId` | visitId, orderNumber, priority, status, subtotalPaise, discountPaise, totalPaise, createdAt |
| OrderItem | `orderItemId` | orderId, testId, testVersionId, pricePaise, status |
| Invoice | `invoiceId` | orderId, invoiceNumber, totalPaise, paidPaise, balancePaise, status, issuedAt |
| Payment | `paymentId` | invoiceId, amountPaise, mode, reference, receivedAt, receivedBy, reversalOfPaymentId |
| Sample | `sampleId` | sampleNumber, orderId, patientId, status, priority, collectedAt, receivedAt, collector, notes |
| SampleItem | `sampleItemId` | sampleId, orderItemId, specimenType, containerType |
| SampleEvent | `eventId` | sampleId, fromStatus, toStatus, reason, actorId, occurredAt |
| ResultSet | `resultSetId` | sampleId, version, status, enteredBy, enteredAt, submittedAt |
| ResultValue | `resultValueId` | resultSetId, orderItemId, parameterCode, labelSnapshot, valueText, numericValue, unitSnapshot, rangeSnapshot, flag, comment |
| ValidationEvent | `validationId` | resultSetId, decision, reviewerId, note, decidedAt |
| Report | `reportId` | sampleId, currentVersion, status, generatedAt |
| ReportVersion | `reportVersionId` | reportId, version, resultSetId, templateVersion, contentHash, generatedAt, generatedBy, supersedesVersionId, correctionReason |
| ReportDispatch | `dispatchId` | reportVersionId, channel, destination, dispatchedAt, dispatchedBy, status, failureReason |
| Operator | `operatorId` | username, displayName, role/capabilities, credential verifier reference, active |
| AuditEvent | `auditId` | actorId, action, entityType, entityId, occurredAt, reason, correlationId, changeSet |
| LabSettings | `settingKey` | value, updatedAt, updatedBy |

### 4.2 Relationship rules

- Patient has many visits; each visit belongs to exactly one patient.
- Each visit can have multiple orders. An order contains one or more order items.
- Each order item snapshots the test version and price used at order time.
- An invoice belongs to one order. An invoice has zero or more payments.
- A sample may group compatible order items sharing a specimen/container collection. Each order item must be traceable to its resulting sample item(s).
- A sample may have multiple result-set versions. Each result set contains parameter values.
- A result set may have multiple validation events. The current state is derived from the latest valid decision and explicit reopen/correction events.
- A report references the exact approved result-set version from which it was produced.
- A report can have multiple immutable versions and dispatch attempts.

## 5. SQLite schema

Use migration files named sequentially, e.g. `0001_initial.sql`, `0002_result_versions.sql`. The following is a logical starting schema; refine column lengths and indexes during implementation.

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE patient (
  patient_id TEXT PRIMARY KEY,
  patient_code TEXT NOT NULL UNIQUE,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  date_of_birth TEXT NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('male','female','other','unknown')),
  mobile TEXT,
  email TEXT,
  address TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_patient_name ON patient(last_name, first_name);
CREATE INDEX idx_patient_mobile ON patient(mobile);

CREATE TABLE visit (
  visit_id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patient(patient_id),
  visit_number TEXT NOT NULL UNIQUE,
  visit_date TEXT NOT NULL,
  visit_type TEXT NOT NULL CHECK (visit_type IN ('walk-in','appointment','home-visit')),
  ref_doctor TEXT,
  clinical_notes TEXT,
  fasting_status TEXT,
  status TEXT NOT NULL CHECK (status IN ('open','in-progress','completed','cancelled')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_visit_patient_date ON visit(patient_id, visit_date DESC);

CREATE TABLE test_definition (
  test_id TEXT PRIMARY KEY,
  test_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  specimen_type TEXT NOT NULL,
  container_type TEXT,
  tat_minutes INTEGER NOT NULL DEFAULT 0 CHECK (tat_minutes >= 0),
  method TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE test_version (
  test_version_id TEXT PRIMARY KEY,
  test_id TEXT NOT NULL REFERENCES test_definition(test_id),
  version INTEGER NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  UNIQUE(test_id, version)
);

CREATE TABLE lab_order (
  order_id TEXT PRIMARY KEY,
  visit_id TEXT NOT NULL REFERENCES visit(visit_id),
  order_number TEXT NOT NULL UNIQUE,
  priority TEXT NOT NULL CHECK (priority IN ('routine','urgent','stat')),
  status TEXT NOT NULL CHECK (status IN ('draft','confirmed','in-progress','completed','cancelled')),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  created_at TEXT NOT NULL,
  confirmed_at TEXT
);
CREATE INDEX idx_order_visit ON lab_order(visit_id, created_at DESC);

CREATE TABLE order_item (
  order_item_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES lab_order(order_id),
  test_id TEXT NOT NULL REFERENCES test_definition(test_id),
  test_version_id TEXT NOT NULL REFERENCES test_version(test_version_id),
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  status TEXT NOT NULL CHECK (status IN ('ordered','collected','processing','completed','cancelled')),
  UNIQUE(order_id, test_id)
);

CREATE TABLE invoice (
  invoice_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES lab_order(order_id),
  invoice_number TEXT NOT NULL UNIQUE,
  total_paise INTEGER NOT NULL CHECK (total_paise >= 0),
  paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
  balance_paise INTEGER NOT NULL CHECK (balance_paise >= 0),
  status TEXT NOT NULL CHECK (status IN ('unpaid','partial','paid','void')),
  issued_at TEXT NOT NULL,
  CHECK (paid_paise + balance_paise = total_paise)
);

CREATE TABLE payment (
  payment_id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoice(invoice_id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  mode TEXT NOT NULL CHECK (mode IN ('cash','upi','card','credit')),
  reference TEXT,
  received_at TEXT NOT NULL,
  received_by TEXT NOT NULL,
  reversal_of_payment_id TEXT REFERENCES payment(payment_id)
);
CREATE INDEX idx_payment_invoice ON payment(invoice_id, received_at);

CREATE TABLE sample (
  sample_id TEXT PRIMARY KEY,
  sample_number TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL REFERENCES lab_order(order_id),
  patient_id TEXT NOT NULL REFERENCES patient(patient_id),
  status TEXT NOT NULL CHECK (status IN ('collected','received','processing','results-entered','awaiting-validation','validated','rejected')),
  priority TEXT NOT NULL CHECK (priority IN ('routine','urgent','stat')),
  collected_at TEXT,
  received_at TEXT,
  collector_id TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_sample_queue ON sample(status, priority, collected_at);

CREATE TABLE sample_item (
  sample_item_id TEXT PRIMARY KEY,
  sample_id TEXT NOT NULL REFERENCES sample(sample_id),
  order_item_id TEXT NOT NULL REFERENCES order_item(order_item_id),
  specimen_type TEXT NOT NULL,
  container_type TEXT,
  UNIQUE(sample_id, order_item_id)
);

CREATE TABLE sample_event (
  event_id TEXT PRIMARY KEY,
  sample_id TEXT NOT NULL REFERENCES sample(sample_id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  reason TEXT,
  actor_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX idx_sample_event_sample ON sample_event(sample_id, occurred_at);

CREATE TABLE result_set (
  result_set_id TEXT PRIMARY KEY,
  sample_id TEXT NOT NULL REFERENCES sample(sample_id),
  version INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','submitted','approved','returned','superseded')),
  entered_by TEXT NOT NULL,
  entered_at TEXT NOT NULL,
  submitted_at TEXT,
  UNIQUE(sample_id, version)
);

CREATE TABLE result_value (
  result_value_id TEXT PRIMARY KEY,
  result_set_id TEXT NOT NULL REFERENCES result_set(result_set_id),
  order_item_id TEXT NOT NULL REFERENCES order_item(order_item_id),
  parameter_code TEXT NOT NULL,
  label_snapshot TEXT NOT NULL,
  value_text TEXT NOT NULL,
  numeric_value REAL,
  unit_snapshot TEXT NOT NULL,
  reference_snapshot TEXT NOT NULL,
  flag TEXT NOT NULL CHECK (flag IN ('normal','high','low','critical','unavailable')),
  comment TEXT,
  UNIQUE(result_set_id, order_item_id, parameter_code)
);

CREATE TABLE validation_event (
  validation_id TEXT PRIMARY KEY,
  result_set_id TEXT NOT NULL REFERENCES result_set(result_set_id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','returned','reopened')),
  reviewer_id TEXT NOT NULL,
  note TEXT,
  decided_at TEXT NOT NULL
);
CREATE INDEX idx_validation_result ON validation_event(result_set_id, decided_at);

CREATE TABLE report (
  report_id TEXT PRIMARY KEY,
  sample_id TEXT NOT NULL REFERENCES sample(sample_id),
  current_version INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('generated','dispatched','void')),
  created_at TEXT NOT NULL,
  UNIQUE(sample_id)
);

CREATE TABLE report_version (
  report_version_id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES report(report_id),
  version INTEGER NOT NULL,
  result_set_id TEXT NOT NULL REFERENCES result_set(result_set_id),
  template_version TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  generated_by TEXT NOT NULL,
  supersedes_version_id TEXT REFERENCES report_version(report_version_id),
  correction_reason TEXT,
  UNIQUE(report_id, version)
);

CREATE TABLE report_dispatch (
  dispatch_id TEXT PRIMARY KEY,
  report_version_id TEXT NOT NULL REFERENCES report_version(report_version_id),
  channel TEXT NOT NULL CHECK (channel IN ('print','pdf-export','email','portal','other')),
  destination TEXT,
  status TEXT NOT NULL CHECK (status IN ('queued','succeeded','failed')),
  dispatched_at TEXT,
  dispatched_by TEXT NOT NULL,
  failure_reason TEXT
);

CREATE TABLE audit_event (
  audit_id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  reason TEXT,
  correlation_id TEXT NOT NULL,
  change_set_json TEXT
);
CREATE INDEX idx_audit_entity ON audit_event(entity_type, entity_id, occurred_at);
CREATE INDEX idx_audit_time ON audit_event(occurred_at);
```

### 5.1 Schema implementation notes

- Add `reference_range`, `lab_operator`, `lab_settings`, `app_schema_version` and any print/template tables in subsequent migrations.
- A production schema should preserve the full test-parameter definition and reference-range version used for every result. Do not calculate old report ranges from the current catalogue.
- Use integer paise for all monetary arithmetic. Convert to rupees only at the UI boundary.
- Use UUID/ULID-style IDs generated by a cryptographically secure generator, not `Math.random()`.
- Avoid cascading deletes for clinical/financial records. Use restrictive foreign keys and explicit void/deactivate workflows.
- Consider SQLite triggers or repository-level invariants to prevent mutation of approved result values and report versions.
- SQLite `REAL` is shown only for a numeric clinical value; preserve the original text value and unit. Define decimal precision/rounding rules per analyte rather than assuming all analytes are integer-valued.

## 6. State machines

### 6.1 Specimen lifecycle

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
  rejected --> collected: recollection (new sample ID)
  validated --> [*]
```

Rules:
- Recollection creates a new sample ID and links it to the rejected sample using a `recollection_of_sample_id` relationship; do not overwrite the rejected specimen history.
- A sample cannot move backwards by direct status assignment. Only explicit correction/reopen use cases may create a permitted transition event.
- Every transition writes both the current status and an immutable `sample_event` in one transaction.

### 6.2 Result lifecycle

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> submitted
  submitted --> approved
  submitted --> returned
  returned --> draft
  approved --> superseded: authorised correction
  superseded --> [*]
```

Rules:
- Submitted values are frozen for review.
- Return requires a reviewer identity and reason.
- Approval requires a reviewer with the validation capability and a complete result set.
- Correction after approval creates a new result-set version; the approved set remains immutable.
- Critical-value notification/acknowledgement should be separately recorded if the lab adopts that workflow.

### 6.3 Invoice and payment lifecycle

- Invoice: `unpaid → partial → paid`; void only under a controlled rule and with no irreversible downstream dependency.
- Payment: append-only. A correction is a reversal/refund record referencing the original payment, not a destructive edit.
- Invoice totals must satisfy `paid_paise + balance_paise = total_paise` at every committed state.

### 6.4 Report lifecycle

- Report: `generated → dispatched`; a dispatch failure is represented by a failed dispatch attempt, not by deleting or reverting the report.
- Report versions are immutable and reference the exact approved result set.
- A correction creates a new version and records `supersedes_version_id` plus a mandatory correction reason.

## 7. Application use cases

Use cases execute in the Electron main process (or a trusted application service invoked there) and own transaction boundaries.

| Use case | Input | Transaction / side effects |
|---|---|---|
| RegisterPatient | demographics, duplicate-check context | Insert patient + audit |
| OpenVisit | patientId, visit context | Insert visit + audit |
| CreateOrder | visitId, testVersionIds, priority, discount | Validate active tests/prices; insert order/items + audit |
| IssueInvoice | orderId, payment intent | Insert invoice; optionally insert payment; update balance; audit |
| RecordPayment | invoiceId, amountPaise, mode, reference | Append payment; recompute invoice totals; audit |
| CollectSample | order item IDs, container groups, collector, checklist | Insert sample/items/events; update order item states; audit |
| ReceiveSample | sampleId, receiver | Validate transition; update sample and append event/audit |
| StartProcessing | sampleId, operator | Validate transition; append event/audit |
| SaveResultDraft | sampleId, result values, comments | Validate parameter definitions and ranges; insert/update draft; audit changes |
| SubmitResults | sampleId/resultSetId | Validate completeness; freeze submitted version; append event |
| ReviewResults | resultSetId, decision, note | Check reviewer capability; approve or return; insert validation event; audit |
| GenerateReport | approved resultSetId, template version | Snapshot report data; insert report/version; hash rendered content; audit |
| DispatchReport | reportVersionId, channel, destination | Create dispatch attempt; update report status on success; audit |
| BackupDatabase | destination, options | Consistent SQLite backup; verify; audit |
| RestoreDatabase | backup reference, confirmation | Pre-restore backup, integrity check, restore and audit |

## 8. IPC contract

Expose named methods through a narrow preload bridge. Do not expose `ipcRenderer`, `send(channel, payload)` or arbitrary filesystem APIs directly.

Example shared interface:

```ts
type Result<T> =
  | { ok: true; data: T; correlationId: string }
  | { ok: false; error: { code: string; message: string; fieldErrors?: Record<string, string> }; correlationId: string };

interface MedPathDesktopApi {
  patients: {
    search(query: string, limit?: number): Promise<Result<PatientSummary[]>>;
    get(patientId: string): Promise<Result<PatientDetail>>;
    register(input: RegisterPatientInput): Promise<Result<PatientDetail>>;
  };
  orders: {
    create(input: CreateOrderInput): Promise<Result<OrderDetail>>;
    get(orderId: string): Promise<Result<OrderDetail>>;
  };
  billing: {
    issue(input: IssueInvoiceInput): Promise<Result<InvoiceDetail>>;
    recordPayment(input: RecordPaymentInput): Promise<Result<InvoiceDetail>>;
  };
  specimens: {
    collect(input: CollectSampleInput): Promise<Result<SampleDetail>>;
    transition(input: SampleTransitionInput): Promise<Result<SampleDetail>>;
    queue(filter: SampleQueueFilter): Promise<Result<Page<SampleQueueRow>>>;
  };
  results: {
    getWorkspace(sampleId: string): Promise<Result<ResultWorkspace>>;
    saveDraft(input: SaveResultDraftInput): Promise<Result<ResultSetDetail>>;
    submit(sampleId: string): Promise<Result<ResultSetDetail>>;
  };
  validation: {
    queue(filter: ValidationQueueFilter): Promise<Result<Page<ValidationQueueRow>>>;
    review(input: ReviewResultInput): Promise<Result<ValidationDecision>>;
  };
  reports: {
    generate(input: GenerateReportInput): Promise<Result<ReportVersionDetail>>;
    dispatch(input: DispatchReportInput): Promise<Result<ReportDispatchDetail>>;
    get(reportId: string): Promise<Result<ReportDetail>>;
  };
  system: {
    backup(): Promise<Result<BackupReceipt>>;
    getHealth(): Promise<Result<SystemHealth>>;
  };
}
```

All payloads are runtime-validated in the main process (e.g. Zod or an equivalent schema validator). Renderer-side TypeScript types improve developer experience but are not a security boundary.

### 8.1 IPC security rules

- Explicit allow-list of channel names.
- Validate sender frame and expected application origin.
- Validate every payload and cap string/array sizes.
- Enforce capability checks inside each handler.
- Never accept SQL, filesystem paths or executable content from the renderer.
- Use a fixed, application-managed export directory or a main-process save dialog that returns a safe opaque file reference.
- Return structured error codes; do not leak stack traces or SQL details to the UI.

## 9. Angular integration design

### 9.1 Keep components presentation-focused

The existing feature components should keep responsibility for form state, display state, routing and interaction. Replace direct mock-store calls with feature data services that call the typed desktop API.

Example:

```ts
@Injectable({ providedIn: 'root' })
export class PatientDataService {
  private readonly api = inject(DesktopApiService);

  search(query: string) {
    return from(this.api.patients.search(query));
  }

  register(input: RegisterPatientInput) {
    return from(this.api.patients.register(input));
  }
}
```

The example assumes a small `DesktopApiService` wrapper around the preload API. Map the discriminated `Result<T>` into typed success/error UI state. Avoid exposing database row models to components.

### 9.2 Migration mapping

| Current code | Target replacement |
|---|---|
| `LabWorkflowMockService` | Feature repositories/use cases behind IPC |
| `PatientFlowService` | UI draft state + server-authoritative order use cases |
| `ResultEntryDataService` | Result application service and result repository |
| `ResultValidationDataService` | Validation use-case adapter |
| `ReportsDataService` | Report query/generation/dispatch adapters |
| `PatientHistoryService` | Read-only patient timeline query service |
| `UserSessionService` | Local auth/session service; no hardcoded demo password |
| localStorage workflow records | SQLite transaction store |
| localStorage session | OS-protected session/credential strategy |
| Static test arrays | Versioned test catalogue tables |
| Demo report constants | Explicit demo seed data only, disabled in production |

Do not rewrite the screens all at once. Replace one service boundary at a time and keep the Playwright lifecycle test as a regression contract.

## 10. Validation and business rules

### 10.1 Patient

- First and last name are required; trim whitespace and normalize for search.
- Date of birth cannot be in the future. Age is derived from DOB for display; do not persist conflicting age and DOB as independent truth.
- Mobile is normalized to E.164 where possible; allow missing mobile if lab policy permits.
- Duplicate detection uses configurable matching signals (normalized mobile, name + DOB); do not silently merge patients.
- Patient merge is an audited, privileged operation with reference reassignment and rollback plan.

### 10.2 Test order

- Every selected test must be active and effective on the order date.
- Snapshot test version, unit price, specimen type and method at order time.
- Discount cannot be negative or exceed configured policy/authorisation threshold.
- Total is calculated server-side: `subtotal - discount`; UI totals are previews only.
- Duplicate test items in the same order are rejected unless catalogue explicitly allows repeat panels.

### 10.3 Billing

- Amounts use integer paise.
- Payment amount must be greater than zero and no greater than current balance.
- Payment mode must be one of the configured modes.
- Payment reversal requires reason, actor and reference to original payment.
- Invoice cannot be deleted after a payment; use void/refund workflow.

### 10.4 Specimen

- Specimen/container requirements derive from the versioned catalogue.
- Collection checklist must satisfy required items before marking collected.
- Receipt requires a valid collected sample.
- Rejection requires a reason and optional recollection instruction.
- Recollection creates a new sample linked to the original rejected sample.

### 10.5 Results and reference ranges

- Every parameter has a stable code, display label, datatype, unit, method and versioned reference range definition.
- Preserve the entered text and numeric interpretation separately where numeric parsing is valid.
- Do not infer a missing unit or reference range. Show “not configured”/“unavailable” and prevent misleading report output.
- Flag calculation must account for the correct age/sex/profile/method-specific range and explicit critical limits.
- Critical thresholds must be configured and approved by the lab; never hardcode universal clinical thresholds in UI components.
- Submitted result sets are immutable. Changes require return/reopen or a new version.

### 10.6 Validation and report

- Only a reviewer with the validation capability can approve.
- Approval requires all required parameters to be present and all blocking flags/required comments resolved according to lab policy.
- Report generation requires an approved result set.
- Store the template version, content hash, result-set version and generator identity.
- Printing or PDF export does not itself mean a report was dispatched to a patient/referrer.
- Dispatch destination and outcome must be recorded. Email/portal dispatch remains optional and disabled until configured.

## 11. Transaction boundaries

Every use case below is one database transaction unless explicitly described otherwise.

### 11.1 Confirm order and issue invoice

1. Load visit and selected active test versions.
2. Recalculate subtotal, discount and total in paise.
3. Insert order and order items.
4. Insert invoice.
5. If payment was received, insert payment and update invoice balance/status.
6. Append audit events.
7. Commit; return persisted order and invoice IDs.

If any insert or validation fails, rollback the complete operation.

### 11.2 Collect sample

1. Verify order and order-item eligibility.
2. Validate specimen grouping and checklist.
3. Insert sample and sample items.
4. Update linked order-item states.
5. Insert initial sample event.
6. Append audit event.
7. Commit.

### 11.3 Submit and approve results

- Draft save persists a new or updated draft result set and its values.
- Submit validates required parameters, changes status to submitted and records submission time in one transaction.
- Review locks the result set, verifies reviewer capability, writes validation event and changes result status in one transaction.
- A returned result is editable only through the returned workflow; an approved result is immutable.

### 11.4 Generate report

1. Load the approved result-set version and its snapshot values.
2. Resolve patient, visit, order, test, method, unit and reference-range snapshots.
3. Render deterministic report content from a versioned template.
4. Store report version metadata and content hash.
5. Persist generated PDF to an app-managed reports directory using a safe generated filename.
6. Commit metadata and audit. If file writing fails, do not mark the report generated; clean up partial output.
7. Provide print/export action separately.

## 12. Repository interfaces

Keep interfaces small and use-case-oriented.

```ts
interface PatientRepository {
  findById(id: string): Promise<Patient | null>;
  search(query: string, limit: number): Promise<PatientSummary[]>;
  insert(patient: Patient): Promise<void>;
  update(patient: Patient): Promise<void>;
}

interface OrderRepository {
  findById(id: string): Promise<OrderAggregate | null>;
  insert(order: OrderAggregate): Promise<void>;
  updateStatus(id: string, status: OrderStatus): Promise<void>;
}

interface ResultRepository {
  getCurrentForSample(sampleId: string): Promise<ResultSetAggregate | null>;
  saveDraft(result: ResultSetAggregate): Promise<void>;
  submit(resultSetId: string, submittedAt: string): Promise<void>;
  approve(resultSetId: string, reviewerId: string, note: string): Promise<void>;
  returnForCorrection(resultSetId: string, reviewerId: string, note: string): Promise<void>;
}

interface UnitOfWork {
  transaction<T>(work: () => Promise<T>): Promise<T>;
}
```

Repository methods should not independently open/commit nested transactions. The use case owns the unit-of-work boundary.

## 13. Error model

| Code | Meaning | UI response |
|---|---|---|
| `VALIDATION_ERROR` | Field or business validation failed | Show field-level errors |
| `NOT_FOUND` | Record does not exist | Refresh queue / show not found |
| `CONFLICT` | State changed or duplicate unique key | Refresh current record and explain |
| `INVALID_TRANSITION` | Requested workflow transition is not allowed | Keep current state and show reason |
| `FORBIDDEN` | Operator lacks capability | Show permission message; log denial |
| `STORAGE_UNAVAILABLE` | Database cannot be opened/written | Preserve form draft where safe; show recovery guidance |
| `BACKUP_FAILED` | Backup could not be completed/verified | Do not report success; retain prior backup |
| `REPORT_RENDER_FAILED` | PDF/report rendering failed | Keep result approved; report remains not generated |
| `INTERNAL_ERROR` | Unexpected failure | Show correlation ID; log redacted details |

## 14. Audit event catalogue

Minimum auditable actions:

- `PATIENT_CREATED`, `PATIENT_UPDATED`, `PATIENT_MERGED`, `PATIENT_DEACTIVATED`
- `VISIT_OPENED`, `VISIT_CLOSED`
- `ORDER_CREATED`, `ORDER_CONFIRMED`, `ORDER_CANCELLED`
- `INVOICE_ISSUED`, `PAYMENT_RECORDED`, `PAYMENT_REVERSED`, `INVOICE_VOIDED`
- `SAMPLE_COLLECTED`, `SAMPLE_RECEIVED`, `SAMPLE_PROCESSING_STARTED`, `SAMPLE_REJECTED`, `SAMPLE_RECOLLECTED`
- `RESULT_DRAFT_SAVED`, `RESULT_SUBMITTED`, `RESULT_RETURNED`, `RESULT_APPROVED`, `RESULT_REOPENED`
- `REPORT_GENERATED`, `REPORT_CORRECTED`, `REPORT_DISPATCH_ATTEMPTED`, `REPORT_DISPATCHED`
- `CATALOGUE_CHANGED`, `REFERENCE_RANGE_CHANGED`, `SETTINGS_CHANGED`
- `BACKUP_CREATED`, `BACKUP_RESTORED`, `LOGIN_SUCCEEDED`, `LOGIN_FAILED`, `SESSION_LOCKED`

Never store passwords, secret keys or full sensitive report contents in audit JSON.

## 15. Testing strategy

### 15.1 Unit tests

- Domain state transition tests, discount/payment arithmetic, reference-range selection and flag calculation.
- Use-case tests with in-memory/fake repositories.
- Repository tests against a temporary SQLite database.
- Migration tests from every supported schema version.
- IPC payload validation and permission tests.
- PDF content hash and report-version tests.

### 15.2 Integration tests

- Registration + visit + order in one transaction.
- Order + invoice + partial payment + subsequent payment.
- Sample grouping and rejection/recollection.
- Result draft → submit → return → correction → resubmit → approve.
- Report generation from the exact approved result version.
- Failed PDF write does not leave a generated report record.
- Backup and restore preserves records and foreign-key integrity.
- App restart preserves workflow state.

### 15.3 End-to-end tests

Keep the existing Playwright lifecycle as the acceptance baseline and run it against the desktop app or a test adapter backed by SQLite. Add:
- network disconnected during the complete lifecycle;
- crash/restart after each major committed transition;
- duplicate patient and duplicate order attempts;
- invalid state transition;
- unapproved report generation attempt;
- payment reversal and invoice void policy;
- backup restore on a clean profile;
- theme switch does not alter persisted domain values.

### 15.4 Test data

Use synthetic patient data only. Demo seeds must be explicitly marked and excluded from production installation by default. Never use real patient data in CI or screenshots.

## 16. Implementation sequence

1. Add typed domain DTOs, error model and use-case contracts without changing the UI.
2. Build Electron shell and secure preload bridge.
3. Add SQLite connection, migration runner, transaction manager and health checks.
4. Implement patient/visit/catalogue/order repositories and replace registration/order mock path.
5. Implement invoice/payment transactions.
6. Implement specimen collection/tracking.
7. Implement result entry and versioned reference ranges.
8. Implement validation permissions, immutable approval and audit events.
9. Implement report versioning, PDF rendering and dispatch history.
10. Replace patient-history and analytics mock joins with query/read services.
11. Implement backup/restore, installer, offline acceptance and recovery drills.
12. Remove demo localStorage persistence and demo credentials from production builds.

## 17. Definition of done

- No patient, clinical or billing record is stored in localStorage as the system of record.
- Every write is validated and committed through a use case and transaction.
- All important workflow state changes have audit events.
- Approved result sets and generated report versions are immutable.
- Test catalogue and reference ranges are versioned and snapshot into the order/result/report context.
- The renderer has no direct database, filesystem or unrestricted Node access.
- Core lifecycle and recovery tests pass with networking disabled.
- Backup/restore has been demonstrated on a clean machine/profile.
- Current Angular UI is retained unless a separately approved UX change is required.
