# MedPath LIS --- Local-First Storage & Future Database Migration Plan

**Status:** Proposed architecture\
**Target platforms:** Windows and macOS\
**Phase 1:** Single-lab, single-user, offline-first desktop application\
**Phase 2:** Controlled migration to PostgreSQL

## 1. Product goal

Build MedPath LIS as an installable desktop application that works
without an internet connection. In Phase 1, customer data is maintained
in locally updated Excel workbooks and generated PDF reports are stored
in local folders organised by year and month.

The architecture must allow a future PostgreSQL storage provider without
major rewrites to the Angular UI or business workflows. Phase 1 does not
include cloud sync, remote access, or multi-computer concurrent use.

## 2. Phase 1 --- Local desktop application

### 2.1 Core requirements

-   Install and run on Windows and macOS.
-   Work fully offline.
-   Update the relevant Excel workbook after each successful
    transaction.
-   Store generated PDFs in local year/month folders.
-   Allow the customer to configure the root data-folder location.
-   Provide automatic backups, backup verification and restore.
-   Show storage health, last successful write and last backup in
    Settings.

### 2.2 Suggested folder structure

``` text
MedPath_Data/
├── Configuration/
│   ├── Lab_Profile.xlsx
│   ├── Test_Master.xlsx
│   └── Report_Templates/
├── Data/
│   ├── Patients.xlsx
│   ├── 2026/
│   │   ├── January/
│   │   │   ├── Visits.xlsx
│   │   │   ├── Test_Orders.xlsx
│   │   │   ├── Billing.xlsx
│   │   │   ├── Payments.xlsx
│   │   │   ├── Samples.xlsx
│   │   │   ├── Results.xlsx
│   │   │   └── Report_Register.xlsx
│   │   └── February/
│   └── 2027/
├── Reports/
│   ├── 2026/
│   │   ├── January/
│   │   │   ├── RPT-001.pdf
│   │   │   └── RPT-002.pdf
│   │   └── February/
│   └── 2027/
├── Backups/
└── System/
    ├── manifest.json
    ├── schema-version.json
    ├── export-log.json
    └── transaction-journal/
```

**Data organisation rules**

-   Keep the patient master in one stable location (`Data/Patients.xlsx`); do not duplicate
    patients each month.
-   Assign stable unique IDs to patients, visits, orders, invoices,
    payments, samples, results and reports.
-   Store dated activity in the relevant year/month period.
-   Preserve relationships through IDs and keep timestamps consistent.

### 2.3 PDF report archive

-   Store PDFs under `Reports/{year}/{month}/`.
-   Maintain a report register with report ID, patient/visit/order IDs,
    result revision, template version, generated timestamp, status, path
    and checksum.
-   Never silently overwrite a finalized report.
-   Preserve corrected reports as new revisions and retain earlier
    versions.
-   Track generated, dispatched, corrected and superseded status.

### 2.4 Safe Excel write workflow

1.  Validate the application transaction and IDs.
2.  Serialize writes so only one writer updates a workbook at a time.
3.  Detect locked or unavailable workbooks.
4.  Write to a temporary workbook.
5.  Re-open and validate the temporary workbook.
6.  Replace the original atomically where supported.
7.  Record the successful write in the manifest/export log.
8.  Trigger the configured backup policy.

If a workbook is locked, corrupted, or cannot be written (for example,
disk full), do not report the transaction as safely saved. Show a clear
error and provide a recovery/retry path.

### 2.5 Transaction-safety decision

**Recommendation:** Use a small internal SQLite transaction journal (or
equivalent durable local journal) to protect transactions, while Excel
remains the customer-visible data archive.

Excel is not a transactional database. File locks, partial writes,
concurrent edits and corruption can cause data loss. A local journal can
support crash recovery and track transactions that still need to be
exported to Excel. This is not cloud sync.

**Decision required:** If the requirement is strictly Excel-only with no
local database or journal, document the increased risk and enforce
single-user serialized writes and frequent backups. Do not claim
database-grade transaction guarantees from Excel alone.

### 2.6 Backups and recovery

-   Create automatic timestamped backups on a defined schedule and
    before risky operations.
-   Include workbooks, PDFs, configuration, manifests and journal data.
-   Configure retention and detect incomplete backups.
-   Verify backup contents and test restoration.
-   Prefer a backup destination separate from the active data folder
    where practical.
-   Show last successful backup time and backup health in Settings.

### 2.7 Settings --- Data Storage & Backup

Include:

-   Current storage mode: `LOCAL_EXCEL`.
-   Configured data-folder path and browse/change action.
-   Storage health and available disk space where supported.
-   Last successful data write and last backup.
-   Backup frequency and retention.
-   Export/write error status.
-   A controlled enable/disable control for the local storage provider.

Do not let a simple toggle disable persistence while the app is in use.
Require validation and backup before changing storage configuration.
Clearly explain what stops working if local persistence is disabled and
prevent unsaved clinical records.

## 3. Application architecture

### 3.1 Storage abstraction

Angular screens and business workflows should call application APIs/use
cases, not write Excel or PDF files directly.

Introduce storage interfaces for:

-   Patient
-   Visit
-   Test order
-   Billing and invoice
-   Payment
-   Sample
-   Result
-   Report and report history
-   Lab configuration and test master

Keep storage-specific implementations behind these contracts so Phase 2
can add PostgreSQL adapters.

### 3.2 Local service and desktop packaging

A browser-only Angular application cannot safely write arbitrary files
to customer-selected folders across Windows and macOS. Use a local
desktop architecture:

``` text
┌──────────────────────────────────────┐
│        MedPath Desktop Application   │
│              Angular UI              │
└──────────────────┬───────────────────┘
                   │ Local API
                   ▼
┌──────────────────────────────────────┐
│       Local Java / Spring Service    │
│  Application workflows and APIs      │
│  Storage interfaces                  │
│  Excel service (Apache POI)          │
│  PDF archive service                 │
│  Backup and recovery service         │
│  Optional local transaction journal  │
└──────────────────┬───────────────────┘
                   ▼
┌──────────────────────────────────────┐
│ Local disk: Excel / PDFs / backups   │
│ System metadata / optional journal   │
└──────────────────────────────────────┘
```

The Java service should bind only to the local machine and start/stop
with the desktop app. Evaluate packaging options for Windows and macOS
separately from the storage design.

### 3.3 Repository implementation gap

The previously inspected `feature/nov-26` branch contained Angular
frontend code and API service contracts, but no Spring Boot backend
source or Maven/Gradle project was found.

Before implementation: 1. Confirm whether the backend exists in another
repository or branch. 2. If not, create a dedicated backend project or a
clearly separated `backend/` module. 3. Define and version API contracts
between Angular and the local service. 4. Replace or isolate demo-only
browser `localStorage` persistence before production use.

Do not treat demo mock persistence as production clinical-record
storage.

## 4. Phase 2 --- PostgreSQL migration

### 4.1 Target behaviour

-   Add `POSTGRESQL` as an alternative storage mode.
-   Provide a guided migration from the existing Excel/PDF archive.
-   Preserve IDs, timestamps, relationships, report versions and
    history.
-   Verify migrated data before switching.
-   Keep the original Excel/PDF archive untouched until the customer
    accepts the migration.

### 4.2 Migration workflow

**Pre-check** - Validate source folder permissions and workbook
readability. - Check schema versions and PDF availability/checksums. -
Check PostgreSQL connectivity and target schema compatibility. - Create
a complete pre-migration backup.

**Import** - Import patient master and period-based workbooks. - Import
entities in dependency order. - Preserve source IDs and timestamps. -
Import report-register metadata and PDF files. - Maintain all patient,
visit, order, invoice, payment, sample, result and report
relationships. - Record row-level failures; never silently skip data.

**Verification** - Compare source and target record counts by entity and
period. - Validate foreign-key relationships and orphan records. -
Compare billing and payment totals. - Verify report file existence and
checksums. - Confirm report revisions and statuses. - Produce a summary
of imported, skipped, failed and verified records.

**Switch and post-migration** - Switch to PostgreSQL only after required
checks pass. - Keep the source Excel/PDF archive read-only and
unchanged. - Record migration time, source/target versions and
verification results. - Run application smoke tests. - Retain the source
archive and pre-migration backup until customer acceptance. - Provide a
documented rollback/recovery procedure.

## 5. Security and operational safeguards

-   Keep clinical data local in Phase 1.
-   Restrict access to the data folder and local service.
-   Evaluate encryption at rest and secure key handling.
-   Maintain an audit trail for important clinical and financial
    actions.
-   Disable hardcoded demo credentials in production builds.
-   Do not expose the local API to the public network.
-   Handle disk-full, permission-denied, locked-file, corrupted-workbook
    and interrupted-write conditions.
-   Provide clear data export and restore procedures.
-   Do not claim that a single-user local installation supports
    concurrent multi-computer use.

## 6. Implementation roadmap

### Step 1 --- Confirm foundations

-   [ ] Confirm backend repository/branch or create the Spring Boot
    backend.
-   [ ] Decide whether to use an internal SQLite journal or strictly
    Excel-only storage.
-   [ ] Define canonical entities, IDs, timestamps and relationships.
-   [ ] Define Angular/local-service API contracts.
-   [ ] Define workbook schemas and versioning.

### Step 2 --- Storage foundation

-   [ ] Add storage interfaces/repositories for each domain.
-   [ ] Implement configurable local data-root management.
-   [ ] Implement safe Excel read/write services.
-   [ ] Implement journal/retry handling if approved.
-   [ ] Implement manifest and schema-version management.
-   [ ] Implement structured error reporting and write status.

### Step 3 --- PDF and backup services

-   [ ] Implement year/month PDF archive.
-   [ ] Implement report register and immutable report revisions.
-   [ ] Add PDF checksums and file verification.
-   [ ] Implement automatic backup and retention.
-   [ ] Implement backup verification and restore.

### Step 4 --- Integrate LIS workflows

-   [x] Connect patient registration and lookup.
    - Angular sign-in and first-run administrator setup use the local backend authentication API and bearer token.
    - Patient lookup and mobile duplicate checks query the Excel-backed patient API; new registrations are persisted before workflow navigation.
    - Existing-patient edits use the returned workbook version through the `If-Match` precondition; backend patient UUIDs are passed into the existing workflow.
    - API failures are surfaced in the UI; no mock registration fallback remains. The browser demo patient directory is no longer read or written, and its legacy keys are cleared during startup.
    - Verification: backend `mvn clean verify` passed in [Backend CI](https://github.com/chandan2info/medpath-lab/actions/runs/46905378746); Angular development build passed in [Frontend CI](https://github.com/chandan2info/medpath-lab/actions/runs/46905971531).
-   [x] Connect visits and test orders.
    - Patient registration now creates a visit through the authenticated local API and stores it in `Data/Visits.xlsx`.
    - The test master is initialized in `Configuration/Test_Master.xlsx`; the backend calculates order prices from this workbook rather than trusting prices sent by Angular.
    - Reviewed test orders are saved through the local API to `Data/Test_Orders.xlsx`; patient, visit and order IDs are retained across the registration-to-billing transition.
    - Backend repository tests cover visit creation, unknown-patient rejection, test-catalog initialization, server-side price calculation and discount validation.
    - Verification: [Backend CI](https://github.com/chandan2info/medpath-lab/actions/runs/46907393827) and [Angular CI](https://github.com/chandan2info/medpath-lab/actions/runs/46907374818) passed.
    - Transitional limitation: downstream billing, payment, sample, result and report screens still use the browser workflow projection. These are not yet considered migrated to Excel-backed APIs.
-   [x] Connect billing and payments.
    - Invoices are created from backend order totals and stored in `Data/Billing.xlsx`.
    - The same workbook contains separate `Invoices` and `Payments` sheets so an invoice/payment update can be written as one atomic workbook replacement.
    - Payment recording validates the outstanding balance, stores an idempotency key and rejects retries that reuse a key with different payment details.
    - Angular loads the invoice from the backend, records only the additional amount due, and requires the minimum collection payment before advancing to sample collection.
    - Backend tests cover invoice idempotency, partial/final payment, overpayment rejection and unsupported payment methods.
    - Verification: [Backend CI](https://github.com/chandan2info/medpath-lab/actions/runs/46908375997) and [Angular CI](https://github.com/chandan2info/medpath-lab/actions/runs/46908284211) passed.
    - Transitional limitation: billing dashboards and downstream sample/result/report screens still consume a browser workflow projection; the backend billing workbook is the authoritative invoice/payment record.
-   [x] Persist sample collection and specimen status transitions through the local API.
    - Collection requires a backend order, a saved invoice and the minimum payment before specimen accessioning.
    - Specimen accessions, barcodes, tube groups, checklist completion and audit events are stored in `Data/Samples.xlsx`.
    - The backend supports collection, receive, start-processing, results-entered, reject and recollect transitions with version checks and idempotency keys.
    - The Sample Tracking screen now loads its queue from the Excel-backed specimen API and uses the API for status transitions.
    - Backend tests cover accession creation, idempotent retries, tube grouping, payment gating and versioned lifecycle transitions.
    - Verification: [Backend CI](https://github.com/chandan2info/medpath-lab/actions/runs/46912070061) and [Angular CI](https://github.com/chandan2info/medpath-lab/actions/runs/46911576742) passed.
    - Transitional limitation: the pre-collection queue still uses the local workflow projection; result entry, clinical validation and report generation remain to be migrated.
-   [x] Connect result entry and validation.
    - Angular Result Entry uses the backend workspace API to load a specimen's result set, save drafts and submit for validation; the Excel-backed repository persists result values, revisions, versions and value history in the local result workbook.
    - Validation uses backend queue/review/approve/return/reopen APIs. The backend enforces `RESULT_ENTER` and `RESULT_VALIDATE` permissions, version checks and idempotency keys; the Angular validation facade consumes the API rather than a browser mock repository.
    - Role-permission tests confirm that the Administrator has all permissions, Lab Technicians can enter but cannot validate, and Pathologists can validate.
    - Critical-result notification confirmation now has a permission-protected backend endpoint and persists to `Data/Critical_Notifications.xlsx` with result/specimen IDs, critical-value summary, recipient, operator, timestamp and idempotency key.
    - The UI requires the operator to confirm that a phone call was made before recording it. This is a manual-call audit trail, not automatic phone/SMS/email delivery; external delivery providers are not configured.
    - Critical alerts depend on lab-approved critical limits. The current blank result templates deliberately do not invent critical thresholds; configure and validate these limits before relying on the notification action.
    - Remaining verification: dedicated Result repository/controller authorization tests and the clean-install end-to-end lifecycle run are pending.
-   [x] Connect report generation, dispatch and patient history to backend APIs.
    - Report generation is triggered after successful validation and uses the backend report API; the backend renders PDFs into `Reports/{year}/{month}/`, stores report metadata and checksums in the Excel report register, and preserves report versions.
    - Reports UI loads the backend report register, retrieves archived PDF content and records dispatch through the backend API. Dispatch history is persisted with actor, channel, timestamp and idempotency key.
    - Patient History loads linked visits, orders, invoices, payments, specimens, results and reports through the backend patient-history API.
    - Reports now exposes a version selector backed by the report version API, archived PDF retrieval for the selected revision, and a correction action that creates a new report revision with a required reason.
    - Patient History opens the selected backend report in the Reports workspace, where historical versions can be browsed. Clinical value changes must still follow result reopen/correction/revalidation before issuing the new report revision.
-   [x] Remove production dependency on demo-only browser persistence for clinical records.
    - Legacy patient-directory and active-patient-flow `localStorage` keys are cleared at startup; patient, visit, order, billing, specimen, result and report records are read/written through backend APIs and Excel-backed repositories.
    - Active patient/order workflow details now remain in memory only; the legacy patient-flow `localStorage` and `sessionStorage` snapshots are cleared and are no longer read or written. Clinical records remain backend/Excel authoritative.
    - Browser storage is limited to UI preferences, the optional remembered username, authentication token handling and legacy-key cleanup; none of these are clinical record stores.
    - Added `npm run audit:browser-storage` and wired it into Frontend CI. The audit passed on commit `77449a39073c7963082e15c2f84e0b2bbcd44cfb`.
    - Added a clean-install Playwright workflow that starts Spring Boot against a fresh temporary data directory, creates the first Administrator through the setup API, and runs the full registration-to-report workflow including correction and historical-version browsing. The latest E2E run is still in progress; do not mark the clean-install E2E as passed until that run completes successfully.

### Step 5 --- Settings and desktop distribution

-   [ ] Add Data Storage & Backup Settings.
-   [ ] Add safe folder selection and validation.
-   [ ] Add storage health and backup status.
-   [ ] Package Angular UI and local Java service for Windows.
-   [ ] Package Angular UI and local Java service for macOS.
-   [ ] Test install, upgrade, startup, shutdown and uninstall.
-   [ ] Document data-folder location and backup procedure.

### Step 6 --- Phase 1 release validation

-   [ ] Test offline operation from a clean installation.
-   [ ] Test workbook locked/open in Excel.
-   [ ] Test corrupted workbook recovery.
-   [ ] Test disk-full and permission-denied cases.
-   [ ] Test crash during a write.
-   [ ] Test backup and full restore.
-   [ ] Test same patient with visits across months and years.
-   [ ] Test report revisions and historical report retrieval.
-   [ ] Verify IDs, relationships, totals and timestamps.
-   [ ] Verify demo credentials are disabled in production.

### Step 7 --- Phase 2 PostgreSQL migration

-   [ ] Design and version PostgreSQL schema.
-   [ ] Implement PostgreSQL storage adapters.
-   [ ] Implement migration pre-check and backup.
-   [ ] Implement Excel-to-PostgreSQL import.
-   [ ] Implement count, relationship, totals and checksum verification.
-   [ ] Implement controlled storage-mode switch.
-   [ ] Implement rollback/recovery.
-   [ ] Test migration against representative customer archives.

## 7. Phase 1 scope boundaries

**Included** - One local lab installation. - One active user at a
time. - Offline operation. - Excel workbook updates after
transactions. - Local PDF report archive. - Automatic backup and
recovery. - Windows and macOS support.

**Not included** - Cloud database or cloud synchronisation. -
Multi-branch or multi-computer concurrent access. - Remote access. -
Cross-device multi-user collaboration.

These can be considered separately after the local product is stable.

## 8. Decisions to close before development

1.  **Excel-only or SQLite journal?** Recommended: SQLite journal for
    crash recovery and transaction tracking, with Excel remaining the
    customer-visible archive.
2.  **Backend location:** Is Spring Boot in another repository, or must
    it be created?
3.  **Desktop packaging:** Select the Windows/macOS packaging approach
    after a proof of concept.
4.  **Backup destination:** Can customers select an external drive or
    network-mounted folder while the app itself remains offline?
5.  **Storage switch semantics:** Define exactly what enable/disable
    means and prevent disabling persistence while unsaved work exists.

## 9. Definition of done --- Phase 1

Phase 1 is ready for customers when:

-   The app installs and launches on supported Windows and macOS
    versions.
-   Core LIS workflows work without internet.
-   Successful transactions are durably recorded and reflected in the
    expected Excel workbooks.
-   PDFs are archived by year/month and retrievable from patient
    history.
-   Report corrections preserve earlier revisions.
-   Automatic backups work and a full restore has been tested.
-   Storage errors are visible and recoverable; unsaved transactions are
    never silently reported as saved.
-   Customers can locate and back up their data.
-   Production builds do not expose demo credentials or demo-only
    persistence.
-   Storage abstraction is ready for PostgreSQL without major
    UI/workflow rewrites.

**Product direction:** Build a dependable local-first MedPath LIS first.
Add PostgreSQL migration as a separate, verified Phase 2 capability.

## 10. Operating modes and configurable feature switches

### 10.1 Product decision

- **Default operating mode:** Single-Operator Mode during first-time setup.
- **Future option:** The administrator can enable Multi-Staff Mode from MedPath LIS Settings at runtime.
- A lab must be able to operate all available LIS workflows with one administrator/operator account. It must not be forced to create receptionist, technician, pathologist, or billing accounts.
- Multi-Staff Mode is optional and can be enabled later without rebuilding, recompiling, or redeploying the application.
- This is a runtime configuration decision, not a compile-time flag or environment-only switch.

### 10.2 Runtime feature-switch design

- Introduce a central feature/configuration service (for example, `FeatureSettingsService`) rather than scattering direct boolean checks throughout controllers and services.
- Persist settings under `<MEDPATH_DATA_DIR>/System/settings.json` (or the final versioned settings file selected during implementation).
- Initial default: `multiStaffEnabled = false` when the setting is absent on a new installation.
- Expose the effective operating mode and supported settings through authenticated system/settings APIs.
- Provide an Administrator-only Settings control to enable or disable Multi-Staff Mode.
- Validate setting changes on the backend. Hiding a menu or button in Angular is not an authorization control.
- Apply changes at runtime. Do not require a restart for the mode toggle unless a documented technical constraint makes it unavoidable.
- Version the settings schema and provide safe defaults/migration when new settings are introduced.
- Keep feature switches centrally discoverable and documented so future capabilities can be enabled through configuration instead of code edits solely to flip a flag. New feature behavior still requires implementation and testing; a switch cannot create functionality that has not been built.

### 10.3 Single-Operator Mode behaviour

- The initial administrator account created during first-run setup is the single operator.
- The administrator receives the complete application permission set, including patient registration/update, test orders, billing, sample workflow, result entry/validation, report generation/dispatch, settings and staff administration.
- No additional staff account is required to use any supported workflow.
- Keep authentication enabled; Single-Operator Mode does not mean anonymous access or bypassing login.
- Record the acting administrator/operator and timestamp for consequential actions.

### 10.4 Multi-Staff Mode behaviour

- When enabled, allow the administrator to create and manage individual staff accounts and assign supported roles.
- Use the existing role/permission catalogue as the initial source of truth: `ADMINISTRATOR`, `RECEPTIONIST`, `LAB_TECHNICIAN`, `PATHOLOGIST`, and `BILLING_OPERATOR`.
- Enforce permissions on the backend for every protected workflow endpoint and service operation. Frontend visibility is supplementary only.
- Return effective permissions in the authenticated user profile so Angular can show/hide relevant navigation and actions.
- Maintain separation between result entry, result validation, report generation and dispatch permissions according to the configured role matrix.

### 10.5 Switch-off, data retention and session safety

- Disabling Multi-Staff Mode must not delete staff accounts, audit events, patient data, reports, or transaction history.
- Preserve staff records so Multi-Staff Mode can be re-enabled later without recreating accounts.
- While disabled, prevent non-administrator staff accounts from authenticating or using staff-only APIs; the administrator continues to operate the full system.
- Revoke active sessions belonging to non-administrator staff when disabling the mode. Re-check account status and operating mode during authentication/authorization so existing tokens cannot bypass the switch.
- When re-enabled, existing enabled accounts become eligible to sign in again, subject to their assigned roles and account status.
- Prevent disabling the mode if it would lock out the only enabled administrator; preserve the existing last-administrator safeguards.
- Log mode changes with actor, old value, new value and timestamp. Never log passwords, access tokens or other secrets.
- Make the setting change atomic and durable; if persistence fails, keep the previous effective mode and report the failure clearly.

### 10.6 Clinical safety and audit requirements

- A single operator may perform multiple workflow stages, but the audit trail must record each action separately with the same operator identity and timestamp.
- Do not represent same-person result entry and validation as independent/double validation. Where applicable, clearly record that the same user performed both actions.
- Preserve report revisions and dispatch history regardless of operating mode.
- Future regulatory or laboratory policy requirements may require independent review; make such rules configurable only where legally and clinically appropriate, and never weaken mandatory safeguards through a generic feature flag.

### 10.7 Implementation plan / future work

- [x] Add a versioned persistent settings model and atomic JSON settings repository under the local system data directory. (Backend implementation added; CI verification still pending.)
- [x] Add central runtime operating-mode service with safe defaults.
- [x] Add authenticated settings read/update endpoints; restrict updates to an Administrator via `SETTINGS_MANAGE`.
- [ ] Include operating mode and relevant feature flags in system configuration responses.
- [ ] Make first-run setup initialise `multiStaffEnabled=false` without requiring extra staff accounts.
- [x] Enforce Single-Operator Mode as the default in login and staff-management services.
- [x] Enforce Multi-Staff Mode on staff listing, creation, role changes, status changes, password resets and non-administrator login.
- [ ] Ensure staff-only workflow endpoints use backend permission checks, not just Angular route guards or hidden controls.
- [ ] Add Angular Settings UI with a clear enable/disable control and confirmation before switching modes.
- [ ] Refresh effective mode/permissions after a successful settings change without requiring an application rebuild.
- [x] Revoke non-administrator sessions on disable and enforce the mode again in the bearer-token filter for each authenticated request.
- [x] Preserve staff accounts when switching off and back on. (Durable audit history remains pending.)
- [x] Add initial tests for default mode, staff login restriction, settings persistence/reload, staff account retention and session revocation.
- [ ] Add/verify controller-level authorization tests, failed settings-write tests, packaged Windows/macOS tests and complete last-admin regression coverage.
- [ ] Document the settings file, defaults, backup/restore behaviour and recovery procedure.
- [ ] Verify the mode switch on Windows and macOS packaged builds.

### 10.8 Current implementation status (updated 2026-12-02)

- Backend authentication, first-administrator setup, local JSON user storage, session tokens, role definitions, role-to-permission mapping and staff-management endpoints are present on `feature/local-first-storage-phase-1`.
- The permission catalogue is exposed in the authenticated user profile; staff APIs require `STAFF_MANAGE`.
- **Implemented in the latest work:** versioned `OperatingModeSettings`, atomic JSON persistence at `<MEDPATH_DATA_DIR>/System/settings.json`, `OperatingModeService`, and Administrator-only `GET/PUT /api/v1/system/settings/operating-mode` protected by `SETTINGS_MANAGE`.
- **Implemented in the latest work:** Single-Operator Mode defaults to `multiStaffEnabled=false`; the Administrator can operate without additional accounts. Staff login and staff management are blocked while the switch is off. Staff records are preserved. Disabling the switch revokes non-Administrator sessions, and the bearer-token filter checks the mode on every authenticated request. Re-enabling restores eligibility for enabled staff accounts.
- Backend tests were added for default mode, blocked staff login, settings persistence/reload, staff account retention and session revocation. CI verification is currently **failing and must be rerun**: the first run exposed an incorrect `UserStorageException` constructor; the next run exposed a literal `\n` accidentally inserted into the Java source. Both source issues have since been corrected. The latest code commit is `b845f0a03ca542007973612f4ab170d92582d37a`; no successful CI run for this head has yet been confirmed. **Do not mark the build as passing until the latest branch head completes `mvn clean verify`.**
- **Still pending:** Angular Settings UI for the switch, refresh of client-side operating mode/permissions after a toggle, durable audit-event storage (the current implementation logs the acting username), controller-level security tests, failed-write tests and packaged Windows/macOS verification.
- **Still pending:** permission enforcement for clinical workflow endpoints as those endpoints are implemented. UI visibility is not authorization.
- Continue implementation on `feature/local-first-storage-phase-1`. Do not merge into `feature/nov-26` or deploy unless explicitly requested.

## Branch integration — 2026-12-02

- Created `feature/local-first-multistaff-disabled` as a two-parent integration of `feature/local-first-storage-phase-1` and `feature/multi-staff-ui-integration`; both source branches and dedicated backup refs remain unchanged.
- The integration preserves the Excel-backed patient, visit, order, billing and specimen API workflow while adopting backend-driven authentication, profile/permission handling and the multi-staff UI implementation.
- Multi-staff is disabled by default in both Angular build configurations and backend configuration. Staff-management navigation and route registration are feature-gated; the staff and operating-mode controllers are not registered unless `medpath.features.multi-staff.enabled=true`.
- Single-operator authentication remains available. Do not enable the multi-staff flag until the staff workflow and operating-mode transition are explicitly tested.
- The integration branch still requires CI and end-to-end verification before it should be used as a deployment source.

## 2026-12-03 — Authentication, patient context, catalogue and administrator UI fixes

- Access tokens are now persisted across browser reloads in browser storage, with automatic migration from the previous tab-scoped token key. The auth guard still validates the token against the backend `/auth/me` endpoint before entering protected routes.
- Authentication session end/invalidation now emits a lifecycle event. The patient-flow facade clears the active patient, visit/order context, selected tests, discounts, payment mode and in-memory order drafts so another login cannot inherit the previous operator's patient context.
- Test Order remains backend-catalogue driven through `GET /api/v1/test-catalog`. The page now displays loading, backend error, empty-master and retry states instead of silently presenting an empty list. Production does not auto-seed demo tests: the configured local master is `MedPath_Data/Configuration/Test_Master.xlsx`.
- Settings now displays an administrator-only controls panel with the effective administrator permissions and Phase 1 Single-Operator status. Multi-Staff controls remain unavailable while `medpath.features.multi-staff.enabled=false`; no nonfunctional toggle is shown.
- Added unit coverage for token persistence, legacy-token migration, token clearing and profile restoration. Added E2E assertions for reload persistence, clean-session patient isolation, backend CBC catalogue loading and administrator Settings visibility.
- The clean-install E2E workflow creates isolated test-only Excel master workbooks before starting the backend. These fixtures are CI-only and do not seed production lab data.
- Verification: Frontend CI passed on commit `4b02304ddbda66dbf35d5c775b050870da90311e` (browser-storage audit and Angular build). Clean-install E2E is still running; do not report it as passed until the workflow completes.

## 2026-12-03 — Patient selection and visit creation separation

- Corrected the Home existing-patient selection behaviour: selecting a patient is read-only and navigates to Patient Overview. It does not call `POST /api/v1/visits`.
- Patient Registration existing-patient selection follows the same route to Patient Overview.
- New patient registration persists only the patient master record. After the patient API confirms creation, Angular navigates to Patient Overview; no visit is created as a side effect.
- Patient Overview loads the patient master and visit history from the backend and offers explicit `New Visit` and `Resume` actions.
- `New Visit` opens the existing visit-specific Clinical Details step with the selected patient loaded. Only its explicit confirmation calls `POST /api/v1/visits`; the returned visit ID is then passed to `PatientFlowFacade.registerPatient` before entering Test Order.
- The Patient Overview is a contextual route (`/dashboard/patients/:patientId`), not a permanent sidebar module. Its breadcrumb provides navigation context without highlighting Register Patient as the current page.
- Phase 1 remains single-operator and Excel-backed. No cloud database, multi-staff workflow or demo clinical data was introduced.
- Follow-up verification required: run frontend unit/build checks, backend `mvn clean verify`, and the clean-install Playwright workflow. Do not consider the change release-ready until CI passes.

## 2026-12-03 — Login landing, catalogue errors, and order-route lifecycle

- Dashboard data loading no longer uses fail-fast behaviour for its summary, alerts, invoices, and visits requests. Each source now degrades independently; successful dashboard sections remain visible and the Home page shows a retryable warning for failed sources.
- A missing test master remains a configuration error and is surfaced as HTTP 503 with the explicit Configuration/Test_Master.xlsx setup instruction. It is not replaced with invented/demo tests.
- A valid test master with zero active rows now returns an empty catalogue (HTTP 200) so the UI can show its configured-empty state rather than a server error.
- Test packages are optional in Phase 1. If Configuration/Test_Packages.xlsx is absent, the package endpoint returns an empty list; it does not fail the whole Test Order experience.
- Added route guards: Test Order requires an active patient and backend visit; Review Order additionally requires at least one selected active catalogue test. A direct Review Order URL or workflow-stepper click without tests redirects to Test Order with an explanatory message.
- Patient context remains active when temporarily navigating away from Test Order. It is cleared on logout or replaced only after a different patient has a backend-confirmed visit. Search alone does not change the active patient.
- PatientFlowFacade.registerPatient validates the backend visit ID before mutating state and resets visit-scoped tests, priority, drafts, order, discount, and payment state when switching patients.
- First-login hardening: public /auth/login, /auth/setup, and /auth/setup-status requests no longer inherit a stored bearer token, and their 401 responses no longer invalidate an unrelated browser session. This avoids leaking stale credentials to public auth endpoints. The backend currently permits these endpoints and its bearer filter does not itself reject an invalid token on a public route, so the screenshots do not prove this was the first-login root cause. Regression tests cover public login/setup-status and protected /auth/me requests.
- Dashboard summary/alerts failures were also made non-fatal to initial landing: each dashboard data source now degrades independently and exposes a retryable warning instead of failing the entire dashboard request group.
- The actual clinical test list still requires the laboratory's real active rows in MedPath_Data/Configuration/Test_Master.xlsx. The application deliberately does not seed demo test names, specimen types, or prices.


## 2026-12-03 — Patient Overview UI implementation

- Added the contextual route `/dashboard/patients/:patientId` and a Patient Overview screen matching the approved reference: patient summary banner, patient details, visit history table, All/Open/Completed filters, Quick Actions and explicit New Visit action.
- The overview loads patient master details and visit history through the existing patient and visit APIs. It does not create or mutate a clinical record when opened.
- Home and Patient Registration existing-patient selection now navigate to Patient Overview without creating a visit.
- New patient registration now saves the patient master from the Personal Details screen and navigates to Patient Overview. Visit-specific clinical details are captured only after the operator clicks New Visit.
- New Visit opens the visit-specific details step for the selected patient. Confirming that step creates the visit through the existing Excel-backed visit API and then enters Test Order with the returned backend visit ID.
- Patient editing opens the existing patient editor and returns to Patient Overview after a successful version-checked update.
- Cancelling visit registration returns to the selected patient's overview. The Patient Overview route is contextual and does not mark the Register Patient sidebar item active.
- Updated the clean-install E2E lifecycle to assert that a new patient starts with zero visits, selecting that patient from Home still leaves the visit count at zero, and only explicit New Visit confirmation creates the visit.
- Frontend CI passed on commit `49b1ea64dbf59b5e17a83bc8581bde8e52fec911` after correcting the Angular template binding. The clean-install E2E and the latest follow-up CI runs must finish before this workflow can be considered fully verified.


## Patient registration and visit workflow correction — 2026-12-03

- New-patient registration now persists the patient master record first, then advances to the Clinical / Visit Details step in the same workflow. It does not navigate away to Patient Overview before clinical details are captured.
- The backend visit is created only when the operator explicitly submits the Clinical / Visit Details step.
- Existing-patient New Visit now uses the dedicated route `/dashboard/patients/:patientId/visits/new`, loads the patient master record, and opens the visit-details step directly. The Patient Overview remains the place to inspect patient details and prior visits.
- Existing-patient selection remains read-only; it does not create a visit.
- E2E lifecycle coverage now checks both the initial new-patient clinical flow and the dedicated existing-patient New Visit route.


## Context-aware patient visit screen — 2026-12-03

- The clinical step distinguishes a newly created patient from an existing patient selected from Patient Overview.
- Existing-patient flow: heading **Start New Visit**, badge **Existing Patient**, breadcrumb **Home → Patient Overview → New Visit**, and action **Create Visit & Continue**.
- New-patient flow: heading **Complete Patient Registration**, badge **New Patient**, breadcrumb **Home → Patient Registration → Clinical Details**, and action **Register Visit & Continue**.
- Removed the patient name/code identifier from the page header; patient identity remains in the patient profile card.
- The distinction is presentation/state only: both paths submit the visit details through the existing explicit visit-creation API call. Patient master creation still happens before the new-patient clinical step.


## 2026-12-04 — Specimen/report lifecycle and post-approval navigation

- Added backend specimen statuses `report_generated` and `dispatched`, plus corresponding specimen actions. The Excel specimen repository validates the allowed transitions and records them through the existing versioned, idempotent specimen event mechanism.
- Report generation now synchronizes the linked specimen to `report_generated`; report dispatch synchronizes it to `dispatched`. Replayed generation/dispatch requests also attempt to reconcile the specimen status. Corrected report revisions can move a previously dispatched specimen back to report-generated for the new revision.
- Sample Tracking maps backend `report_generated` to its report-ready presentation and maps `dispatched` to dispatched. Report lifecycle remains backend-driven; the UI does not mutate specimen status.
- After result approval, the UI still persists approval first and then generates the report. On successful generation it presents a choice dialog showing report ID, patient and sample: **Go to Reports** or **Stay on Validation**. The Reports route already supports selecting a report through navigation history state, so the new action passes the generated report ID to that mechanism.
- If generation fails after approval, approval remains persisted and the existing validated queue exposes the retry action. The success dialog is not shown until report generation succeeds.
- Fixed the clean-install Playwright registration setup: the existing-patient search is behind the explicit **Find existing patient** switch, so the E2E test now enables that switch before using the search field.
- Verification status: GitHub Frontend CI had passed on the previous branch head. The clean-install E2E failure on that head was traced to the test trying to fill hidden `#patientSearch` without enabling the search switch; the test has been corrected, but the new workflow run must complete before it can be marked green. Backend build/tests and full report lifecycle E2E must also pass on the new head before release readiness is claimed.
- Architectural limitation to verify in tests: specimen and report data are stored in separate Excel workbooks. Report persistence and specimen status synchronization are sequential, not a cross-workbook atomic transaction. The synchronization uses idempotent actions and can be retried, but a storage failure between workbook writes can temporarily leave the two registers inconsistent. A future outbox/reconciliation mechanism is recommended if stronger crash consistency is required.


## 2026-12-04 — Family-shared mobile numbers and duplicate review

- Patient mobile numbers are contact attributes, not unique patient identifiers. Excel patient creation and updates no longer reject a patient because another patient record uses the same mobile number.
- Registration still validates the mobile number format, but duplicate review searches all returned patient records for the exact mobile number and presents the family members together with patient code, DOB and gender.
- The operator can open an existing patient record or explicitly acknowledge that the new registration is a different person. Moving to clinical details and final save both enforce this review when matching mobile records were returned.
- Patient creation remains deferred until clinical information is completed; visit creation remains a separate idempotent operation after patient creation.
- Backend repository tests now cover creating and updating separate family members with the same mobile number.
- Limitation: this implementation provides family-aware review based on exact mobile matches. It does not yet perform fuzzy matching across different mobile numbers or automatically block exact name/DOB/gender matches; those require a dedicated duplicate-candidate scoring endpoint and an audited override decision.


## 2026-12-04 — Exact identity duplicate-candidate lookup

- Added `GET /api/v1/patients/duplicate-candidates`, protected by `PATIENT_READ`, to find existing patients by normalized given name + family name + DOB + administrative sex. The current patient can be excluded during edit checks.
- The registration UI combines exact-mobile family matches with exact identity matches, de-duplicates by patient ID, and presents all candidates for operator review.
- Name and DOB fields trigger another check on blur, while mobile entry triggers the combined check. Candidate matches are reviewed before advancing and again before final patient/visit persistence.
- Matching is intentionally conservative: exact normalized name, DOB and sex only. It does not fuzzy-match spelling variations or infer identity from name alone. A possible match is a prompt for human review, not an automatic merge or automatic selection.
- Added service tests for exact identity matching and excluding the current patient during edits.


## 2026-12-04 — Monthly business identifier standard

- Standardized generated operational identifiers to `PREFIX-YYMM-NNNNN`, where `YYMM` is the creation month in Asia/Kolkata (IST) and `NNNNN` is a five-digit sequence.
- Monthly sequences reset independently for each entity and prefix. Examples: `PAT-2612-00001`, `VIS-2612-00001`, `ORD-2612-00001`, `SMP-2612-00001`, `INV-2612-00001`, and `RPT-2612-00001`.
- Patient, visit, order, invoice, specimen/accession, and report repositories use the shared `BusinessIdGenerator`. Internal UUIDs remain unchanged as stable relationship keys; business IDs are the human-readable operational references.
- The generator scans existing IDs for the same prefix and current YYMM period, selects the highest valid five-digit suffix, and increments it. IDs from previous months and legacy continuous formats are ignored for the new monthly sequence; existing stored IDs are never rewritten.
- The business period uses the explicit `Asia/Kolkata` time zone rather than the machine's default zone. The sequence is bounded at 99,999 per entity per month and fails explicitly on overflow.
- Added deterministic tests for monthly reset, month rollover, legacy IDs, malformed IDs, and overflow.
- Phase 1 concurrency assumption remains single-operator with synchronized Excel repository writes. A future multi-staff PostgreSQL implementation should use a database-backed counter keyed by entity prefix and YYMM, preserving the same external format.


## 7. Administrator test-data reset (development/testing only)

The Settings page exposes a destructive reset action to administrators with
`SETTINGS_MANAGE`. It is intended for development and test installations,
not production clinical data.

- Backend endpoint: `GET/POST /api/v1/system/settings/data-reset`.
- The operation is disabled by default. Explicitly enable it for a local
  development/test backend with `MEDPATH_ALLOW_DATA_RESET=true`.
- The POST requires the exact confirmation phrase
  `DELETE ALL TEST DATA`; backend authorization and confirmation are
  enforced independently of the UI.
- Removes workflow workbooks in `Data/`: Patients, Visits, Test Orders,
  Billing (Invoices and Payments), Samples, Results, report register and
  Critical Notifications.
- Removes the generated report archive under `reports/`.
- Preserves `Configuration/Test_Master.xlsx`, application settings,
  administrator/user accounts, backups, logs and other configuration.
- Writes a reset audit entry to `System/data-reset-audit.log` and logs the
  administrator identity, completion timestamp and number of removed files.
- Files are first moved to a staging directory before cleanup. If staging
  fails, the service attempts to move the files back. A reset is not a
  substitute for a verified backup; close the application workflow and
  back up the data root before using it.
- When a production deployment is introduced, keep the environment flag
  unset and add a separate deployment-level policy review before enabling
  any destructive maintenance operation.

The current reset is an all-workflow-data reset, not an individual-record
delete facility. The workbook allowlist must be updated when new persistent
workflow data stores are introduced.


## Admin Center (Phase 1)

- Added a dedicated administrator-only route at `/dashboard/admin`, guarded by `SETTINGS_MANAGE` and surfaced in the sidebar only to permitted administrators.
- The Admin Center centralizes the existing development/test data reset, administrative activity history, Test Master navigation, and system/storage information.
- The activity view currently records the data-reset audit events written to `System/data-reset-audit.log`; it is not yet a complete audit trail for every workflow action.
- Phase 1 remains Single-Operator with Excel storage. Staff/user administration and operating-mode switching remain unavailable while multi-staff is disabled.
- Backup creation and opening the local data folder are not exposed as working actions until secure backend APIs and desktop-shell integration are implemented. The UI must not imply these capabilities are active.


## Admin Workspace Layout (December 2026)

- Reorganized the dedicated Admin Center into an expandable workspace with its own section navigation while retaining the existing MedPath global navigation.
- The workspace navigation currently exposes only implemented areas: Overview, Master Data, Data Management, Activity Logs and System Information. Future administration areas must be added only when their backend/API and authorization behavior are implemented.
- Replaced the oversized overview and quick-access card grids with a compact status strip and a single-row quick-action area to preserve vertical space for future features.
- Grouped Test Master and Data Management as the primary management panels; System Information is presented as a compact configuration panel and recent administrative activity remains a full-width table.
- Summary values use available API-backed Test Master status, reset availability and loaded activity entries. Do not fabricate package counts, storage size, user totals or audit events when no backend source exists.
- The current activity API represents data-reset audit entries only. The UI must label these accurately and must not infer that user creation, permission changes, backups or operating-mode changes are being audited until those backend events exist.
- Responsive behavior: the section navigation becomes a horizontally scrollable tab strip on narrow screens; summary values and management panels reflow to fit mobile widths.
- Phase 1 remains Single-Operator with Excel-backed local persistence. Multi-staff user management, operating-mode switching, backup/restore and broader audit/security controls remain future capabilities until implemented end to end.

## Admin Center approved layout and reset confirmation (December 2026)

- Replaced the left-side Admin navigation rail with a horizontal Admin Center tab bar: Overview, Master Data, Data Management and Activity Logs. The global MedPath navigation remains unchanged.
- Removed the redundant Administrator Access badge, Data Reset and Recent Audit Entries summary cards, and the separate System Information card.
- Overview now prioritizes Test Master status and the actual administrative workspaces without invented totals or unsupported system metrics.
- Test Master is organized into Import / Update, Catalogue, Packages and Package Tests tabs. Import / Update remains connected to the existing workbook status, import and template-download APIs. Catalogue, Packages and Package Tests are presented as unavailable until their read/update APIs are implemented; no sample data is fabricated.
- Data Management is a compact maintenance section. Reset Test Data is gated by the backend MEDPATH_ALLOW_DATA_RESET setting and administrator authorization.
- Reset confirmation is a two-step flow: first show the affected record categories and require the user to proceed; second require the exact phrase DELETE ALL TEST DATA before invoking the existing backend endpoint. Cancel/close resets the dialog state.
- Recent Admin Activity remains connected to the existing reset audit endpoint. It currently reports test-data-reset audit entries only; other activity types must not be implied until backend audit events are implemented.
- Phase 1 remains Single-Operator and Excel-backed. Multi-staff access management, operating-mode switching and broader audit event coverage remain future work.
## Admin Center Overview dashboard alignment (December 2026)

- The Overview tab is now the full administrator dashboard rather than a landing page with navigation cards. It contains the active-test/catalogue summary, Test Master workbook workspace, Reset Test Data panel, and Recent Admin Activity table.
- The top-level Admin Center tabs remain the only navigation between Overview, Master Data, Data Management, Activity Logs and System Information. The Overview content itself does not include navigation cards or links to other tabs.
- Test Master retains its internal Import / Update, Catalogue, Packages and Package Tests tabs. Import and template download continue to use the existing API. Catalogue/package screens remain explicitly unavailable until their APIs exist.
- Reset Test Data opens the existing two-step confirmation dialog. The final step requires the exact confirmation phrase before calling the backend endpoint.
- The overview shows only API-backed test catalogue status, reset availability and audit events. It does not fabricate sample users, event types or record totals.
- Responsive layout stacks the Test Master and reset panels on narrower screens while keeping Recent Admin Activity full width.
## Admin Overview Test Master sizing correction (December 2026)

- Corrected the Test Master desktop sizing after review of the rendered page. The previous desktop-only overrides used oversized typography, tab controls and workbook controls, causing excessive wrapping and vertical growth in the two-column Overview layout.
- Restored compact hierarchy: Test Master title 17px, description 11px, tabs 11px, import heading 13px, body copy 11px and workbook controls approximately 40-44px high. Narrow-screen overrides remain smaller and responsive.
- Removed the reset panel's forced full-height behavior so the card no longer stretches into unused vertical space.
- This is a presentation-only correction. Existing Test Master import/status/template APIs, reset API, permissions and confirmation behavior are unchanged.
## Admin Overview layout refinement (December 2026)

- Removed the redundant Active Tests / Catalogue Status summary card from the Overview dashboard. Test count remains in the Test Master card header.
- Moved the Single-Operator badge into the top header beside Administrator Access.
- Reduced Test Master card padding, icon, heading, internal tab, file selector and action-button dimensions to a compact desktop hierarchy.
- Reworked Reset Test Data copy into a scannable scope list, a separate preservation statement, environment availability status and a clearly separated destructive action. The existing two-step confirmation remains mandatory.
- Removed the reset panel's stretched-height behavior. The Recent Admin Activity panel now starts higher and has a larger minimum workspace/table area.
- No backend API or permission behavior changed.

## Admin Overview whitespace and CI alignment (December 2026)

- Corrected the desktop Overview grid so the Reset Test Data panel sizes to its content instead of inheriting the Test Master column height. The two cards remain in a balanced two-column layout; Recent Admin Activity is the full-width section below them and now receives a taller, responsive workspace.
- Kept the narrow-screen layout stacked and stretch-aligned so the reset card and activity panel remain readable on tablet/mobile widths.
- No new API was needed for this layout correction. The UI already consumes `GET /api/v1/system/admin/activity`, `GET /api/v1/system/settings/data-reset`, and the existing Test Master status/import/template endpoints. The current admin activity endpoint is intentionally limited to data-reset audit entries; do not represent it as a complete audit trail until additional backend event types are implemented.
- Corrected repository test expectations to the monthly business identifier format emitted by `BusinessIdGenerator`: `PREFIX-yyMM-00001` (for example, PAT/VIS/ORD/INV/SMP prefixes). The previous tests incorrectly asserted the legacy prefix-plus-five-digit format.
- Updated clean-install E2E expectations to match the current Phase 1 Settings behavior (multi-staff controls are absent) and the current new-patient flow: Step 2 is titled Clinical Information and the final action registers the patient and creates the visit after clinical details are validated.
- CI validation is running for the frontend build and clean-install browser workflow. Backend unit tests must also be rerun through the pull-request/backend workflow before considering this correction fully verified.
- Phase 1 remains single-operator and Excel-backed. No operating-mode, staff-management or unrelated workflow APIs were added.

## Admin Overview empty activity state refinement (December 2026)

- Removed the fixed minimum-height behavior from the Recent Admin Activity panel on the Overview tab.
- When the audit endpoint returns no entries, the overview now renders a compact empty-state row with a clear explanation instead of a tall empty table body.
- The activity table remains visible while loading and when audit entries exist. Populated activity is scrollable within a bounded table area so a long audit list does not dominate the Overview page.
- The empty-state message accurately describes the currently supported audit scope: completed test-data resets. No placeholder activity or fabricated audit events are displayed.
- No API changes were needed. The existing `GET /api/v1/system/admin/activity` endpoint remains the source of activity data.

## Admin Overview card width balance (December 2026)

- Updated the desktop Overview grid to use two equal-width columns for Test Master and Reset Test Data, with consistent spacing and border-box sizing.
- Kept the existing single-column stacked layout at tablet/mobile breakpoints.
- No workflow, API, permission or data behavior changed.

## Admin Overview equal card height (December 2026)

- Updated the desktop Overview grid to stretch both card columns to the height of the taller card.
- Test Master and Reset Test Data panels now fill their respective grid cells with border-box sizing, producing matching outer heights.
- Reset Test Data keeps its action aligned to the bottom of the card while its description remains content-sized.
- At tablet/mobile widths, the cards return to natural content height in the existing stacked layout.
- No API, permission or workflow behavior changed.

## Centralized administrator audit history (December 2026)

- Replaced the reset-only activity reader with a shared `AdminAuditService` and kept the existing `GET /api/v1/system/admin/activity` endpoint.
- Phase 1 audit entries are persisted locally in the Excel workbook `System/Admin_Activity.xlsx`, worksheet `Activity`. The workbook contains timestamp, administrator, action, module, description and success/failure status columns.
- Test Master template downloads are audited after the workbook has been generated and before the response is returned.
- Test Master imports record successful import counts and active test counts. Invalid workbook, validation, I/O and unexpected runtime failures are recorded as failed actions.
- Test Data Reset success, rejected attempts and failed reset attempts are written to the same audit workbook. Existing `System/data-reset-audit.log` entries remain readable for backward compatibility.
- The Admin Center Overview and Activity Logs views now display the structured event fields and status rather than assuming every entry is a test-data reset.
- The activity endpoint remains administrator-permission protected and returns the latest 100 events. No database/cloud dependency was introduced; the audit workbook is preserved by the test-data reset operation.


## Live Admin Activity updates (December 2026)

- Added the authenticated administrator-only stream endpoint `GET /api/v1/system/admin/activity/stream`, using Server-Sent Events (SSE).
- `AdminAuditService` publishes an event to active subscribers only after the corresponding entry has been persisted successfully to `System/Admin_Activity.xlsx`. A disconnected subscriber cannot cause an audited operation to fail.
- The Angular Admin Center loads the latest activity history on entry and opens an authenticated streaming connection using the existing bearer token. New persisted events are inserted into the activity list without a manual refresh; the list is de-duplicated and capped at 100 entries.
- The stream is aborted when the Admin Center component is destroyed. Transient disconnects are retried after a short delay; an expired token triggers the normal local logout flow.
- No database, message broker, cloud service or multi-staff infrastructure was introduced. The stream is an in-process notification mechanism for the Phase 1 single-operator Excel-backed application.
- Audit coverage is still limited to operations that call `AdminAuditService.record(...)`; this transport makes recorded events live but does not automatically audit every Admin Center interaction or every workflow action. New auditable administrator mutations must call the shared audit service.


## Admin activity history pagination (December 2026)

- The Admin Center Overview displays only the latest 10 persisted activity entries as a compact summary.
- The dedicated Activity Logs section uses the paginated endpoint `GET /api/v1/system/admin/activity/page`.
- Supported query parameters: `page`, `size` (maximum 100), `search`, `module`, `status`, `from`, and `to`.
- The response includes `content`, `page`, `size`, `totalElements`, and `totalPages`.
- The UI provides search, module/status filters, date filters, page-size selection, and Previous/Next navigation.
- The activity table has a bounded scroll area and sticky column headers. The page itself does not grow with the number of audit entries.
- Live SSE events update the first page when no filters are active and the user is viewing page one.
- Excel workbook `System/Admin_Activity.xlsx` remains the source of truth; this change does not introduce a database or message broker.

Implementation note: the current Excel-backed page query scans the audit workbook to apply filters and calculate totals. This is suitable for the current single-operator Phase 1 workload, but it is not indexed pagination. If the workbook becomes large, introduce a measured archival/partitioning strategy or migrate the audit read model during the planned Phase 2 storage migration without changing the API contract.


# Phase 1 continuation checkpoint — 2026-12-04

This section is the handoff source of truth for continuing Phase 1 work in a new ChatGPT conversation. Read this checkpoint and the implementation notes above before starting new work. Continue on the existing branch; do not create another branch.

## Product and architecture decisions (do not change without explicit approval)

- Phase 1 is a single-lab, single-operator, offline-first desktop application for Windows and macOS.
- Excel workbooks in the configured local data directory remain the Phase 1 source of truth. Generated PDFs remain in the local year/month archive.
- Do not introduce PostgreSQL, cloud sync, a message broker, or concurrent multi-computer access in Phase 1.
- Do not introduce SQLite unless the user explicitly changes the approved Excel-only direction. Explain Excel's durability limitations and implement safe serialized/atomic file operations and recoverable error handling instead.
- Multi-Staff Mode remains disabled in the Phase 1 product. Do not expose or activate the runtime switch as part of current work.
- Continue all work on `feature/local-first-multistaff-disabled`. The user explicitly requested no new branch.
- Update this document after each meaningful milestone and commit code plus documentation together where practical.

## Current implementation baseline

- Patient registration/lookup, visits, test orders, billing/payments, sample collection/tracking, result entry/validation, report generation/dispatch, patient history and browser-demo clinical persistence removal are recorded as implemented in the workflow sections above.
- The Admin Center includes centralized Excel-backed audit history, authenticated SSE updates, latest-10 Overview summary and paginated Activity Logs with search and filters.
- The latest Admin Activity pagination work added `GET /api/v1/system/admin/activity/page`, Excel-backed filtering/pagination, bounded scroll area, sticky headers, and documentation. Backend CI and Frontend CI passed on the corresponding commits.
- Do not assume that implementation notes alone prove release readiness. The full clean-install lifecycle still needs a green E2E run.

## Active release-stabilization milestone

**Current milestone: Milestone 1 — Complete workflow stabilization. Do not start storage hardening, backup/restore or desktop packaging until this milestone is completed and verified.**

Work through these tasks in order:

1. Diagnose and fix the failing clean-install Playwright checks without weakening product assertions:
   - Settings test at `e2e/workflow.spec.ts`: locator `getByRole('heading', { name: 'Settings' })` matches both the page heading and the "More settings — Coming soon" heading. Use an exact/landmarked locator for the page title.
   - Synthetic patient lifecycle test: expected CBC test button is missing after entering Test Order. Investigate the E2E-only Test Master workbook fixture created by the clean-install workflow and the backend test-catalog response. Do not add demo test data to production startup. The E2E fixture must explicitly contain the CBC record and expected price/description used by the test, or update the test to match the intended fixture contract.
2. Rerun Frontend CI, Backend CI and clean-install E2E on the latest branch head. Record exact run URLs and results.
3. Run/verify the full registration → visit → order → billing/payment → collection/tracking → result entry → validation/correction/revalidation → report generation/dispatch/revision → patient history workflow from a clean data directory.
4. Audit remaining frontend code for clinical workflow mock/demo/localStorage dependencies. Browser storage may be used for UI preferences and authentication handling, but not as the authoritative store for clinical records. Remove remaining mock dependencies only after tracing their runtime use and backend replacement.
5. Verify backend permission checks at controller/service boundaries for every protected clinical/financial operation; add controller-level authorization tests where missing. Frontend route guards and hidden controls are not security controls.
6. Verify result repository/controller authorization tests and clinical critical-limit configuration assumptions. Critical notifications currently record a manually completed phone call; do not describe them as automated SMS/phone/email delivery. Lab-approved critical limits must be configured before relying on critical alerts.
7. Verify complete audit coverage for consequential actions and document any intentionally unaudited actions. Shared AdminAuditService/SSE only publishes actions that explicitly call the audit service.

## Known latest CI state at checkpoint

- Backend CI passed on commit `b997b6b00507bd210d1d5d586453682ce64381ad`: [run 47383186606](https://github.com/chandan2info/medpath-lab/actions/runs/47383186606).
- Frontend CI passed on commit `f84735ccf5a268527aaf67ed466ce2dc748d5b35`: [run 47383139432](https://github.com/chandan2info/medpath-lab/actions/runs/47383139432).
- Clean-install E2E failed on commit `b997b6b00507bd210d1d5d586453682ce64381ad`: [run 47383186563](https://github.com/chandan2info/medpath-lab/actions/runs/47383186563).
- E2E failure details: Settings heading locator strict-mode violation (two headings matched); synthetic lifecycle could not find the expected CBC test button. The backend service did start successfully and E2E-only workbook preparation completed. Five other tests passed in that run.
- Latest repository head at the time of writing this checkpoint may be newer than the CI commit above; always fetch the current branch head and workflow runs before making changes.

## Remaining Phase 1 milestones after workflow stabilization

### Milestone 2 — Storage foundation hardening

- Configurable local data-root path and safe path/folder validation.
- Workbook manifest and schema-version management, including compatibility checks and safe upgrade behavior.
- Safe Excel write pipeline: per-workbook serialized writes, lock detection, temporary write, reopen/validate, atomic replacement where supported.
- Structured storage health and write status: last successful write, last error, available disk space where supported.
- Explicit failure/retry/recovery behavior for permission denied, locked workbook, corrupted workbook, disk full and interrupted writes.
- Keep Excel-only source-of-truth decision. Do not claim database-grade ACID/crash recovery guarantees.

### Milestone 3 — Backup and recovery

- Timestamped automatic backups and pre-risk-operation backups.
- Include workbooks, PDFs, configuration and system metadata.
- Configurable backup destination, frequency and retention.
- Backup completeness/integrity verification.
- Full restore workflow with pre-restore safety backup and post-restore validation.
- Recovery tests and clear operator guidance.

### Milestone 4 — Settings and Admin integration

- Data Storage & Backup settings UI.
- Show configured data root, storage health, available space, last successful write, last backup, retention and errors.
- Safe data-root change flow: validate target, create/verify backup, ensure no active unsaved workflow, then switch.
- Complete audit coverage for consequential administrative and clinical/financial actions.
- Do not expose nonfunctional controls.

### Milestone 5 — Desktop distribution

- Evaluate and select desktop packaging technology (e.g. Electron/Tauri) based on Angular + local Spring Boot requirements; do not decide without a small proof of concept.
- Bundle or reliably provision the Java runtime and Spring Boot service.
- Start/stop lifecycle management and local-only API binding.
- Windows installer and macOS package/installer.
- Data-folder selection/permissions and upgrade/uninstall behavior.
- Clean install, upgrade, startup, shutdown and uninstall tests on both platforms.

### Milestone 6 — Phase 1 release certification

- Offline clean-install operation.
- Workbook lock/corruption, disk-full, permission and interrupted-write fault tests.
- Automatic backup, integrity verification and full restore.
- Cross-month/year patient and visit relationship validation.
- Report revision/history and PDF checksum validation.
- Business ID, relationships, billing/payment totals and timestamps reconciliation.
- Production credential/configuration audit; no demo credentials or demo clinical persistence.
- Windows/macOS packaged smoke and full workflow tests.
- Publish a release checklist and known-limitations statement.

## Explicitly out of scope for this Phase 1 continuation

- PostgreSQL adapter or Excel-to-PostgreSQL migration.
- Cloud hosting/synchronization or remote access.
- Concurrent multi-staff/multi-computer operation.
- Enabling Multi-Staff Mode.
- External SMS/email/telephony provider integration unless separately approved.

## How to resume in a new chat

Start by reading this continuation checkpoint and the latest commit/CI state on `feature/local-first-multistaff-disabled`. Then continue **Milestone 1, task 1 only**: inspect the clean-install E2E fixture setup and CBC test-catalog response, fix the Settings locator and identify why CBC is missing. Do not jump ahead to Milestone 2. Preserve the existing product assertions and Excel-only single-operator architecture.


## Milestone 1 progress update — 2026-12-04

- Added the Phase 1 continuation checkpoint and ordered milestone plan in commit `5ab98f59e5a379f78c886d298e5ee9a055421447`.
- Inspected the clean-install workflow and confirmed the E2E-only fixture generator creates `Configuration/Test_Master.xlsx`, worksheet `Tests`, with active CBC / Complete blood count / 20,000 paise. The fixture headers match the backend repository's required schema and the backend's configured worksheet name.
- Fixed the Settings E2E locator to match the page title exactly, avoiding collision with the separate "More settings — Coming soon" heading.
- Added a diagnostic assertion to the synthetic lifecycle E2E: capture the first authenticated `GET /api/v1/test-catalog` response and assert it contains an active CBC record before checking the rendered test button. This distinguishes a backend fixture/API problem from an Angular rendering/timing problem without weakening the product assertion.
- E2E diagnostic/test commit: `55d551bae00a45a01d91dc02b3b681be48756e17`.
- The clean-install E2E run for the preceding documentation commit `5ab98f59` was still running at the time of this update. Check the latest branch workflow state before continuing. Do not infer a pass from an in-progress run.
- Next action: inspect the E2E result for commit `55d551b`. If the API assertion fails, fix the backend/catalogue/auth/data-root cause; if it passes but the UI button assertion fails, fix Angular catalogue loading/rendering. Then rerun the clean-install workflow and update this checkpoint with the confirmed result.


## Milestone 1 E2E diagnosis — 2026-12-05

- Inspected clean-install E2E run [47515580942](https://github.com/chandan2info/medpath-lab/actions/runs/47515580942) for commit `6933419`. Backend startup and E2E fixture preparation succeeded; the active CBC catalogue API assertion passed; the CBC test was rendered, selected, and priced at ₹200. The lifecycle then stopped at the Review Order selected-test summary assertion.
- Root cause: the selected-test summary DOM renders the name and ID in adjacent elements without a whitespace text node (actual text: `Complete blood countCBC`). The E2E assertion incorrectly expected a literal separating space. This was a separate assertion from the catalogue button assertion, which had already been corrected.
- Corrected the selected-test summary assertion to use a whitespace-tolerant regular expression. This preserves the requirement that both the CBC name and ID appear and does not weaken the workflow/business assertions.
- Fix committed on the existing branch as `995e39fc94a288e732f7d3144426949ad5f5e94f` (`test(e2e): make selected CBC label assertion whitespace-safe`).
- Validation for this commit is currently running: [Clean-install E2E](https://github.com/chandan2info/medpath-lab/actions/runs/47515955796) and [Frontend CI](https://github.com/chandan2info/medpath-lab/actions/runs/47515955807). Do not mark Milestone 1 complete until the full lifecycle E2E and required backend/frontend checks pass.
- Next action: inspect the new E2E run. If it reaches a later workflow stage and fails, diagnose that stage from the trace/logs and fix the actual cause rather than changing assertions to bypass product behavior.


## Follow-up E2E assertion correction — 2026-12-05

- The first whitespace-tolerant assertion correction was itself incorrectly escaped in the TypeScript regular-expression literal. Run [47515981307](https://github.com/chandan2info/medpath-lab/actions/runs/47515981307) exposed this immediately: Playwright interpreted the expected pattern as containing a literal `\\s`, so it did not match the rendered text. This was a test-code defect, not a product workflow failure.
- Replaced the combined name/ID text assertion with two independent assertions against the Selected tests list: it must contain the CBC display name `Complete blood count` and the catalogue identifier `CBC`. This avoids coupling the test to whitespace between adjacent inline elements while preserving both required content checks.
- Fix committed on the same branch as `260adb90c62c091cc65adf4dd44db979df7cabdc` (`test(e2e): assert CBC summary fields independently`).
- Next action: inspect the clean-install E2E run triggered by this commit. If the lifecycle advances, continue fixing the next genuine failing stage until the full patient-to-report scenario passes. Milestone 1 remains open.


## Milestone 2 implementation — storage-root boundary (2026-12-05)

- Began Milestone 2 as explicitly requested while keeping Milestone 1 open; the clean-install E2E failure is deferred and is not treated as passed.
- Hardened `StorageProperties`: the configured data root is normalized to an absolute path; resolved repository paths reject blank segments, absolute segments and parent-directory traversal; every resolved path is checked to remain under the configured root.
- Added `validateAndPrepareRoot()` to create a missing data directory and verify write access using a temporary file that is removed after the probe.
- Added focused unit tests for normalized resolution, traversal rejection, absolute/blank segment rejection, root creation/write verification and rejecting a regular file as the root.
- This is the first storage-hardening slice only. It does not yet provide startup enforcement, workbook manifest/schema versioning, cross-repository serialized locking, backup/restore, or database-grade crash guarantees.
- Validation status: CI has not yet run for this change. Do not treat the implementation as verified until Backend CI passes.


## Milestone 2 implementation — startup validation and manifest (2026-12-06)

- Added a startup storage initialization runner. The backend now validates/creates the configured local data root and verifies write access before accepting requests.
- Added `System/storage-manifest.json` with application identity, schema version, creation timestamp, configured root and storage mode. New/legacy unmanifested roots receive a manifest; an existing compatible manifest is preserved.
- Added fail-closed compatibility checks: malformed manifests, unknown application identity, missing schema version and unsupported schema versions prevent startup with a clear local-storage initialization error. No automatic schema upgrade or destructive workbook rewrite is attempted.
- Added tests for manifest creation, compatible-manifest preservation, unsupported future schema rejection and malformed-manifest rejection.
- The manifest is an initial storage-format marker, not yet a complete per-workbook schema inventory or migration engine.
- Backend CI for the preceding path-boundary commit `75903b3` passed: [run 47520687303](https://github.com/chandan2info/medpath-lab/actions/runs/47520687303). Clean-install E2E remains failed/deferred: [run 47520687305](https://github.com/chandan2info/medpath-lab/actions/runs/47520687305).
- Validation for this startup/manifest change is pending its own CI run.


## Milestone 2 implementation — shared workbook writer (2026-12-06)

- Added `ExcelWorkbookWriter`, a shared local Excel write pipeline. It serializes writes per normalized workbook path within the JVM and uses a sidecar OS file lock to coordinate cooperating processes.
- Writes are staged in a temporary file in the destination directory, then reopened with Apache POI to confirm the file is a readable workbook with at least one worksheet before replacement. Atomic replacement is attempted first; a same-filesystem replacement fallback is used when atomic moves are unsupported.
- Failed generation or validation deletes the temporary file and leaves the existing workbook untouched. A lock conflict fails with a clear local-storage exception rather than silently proceeding.
- Migrated patient and billing workbook writes to the shared pipeline as the first two repository integrations. Other repositories still use their existing write paths and must be migrated in subsequent slices.
- Added tests for valid workbook creation/reopen, invalid workbook preservation, sidecar lock conflict and successful replacement.
- Backend CI for manifest commit `3d86637` exposed a startup wiring defect: this Spring Boot dependency set did not register an `ObjectMapper` bean. Added an explicit storage ObjectMapper bean in `StorageInitializationConfiguration`; the corrected configuration is included with this shared-writer work.
- CI result on manifest commit: Backend CI [run 47623965798](https://github.com/chandan2info/medpath-lab/actions/runs/47623965798) failed because `StorageManifestService` could not autowire `ObjectMapper`. Clean-install E2E [run 47623965795](https://github.com/chandan2info/medpath-lab/actions/runs/47623965795) was still in progress at last inspection; it remains deferred and does not gate this user-directed storage work.
- Validation for the corrected startup wiring and shared-writer integrations is pending CI on the current commit.
- Limitations: the sidecar lock coordinates only processes using this writer; an external spreadsheet editor may still hold the workbook itself. File replacement can fail on platforms that prevent replacing an open workbook; the old file is not intentionally deleted first. This pipeline improves write safety but is not an ACID transaction or universal power-loss recovery mechanism.


## Milestone 2 implementation — clinical repository writer migration (2026-12-06)

- Migrated Test Order, Visit, Specimen, Result and Report register workbook writes to the shared `ExcelWorkbookWriter`.
- The shared pipeline now covers Patient, Billing, Test Order, Visit, Specimen, Result and Report register workbooks.
- Repository row/sheet serialization and domain schemas are retained; only the persistence boundary is centralized.
- Result and report workbook writes now receive the same per-path JVM lock, sidecar process lock, temporary generation, POI reopen validation and replacement behavior as Patient/Billing.
- PDF report files are intentionally not routed through the Excel writer; PDF rendering/archive is a separate artifact pipeline and needs its own atomic-write/verification work.
- Admin audit, test catalogue/package, dashboard alert and critical notification workbooks remain to be assessed and migrated. Legacy workbook migrations and any non-Excel file writes are not covered by this commit.
- Validation is pending Backend CI on this commit. The previous shared-writer integration commit `bc5e75a` has Backend CI passing: [run 47624273715](https://github.com/chandan2info/medpath-lab/actions/runs/47624273715). The clean-install E2E remains deferred; its run [47624273708](https://github.com/chandan2info/medpath-lab/actions/runs/47624273708) was still in progress at last inspection.


## Milestone 2 implementation — remaining operational workbooks (2026-12-06)

- Migrated Dashboard Alert and Critical Notification workbook writes to `ExcelWorkbookWriter`.
- Shared writer coverage now includes Patient, Billing, Test Order, Visit, Specimen, Result, Report Register, Dashboard Alert and Critical Notification workbooks.
- Test catalogue import remains a separate write path because it validates and imports an operator-supplied workbook while preserving the workbook's existing sheets and formatting. It needs a dedicated integration that does not reconstruct or discard operator workbook content.
- Test Package repository is read-only and uses the Test Master workbook owned by the catalogue import flow; no independent writer was found there.
- PDF report generation remains outside the Excel writer and will require a separate safe artifact-write path.
- Validation for this commit is pending Backend CI.


## Current continuation checkpoint — 2026-12-06 (supersedes older resume instructions)

The older Milestone 1-only resume instructions above are historical. The user explicitly deferred the CBC clean-install E2E failure and authorized continuing Milestone 2 storage hardening on the existing branch. Keep Milestone 1 open; do not silently weaken assertions or mark the lifecycle complete.

### Verified latest branch state

- Branch: `feature/local-first-multistaff-disabled` (continue on this branch; do not create another branch).
- Latest commit: `a5ac76fa8609dfd2bc8cdb9880d2a98ff1d36350` — `refactor(storage): migrate operational workbooks to shared writer`.
- Backend CI for preceding commit `11301eedf8badca2d51124b4afdb4ca6f17a5006`: passed, [run 47624510173](https://github.com/chandan2info/medpath-lab/actions/runs/47624510173).
- Backend CI for latest commit `a5ac76f`: passed, [run 47624604513](https://github.com/chandan2info/medpath-lab/actions/runs/47624604513).
- Clean-install E2E for latest commit `a5ac76f`: failed, [run 47624604540](https://github.com/chandan2info/medpath-lab/actions/runs/47624604540). This is the known deferred Milestone 1 workflow failure, not a storage-backend CI failure.

### Pending work — ordered

1. **Test Master import safe-write integration.** Catalogue import preserves operator-supplied workbook sheets and formatting, so it must stage the uploaded workbook, validate the complete workbook and package/test references, then replace through a safe generic-file writer/validated replacement path without rebuilding or losing existing sheets.
2. **Storage health reporting.** Add an internal status service tracking last successful workbook write, last failure with sanitized diagnostic, and usable disk-space information where supported. Expose only safe operational status to an authorized administrator; do not reveal local filesystem paths or secrets.
3. **Fault and recovery tests.** Cover competing writer lock, replacement failure, permission denial, malformed/corrupt workbook, failed serialization, temporary-file cleanup and preservation of the previous workbook. Document platform-specific behavior when Excel or another external process has a workbook open.
4. **PDF artifact safety.** Give generated report PDFs a separate safe write/verification pipeline (temporary file, PDF validation, replacement, cleanup). Do not send PDFs through the Excel workbook writer.
5. **Backup/restore and recovery design.** Define operator-visible backup, restore validation, retention and recovery behavior for Excel workbooks and PDF archive. Preserve the single-computer/single-operator local-first model; no cloud sync or concurrent multi-computer access in Phase 1.
6. **Milestone 1 E2E stabilization.** When the user asks to resume it, repair the deferred Settings/CBC/workflow assertions based on the failing trace, then pass the full clean-install patient-to-report lifecycle without weakening product assertions.
7. **Desktop packaging/release readiness.** After storage recovery and workflow verification, validate clean install, configured data directory, permissions, app startup/shutdown, update/upgrade behavior and Windows/macOS packaging.

### Current shared-writer coverage

Patient, Billing, Test Order, Visit, Specimen, Result, Report Register, Dashboard Alert and Critical Notification workbooks use `ExcelWorkbookWriter`. Test Package repository is read-only. Test Master catalogue import is the remaining known workbook mutation path outside the shared writer. PDF writes are a separate non-Excel artifact path.

### Scope and release gates

- Phase 1 remains local Excel source-of-truth, single lab and single operator. Multi-Staff Mode remains disabled.
- No PostgreSQL, SQLite, cloud sync, broker or multi-computer concurrent writes in this phase.
- Shared writer reduces partial-write risk but does not provide ACID transactions or universal power-loss recovery.
- Do not declare Milestone 1 complete until clean-install E2E passes. Do not declare storage hardening complete until import, fault tests, health reporting and PDF safety have been implemented and CI-verified.


## Test Master import safe-write integration — 2026-12-06

- Updated `ExcelTestCatalogRepository.replaceFromUpload` to validate the uploaded Test Master workbook before any replacement.
- The validated workbook is now written through `ExcelWorkbookWriter`, inheriting per-path JVM serialization, sidecar process locking, temporary-file staging, Apache POI reopen validation and replacement behavior.
- The original uploaded workbook is retained as the content source for the write; additional worksheets, styles, package mappings and operator-maintained content are not reconstructed or intentionally discarded.
- Added tests for preserving additional worksheets and styles, and for ensuring invalid uploads leave an existing configured workbook byte-for-byte unchanged.
- This does not add a schema migration or package-mapping validator beyond the existing repository validation. It preserves the workbook structure as supplied and validates the Tests sheet contract and rows.
- Backend CI validation is pending for this commit. Clean-install E2E remains a separate deferred Milestone 1 release gate.


## Storage health reporting — 2026-12-06

- Added process-wide, path-free write outcome telemetry to the shared Excel writer: last successful write timestamp and last failure timestamp with a sanitized operational hint.
- Added `GET /api/v1/system/storage/health`, protected by `SETTINGS_MANAGE`. It reports LOCAL_EXCEL mode, whether the configured data directory is available, check time, write timestamps, sanitized last failure and usable disk space when the operating system exposes it.
- The health endpoint does not return the configured directory path, workbook names, raw exception text or secrets. Disk-space telemetry is optional and returns null when unavailable.
- Added service tests for available/unavailable roots and sanitized write status, plus controller tests for administrator-only access.
- The status is process-local and resets when the backend restarts; it is operational telemetry, not a persistent audit history. It reflects writes routed through the shared Excel writer only.
- Backend CI validation is pending. Clean-install E2E remains a separate deferred Milestone 1 gate.


## Storage health and fault-test progress — 2026-12-06

- Storage health implementation commit `a1b8564` passed Backend CI: [run 47635747573](https://github.com/chandan2info/medpath-lab/actions/runs/47635747573).
- Clean-install E2E for the preceding Test Master import commit `6d9b50e` failed: [run 47635576313](https://github.com/chandan2info/medpath-lab/actions/runs/47635576313). This is the explicitly deferred Milestone 1 lifecycle gate.
- Added writer fault tests for interrupted content generation, temporary-file cleanup, zero-worksheet output rejection and preservation of the previously committed workbook. These tests are pending Backend CI.
- Platform-specific permission-denied and external Excel file-handle replacement behavior still require validation on Windows/macOS; tests must not assume POSIX permission semantics or that every OS permits replacing an open file.


## PDF artifact safe-write pipeline — 2026-12-06

- Added a dedicated `PdfArtifactWriter` for generated report PDFs; PDF bytes are no longer written through ad-hoc temp/move logic in the report repository.
- The writer serializes writes per target path in the JVM, uses a sidecar OS lock for cooperating processes, stages to a same-directory temporary file, forces staged file contents, validates the `%PDF-` header and trailing `%%EOF` marker, then replaces the target atomically when supported.
- Failed generation/validation/locking cleans the staged temporary file and preserves the previous PDF when replacement has not completed. The writer contributes sanitized outcomes to the storage health snapshot.
- Added tests for successful replacement, invalid-PDF preservation/temp cleanup and sidecar lock conflicts.
- PDF signature validation checks structural markers, not full PDF conformance or rendering correctness; a separate PDF parser/renderer validation would be needed for stronger guarantees.
- Backend CI validation is pending this commit. Clean-install E2E remains the deferred Milestone 1 gate.


## PDF pipeline CI result — 2026-12-06

- Backend CI for PDF safe-write commit `6db4504f55f11eed4d47e536494416c5cd0eb274` passed: [run 47635971112](https://github.com/chandan2info/medpath-lab/actions/runs/47635971112).
- Clean-install E2E for this commit was still in progress at the time of this checkpoint; do not infer a result.
- Backend CI for the preceding interrupted-write fault-test commit `757f969701cc26a5a80f9e85a08c621ff0843970` passed: [run 47635842683](https://github.com/chandan2info/medpath-lab/actions/runs/47635842683).


## Local backup and restore preflight — 2026-12-06

- Added administrator-only local backup endpoints under `/api/v1/system/storage`: create backup and list existing backups.
- Backup archives include regular files beneath the configured data root while excluding the backup directory itself, sidecar lock files and transient temporary files. The archive is staged in the Backups directory and promoted only after ZIP creation completes.
- Added administrator-only multipart restore-archive validation. It validates ZIP entry paths (including traversal/absolute path rejection), entry count, expanded-size limit and MedPath storage manifest identity/schema version.
- Restore validation is deliberately non-destructive: it does not extract or activate an archive and does not overwrite live data. Applying a restore while the backend is running is not supported. A separate desktop maintenance/restart workflow is required before a validated archive can become active.
- Added tests for backup creation, exclusion of transient files and backup recursion, compatible archive validation, Zip Slip rejection and missing-manifest rejection.
- Backup retention, backup export/download, scheduled backups, restore staging/activation, full Windows/macOS validation and disaster-recovery drills remain pending.
- Backend CI and clean-install E2E for commit `1613ca3` are pending; the known Milestone 1 E2E failure remains deferred and is not treated as a storage pass.


## Backup export and retention — 2026-12-06

- Added administrator-only backup download at `GET /api/v1/system/storage/backups/{fileName}`. The service accepts only generated MedPath backup filename patterns and resolves the file beneath the configured backup directory; arbitrary paths are rejected and missing backups return not-found.
- Added automatic retention of the 10 newest generated backups after a new backup has been successfully promoted. Older generated backups are pruned; unrelated files are not selected.
- Added tests for retention count and strict filename/path validation.
- Corrected filename regex escaping in the follow-up fix commit `0169113`; verify the exact final source and CI result before treating this work as complete.
- Backup download and retention implementation is committed in `d03f9d6` with regex correction in `0169113`. Backend CI for these commits is pending. The clean-install E2E remains the known deferred Milestone 1 failure.
- Restore remains preflight-only. Applying a restore still requires a dedicated maintenance-mode workflow that stops the application, stages and validates all content, creates a pre-restore safety backup, then activates with rollback capability.


### Backup export/retention validation update

- Backend CI for corrected backup export/retention commit `36b7a4e` passed: [run 47637198467](https://github.com/chandan2info/medpath-lab/actions/runs/47637198467).
- The earlier commit `d03f9d6` exposed a filename-regex escaping defect in the retention matcher; the 10-backup retention test observed 11 files. Corrected the Java regex in commit `0169113`; the corrected source is included in `36b7a4e`, whose Backend CI passed.
- Clean-install E2E run [47637198453](https://github.com/chandan2info/medpath-lab/actions/runs/47637198453) was still running at this checkpoint; do not infer a pass. The deferred Milestone 1 lifecycle gate remains open.
- Current backup scope: create/list/download, retain newest 10, and validate restore archives without activating them. Restore activation/rollback remains deliberately unimplemented pending a safe offline maintenance workflow.


## Restore preparation boundary — 2026-12-06

- Added administrator-only `POST /api/v1/system/storage/restore/prepare`. It accepts a backup archive, enforces a 512 MiB compressed upload limit, runs the existing ZIP path/entry-count/expanded-size/manifest preflight, and atomically stages the validated archive beneath `Backups/Restore-Staging/` using a server-generated plan ID.
- The response explicitly reports `STAGED_NOT_ACTIVATED`; the running service does not extract archive entries or replace active workbooks/PDFs. The existing `/restore/validate` endpoint remains available for a no-persistence preflight.
- This is only the preparation step. Secure extraction into an isolated sibling directory, full staged-content verification, pre-restore backup, offline activation, rollback and a desktop maintenance/launcher integration remain pending. No restore activation or rollback guarantee is claimed by this change.
- The clean-install Milestone 1 E2E failure remains explicitly deferred as requested.


## Offline maintenance process lock — 2026-12-06

- Added `StorageProcessLock`, which acquires an operating-system file lock at the configured data root for the lifetime of the Spring Boot backend.
- Spring storage initialization now depends on this lock, so the backend cannot initialize and serve against a data directory already owned by another backend/maintenance process. The lock is released during application-context shutdown.
- Added a test proving that a second owner is rejected while the lock is held and that ownership can be reacquired after release.
- This is a coordination safeguard, not yet a restore activator. A future offline maintenance command must acquire the same lock before extraction/activation. It must also perform isolated extraction, full archive validation, pre-restore backup, directory swap, post-activation verification and rollback.
- Do not manually delete the lock file to release ownership; the operating-system lock is released when its owning process exits. The file itself may remain on disk.
- Backend CI result for this commit is pending. Clean-install E2E remains a separate deferred Milestone 1 gate.


## Offline restore activation and rollback — 2026-12-06

- Added `OfflineRestoreService` and the standalone `OfflineRestoreMaintenance` entry point. The maintenance command must run only after the desktop application/backend has been stopped.
- Moved the application process lock file to a sibling path beside the configured data directory. This preserves exclusive OS-level ownership while allowing the data directory itself to be renamed during activation on Windows and macOS.
- Restore acquires the same process lock as the backend; rejects archives larger than 512 MiB; enforces 10,000 entries and 2 GiB expanded data; rejects absolute paths, traversal segments, backslashes and duplicate entry names; extracts only into a generated sibling staging directory; and validates the MedPath manifest before activation.
- The offline extractor also rejects any `Backups/` archive subtree to prevent recursive backup payloads. It rejects both slash- and backslash-based traversal, absolute paths, duplicate entries and paths outside the isolated sibling staging directory.
- The pre-restore ZIP is reopened and every entry is read (including CRC verification) before activation; it must contain the MedPath manifest.
- Staged-content verification reopens every `.xlsx` workbook with Apache POI and checks that it contains at least one worksheet. PDFs are checked for the expected header and EOF marker. This is structural validation, not a clinical/business-data reconciliation or full PDF rendering check.
- Before activation, the maintenance process creates a complete pre-restore ZIP of the current data directory beside it, excluding the Backups subtree and transient lock/temp files. It then renames the active directory to a generated rollback directory and promotes the staged directory. If post-activation verification fails, it removes the failed activation and restores the prior directory. If rollback itself fails, the error explicitly identifies the preserved rollback directory and warns not to restart the application.
- On successful activation, both the pre-restore ZIP and the previous directory are retained for manual recovery; they are not automatically deleted. The process lock is outside the data directory so the directory swap does not move or invalidate the lock.
- Invocation from the `backend/` directory (with the backend fully stopped): `mvn -DskipTests compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java -Dexec.mainClass=com.medpath.lis.common.storage.OfflineRestoreMaintenance -Dexec.args="/absolute/path/to/backup.zip /absolute/path/to/MedPath_Data"`. The second argument is optional; when omitted, `MEDPATH_DATA_DIR` or `./MedPath_Data` is used.
- Added tests for successful activation and retained recovery copies, rejecting unsafe archive paths without modifying active data, staged verification failure, and automatic rollback after post-activation verification failure.
- Directory rename atomicity depends on the local filesystem. When atomic directory moves are unsupported, the implementation uses a same-filesystem move fallback; this is not a universal power-loss atomicity guarantee. Operators should retain external backups and perform restore drills on each supported OS/filesystem before production use.
- Backend CI and clean-install E2E results for this implementation are pending. The known CBC Milestone 1 E2E assertion remains deferred as previously requested.


### Restore implementation CI follow-up

- Offline restore engine, standalone maintenance entry point, process-lock relocation, staged verification, pre-restore backup verification, directory activation and rollback tests are committed on the existing branch. Final backend CI validation is pending the latest test corrections.
- The earlier CI attempts caught and corrected a process-lock exception constructor mismatch, a test-source import newline, and missing test fixture directories. These were implementation/test defects, not successful validation; only the latest green Backend CI run can close this engineering checkpoint.
- Clean-install E2E remains a separate Milestone 1 lifecycle gate and is not being repaired in this restore slice, per the earlier instruction to defer the CBC assertion.

- Backend CI for the offline restore implementation checkpoint `7e599bc` passed: [run 47638720895](https://github.com/chandan2info/medpath-lab/actions/runs/47638720895). Maven `clean verify` completed with 109 tests, 0 failures, 0 errors and 0 skipped.
- Clean-install E2E run [47638720871](https://github.com/chandan2info/medpath-lab/actions/runs/47638720871) was still in progress at this documentation update. It is not counted as a pass; the known CBC Milestone 1 assertion remains deferred.


---

## Desktop Backup & Restore integration — Electron runtime foundation

**Decision:** Adopt Electron as the native desktop shell while retaining Angular as the renderer and Spring Boot as the local backend. This decision was approved on 2026-12-06.

### Initial implementation foundation

- Added a dedicated `desktop/` Electron application so the existing Angular root package and its lockfile are not disturbed.
- Added a hardened BrowserWindow configuration: context isolation enabled, Node integration disabled, sandbox enabled, and a narrow preload bridge.
- Added native backend process lifecycle management, loopback health readiness check, and a configurable local data directory.
- Added a native restore hand-off that accepts only a backend-generated staged archive filename, asks for explicit operator confirmation, stops the backend, invokes a separately packaged maintenance executable, and attempts to restart the backend.
- Added packaging input contracts for the Angular production renderer, backend runtime, and maintenance runtime.
- Added desktop packaging documentation and explicit prohibition on publishing an installer when runtime artifacts are absent.

### Important status and limitations

This is the Electron runtime foundation, **not the completed operator workflow**. The following work remains before production use:

1. Build and package self-contained backend and maintenance binaries for Windows, macOS and Linux; the desktop builder currently expects these release inputs and does not fabricate them.
2. Ensure the backend accepts the desktop environment contract for its port and data directory, binds only to loopback, and exposes the readiness endpoint without exposing management endpoints to the network.
3. Add the Angular Data Management screen and integrate create/list/download/validate/prepare APIs.
4. Add TypeScript declarations and a typed Angular service for the preload bridge; wire the restore plan result to the native restore hand-off.
5. Build automated tests for backend process lifecycle, health timeout, graceful shutdown, invalid staged filename rejection, restore failure and restart behaviour.
6. Validate installer packaging and restore on each supported operating system.

**Safety:** Do not use the Electron shell with production clinical data yet. Do not publish installers until the runtime binaries, API contract, UI integration, and cross-platform restore tests are complete. The existing offline restore engine remains the authority for archive verification, rollback and storage locking.


## Phase 1 release hardening checkpoint — 2026-12-06

### Verified implementation changes

- Backup & Restore is presented inside Admin Center → Data Management. The standalone route and Settings shortcut were removed; access is therefore behind the existing Admin Center administrator route guard, with the backend endpoints independently protected by `SETTINGS_MANAGE`.
- Clean-install E2E failure from commit `37715a9` was traced to an overly strict receipt assertion: the rendered invoice row contains the test name and test code as separate text nodes, not the concatenated string `Complete blood count CBC`. The test now asserts the row count and each expected value independently; no product assertion was removed.
- Electron main-process hardening now denies new-window requests, blocks navigation outside the trusted local renderer URL, and validates that IPC calls originate from the main frame of the expected application window.
- Restore hand-off now consumes a generated staging filename only, verifies that the resolved archive is a regular file within the restore staging directory, and interprets maintenance exit codes conservatively:
  - `0`: restore activated and verified; restart backend and confirm health.
  - `10`: restore failed but original data was preserved/restored; restart backend and report failure.
  - `20`: rollback could not be verified; leave backend stopped and instruct operator to preserve recovery files.
  - Unknown/non-zero exit: leave backend stopped pending recovery verification.
- The standalone maintenance entry point now emits those exit codes. Electron prevents an ordinary application quit while maintenance is running.
- Backend CI passed for commit `71a26b53e7f52698799477a7a901321728bf9c3d`; Desktop Runtime CI passed for the same commit. Frontend CI passed for preceding E2E assertion commit `a7fe7452745f698d30dcf20fe5252bc33a31e244`.

### Still open — do not mark Phase 1 complete

- The clean-install E2E run for `71a26b5` was still running at this checkpoint; its final result must be checked before closing the lifecycle gate.
- The current Electron builder still expects `runtime/backend/medpath-backend[.exe]` and `runtime/maintenance/medpath-maintenance[.exe]`. Those runtime artifacts are not built by the repository yet. The current desktop CI checks JavaScript syntax and installs dependencies; it does not produce or validate Windows/macOS installers.
- A supported production packaging pipeline is still required: backend runtime, separately executable maintenance runtime, bundled compatible Java runtime, Angular production renderer, platform-specific installers and clean-install/upgrade tests. Do not ship the current scaffold as a production installer.
- Storage health reporting exists as an administrator-only API, but operator-facing health, last-write, free-space and backup-status presentation still needs completion and verification.
- Automatic scheduled backups and pre-risk-operation backups have not been verified as implemented. Current local backup behavior is manual creation, listing, download and retention of the newest ten archives.
- Restore verification currently validates the manifest, opens Excel workbooks and checks PDF header/EOF markers. It is not a clinical-data relationship/count reconciliation or full PDF rendering validation.
- Windows/macOS restore, file-lock, permission-denied, disk-full, installer, update and uninstall tests remain platform release gates.

### Latest branch checkpoint

- Branch: `feature/local-first-multistaff-disabled`
- Latest commit at this documentation checkpoint: `71a26b53e7f52698799477a7a901321728bf9c3d`
- Backend CI: passed.
- Desktop Runtime CI: passed.
- Frontend CI: passed on `a7fe7452745f698d30dcf20fe5252bc33a31e244`.
- Clean-install E2E: pending; do not infer a pass.


## End-to-end workflow QA corrections — 2026-12-06

Manual QA findings from the registration, billing, sample collection, tracking, result entry, validation, and reports journey were addressed on `feature/local-first-multistaff-disabled`.

- Patient and specimen API projections now expose the configured business identifiers separately from internal UUIDs. Patient display uses `patientCode`; specimen display uses `accessionNumber`. Internal UUIDs remain the relationship keys for API operations.
- Report projections and generated PDF snapshots use the patient code and specimen accession number. Reviewer output is guarded against leaking serialized user objects or password-hash fields.
- Sample label metadata uses the patient business code.
- Billing completion opens the collection queue with the `To Collect` tab selected; direct navigation to the collection queue retains the normal `All` view.
- Patient visit resume now reloads the persisted order and restores the workflow stage from the visit status: order draft, billing, collection, or lab tracking.
- Sample Tracking no longer renders a duplicate expanded secondary row. The selected sample detail panel contains the available stage actions, including Mark ready and Enter results.
- The redundant Result Entry footer link to the validation queue was removed; the submission confirmation remains the explicit navigation point.
- Result approval now displays an approval/report-generation progress state. Report generation is attempted automatically after approval; a retry action is available only while a report is absent.

Verification at checkpoint:
- Backend CI passed on commit `839efb4f3895abf71a58b3b76b4a1e677c4efa4b`.
- Frontend CI passed on commit `23d4c729baf0993d6a20c9d3982712ceea0805b4`.
- Clean-install workflow E2E on `839efb4f3895abf71a58b3b76b4a1e677c4efa4b` was still running at the time this note was added. Do not treat manual QA or this note as proof of completed E2E verification.
- The UI/API changes preserve UUIDs for internal joins; no existing clinical records are rewritten to replace their primary keys.

## Patient registration duplicate-review UI refinement — 2026-12-06

- Refined the duplicate-candidate warning in the Personal Details step into a compact, clearly structured review panel.
- Replaced the large amber text block and separate per-record buttons with individual candidate rows/cards showing patient name, business patient code (with internal ID fallback), date of birth and gender.
- Each candidate has a clear **Use this patient** action. The secondary **Continue with new patient** action is visually separated from candidate selection.
- Removed the overly broad family-shared-number explanation because the candidate list can include both exact-mobile matches and exact identity matches. The panel now accurately describes them as possible existing patients.
- Added responsive tablet/mobile layouts, compact spacing, visible focus treatment, and larger mobile selection targets.
- Preserved the existing duplicate lookup, exact-match rules, human review/acknowledgement requirement, and final-save guard. No backend API, patient identity, Excel persistence or workflow behavior changed.
- Implementation commits on feature/local-first-multistaff-disabled:
  - HTML: 77feadd850a9a9c92f72665ae58065ba4955531a
  - CSS: dfaae2dd1902e50e5cb1c50ace85a281d4dd942c
- Frontend CI and clean-install workflow E2E were triggered by the HTML commit; both were still running at the time of this note. The CSS follow-up Frontend CI was also running. Do not mark this UI refinement verified until the latest frontend CI completes. The clean-install E2E is a separate lifecycle gate and remains subject to its existing deferred CBC issue.

## Dashboard worklist navigation and business identifier cleanup — 2026-12-06

- Made each Home → Urgent Worklist row an accessible workflow entry point. Selecting a row opens Sample Tracking with `source=workflow` and the specimen's internal key in the route query so API lookups continue to use the stable internal identifier.
- Sample Tracking derives the active status tab from the selected specimen when entered through a workflow link. When an operator enters Sample Tracking directly through the left navigation (no workflow context), the existing All/default view remains unchanged.
- When a contextual specimen action changes its status, the contextual tab follows the updated status. Clearing filters preserves the contextual tab for workflow entry and returns to the normal All view for direct navigation.
- Normalized incoming specimen status values before mapping them to UI statuses, including normalized ready-for-entry aliases, so casing/separator differences do not silently classify a received specimen as pending.
- Replaced the Home worklist's displayed `sample.id` with `accessionNumber`. Sample Tracking rows, details and print labels now use accession numbers only; internal specimen UUIDs remain available for API routing and joins.
- Removed internal patient UUID fallbacks from the Home patient-search/details popup, registration success and duplicate-review surfaces, and shared Patient Card/details popup. If a business patient code is absent, the UI shows a neutral unavailable label rather than an internal UUID.
- The specimen UI projection now exposes only `patientCode` as its display patient identifier and does not fall back to the backend patient UUID. Tube labels also avoid constructing a visible identifier from an absent accession number.
- No database keys, Excel records, backend contracts or persisted clinical identifiers were changed.

Implementation commits on `feature/local-first-multistaff-disabled`:
- Home worklist navigation and sample business-code display: `b1b3dd9aed708a631697bff4ba035a816213b51e`, `270c6fb44d42ef98e97338d3abd29d7bdc2bbe51`, `06d856cc5d5399e086cc937e45b3c64021bbaf1b`.
- Specimen projection and contextual status behavior: `30c38431071c55cce6c42382dd2b806c82f8cd0e`, `f4207b71cceaca135c2f399dbe90388ae9be2b75`, `721ea25badcc6b09d9887180da7d6f8768b5a1fb`, `f40111224367ff284fb072e66ebf09694ce05dae`.
- Patient/sample display cleanup: `bef9412a34aecbe57a7fe5647a0910bfdbec4729`, `c848ba0f417e178aafff6e7668058438813ec029`, `1e44b6fbe2cb775feafd8d7f99a547d8d793aa94`, `e635dea098751cb9362c3688b1447a43843be155`.
- Frontend CI passed for the Home type-import follow-up (`5d496c8`) and the specimen status-normalization commit (`f401112`); the latter run is [47650044202](https://github.com/chandan2info/medpath-lab/actions/runs/47650044202). Clean-install workflow E2E run [47650044132](https://github.com/chandan2info/medpath-lab/actions/runs/47650044132) was still running at the latest check.
- The prior duplicate-review UI E2E runs `47649069661` and `47649073611` completed with failure at `e2e/workflow.spec.ts:207`: the test timed out looking for the invoice-row **Collect payment for invoice** button. Six other tests passed. This is a billing-workflow E2E failure, not evidence of a regression in the duplicate-review panel; it remains open and must not be marked green.

## Backend-wide business identifier and UUID display audit — 2026-12-06

All backend API DTOs and the frontend consumers for Patient, Visit, Order, Billing, Specimen, Result, Report, Authentication/Staff, Dashboard, and Patient History were reviewed on `feature/local-first-multistaff-disabled`.

### Identifier contract

- UUIDs remain the immutable internal keys used by persistence, joins, optimistic concurrency, and API resource operations. They are not replaced with display codes.
- Operator-facing identifiers are exposed separately: patient code (`PAT-...`), visit code, order code (`ORD-...`), invoice number (`INV-...`), payment reference (`PAY-...`), specimen accession (`SMP-...`), report number (`RPT-...`), and staff code (`STF-...`).
- Staff response/profile/authentication projections keep `userId` for internal operations and expose `staffCode`. `StaffServiceImpl` now preserves the persisted staff code through role, status, and password updates.
- `OrderDto` now includes patient name and patient code in addition to internal patient/visit keys and business order/visit codes. This also removes the billing worklist's former `Patient <UUID>` fallback when the specimen has not yet been collected.
- `ReportDto.patientId` now correctly contains the internal patient key, while `patientCode` carries the operator-facing code. The reports frontend consumes `patientCode` rather than relying on the ambiguous `patientId` field.
- `Payment` and `PaymentDto` now expose a distinct persisted payment reference. The Excel Payments sheet appends a `paymentReference` column; existing rows without one are migrated to `PAY-...` references. Migration writes occur only after the source workbook is closed to support Windows file replacement semantics.
- A shared `ActorDisplayName` resolver is used by Result, Report, Dashboard acknowledgement, and Test Catalog audit controllers. It resolves a safe username/display-name plus staff code and never serializes an unknown principal. This prevents `MedPathUser.toString()` (which can contain UUID and password-hash fields) from being stored as reviewer/audit text.
- Patient History still uses internal keys for its record joins, but its UI projection now displays order codes and payment references. Specimen accessions, invoice numbers, patient codes, and report numbers remain the visible references.

### Frontend corrections

- Billing payment dialog and invoice table display patient code and invoice number; internal order/patient UUIDs remain only in the data model for joins and API calls.
- Result Validation queue and Review Results dialog display patient code, specimen accession, and order code. Missing accessions use a neutral unavailable label rather than falling back to the specimen UUID.
- Reports list/detail display patient code.
- Patient History displays order code and payment reference instead of internal order/payment UUIDs.
- Staff Management displays the persisted staff code.
- Payment confirmation feedback now uses the clear success phrase `Payment recorded successfully`.
- Result approval no longer starts a background refresh that could race with report generation and overwrite the just-generated report list with a stale response. Report presence is checked using both the specimen relationship and the result-set relationship, preventing a generated report from appearing as missing in the validation queue.

### Regression coverage and CI

- Added a staff-service test proving the staff code survives role, status, and password changes.
- Added `ActorDisplayNameTest` to ensure operator labels do not contain internal UUIDs, serialized principal text, or password hashes.
- Extended billing repository tests for stable payment references and legacy payment-reference migration.
- Backend CI passed for the payment-reference migration test commit `0647763add7fa032ad604b63bea415809c291ad4` (run `47659051205`).
- Frontend CI passed for the payment-success feedback commit `b3aca2f56f5bd14f32fc696551117a551c2c5021` (run `47658956650`).
- Clean-install workflow E2E runs `47658956665` and `47659051213` were still running at the time this checkpoint was written. The earlier E2E run `47658600356` reached payment confirmation but failed because the UI success text did not contain the phrase expected by the test; the message has been corrected and the newer runs are the verification gate.

All changes in this checkpoint are on `feature/local-first-multistaff-disabled`. No other branch was modified. No clinical record primary keys or existing patient/order/specimen UUIDs were rewritten.

## Result correction status synchronization — 2026-12-06

- Clean-install E2E progressed beyond the billing flow after adding the order patient-name projection and aligning payment success feedback. It then exposed that returning a submitted result did not move the specimen into the existing `correction-required` queue state.
- Added the specimen status `correction_required` and action `return-for-correction`. A result return now moves its specimen into that state; resubmitting the corrected draft moves it back to `results_entered`.
- Sample Tracking already supported the `correction-required` presentation and Enter Results action; the API status type and status label mapping now explicitly include this state.
- `ExcelSpecimenRepositoryTest` now covers results-entered → correction-required → results-entered → report-generated → dispatched transitions.
- Backend CI passed for the specimen correction transition test commit `680835b3e3a37624a63fa42df03ec4591722f929` (run `47659528927`). Frontend CI passed for the matching status projection commit `697392ef8c5e869c3679dd8fe05540f067e3c3a7` (run `47659574109`).
- Clean-install E2E run `47659574046` was still running at the time of this checkpoint. Earlier E2E run `47659258122` failed at the newly identified correction-status assertion before this fix; the current run is the verification gate.

## Patient search, Patient History modal, and report template restoration — 2026-12-06

### Home patient search

- Changed the Find Patient input from native `type=search` to text with search input mode so Chromium no longer renders its own inline clear glyph.
- Increased text size to 14px and added horizontal input padding. The single app-owned clear button is red with a clear hover state.
- Added Playwright coverage for input type, font size, padding, clear-button color, and clearing the query.

### Patient History modal

- Promoted the patient details overlay to the browser top layer using the manual Popover API. This avoids clipping and stacking-context conflicts with the sticky header, navigation sidebar, and transformed application content.
- Kept the existing patient history content and tabs intact; adjusted modal sizing to use viewport dimensions.
- Added Playwright assertions that the patient dialog opens and remains within the viewport.

### Report PDF and print

- Restored the operator-facing Save as PDF flow to open the existing branded report-sheet preview. The final Save as PDF action prints that same HTML report template with the selected page preferences.
- Restored Print to call the browser print path for the report sheet, using the existing `@media print` rules to hide application chrome and preserve the approved report template.
- The previous implementation downloaded/opened the backend's compact archived PDF directly. That bypassed the branded report template and caused the visual difference reported by the operator.
- The uploaded archived PDF also showed the internal order UUID and degraded micro/superscript unit characters. New archived PDFs now resolve the order business code through `OrderRepository` and normalize common clinical symbols for the built-in PDF font.
- Existing archived PDF files are immutable historical snapshots and are not overwritten. The restored UI Save as PDF and Print actions use the branded HTML template for the selected report, including historical reports.
- Added frontend unit coverage and Playwright checks for the branded PDF preview and print action.

### E2E result-queue refresh correction

- The result-entry queue now refreshes the result index first and then reloads specimens. This sequencing ensures the queue recomputes using the latest returned result status instead of reading a stale cache while specimen rows refresh.
- The previous clean-install E2E run exposed a returned-result row missing after validation. The queue refresh was updated to resolve that cache-ordering issue.

### Verification status

- Backend CI passed for the PDF renderer/order-code changes (run `47660719248`).
- Frontend CI passed for the report export restoration and test fixture updates (run `47660805317`).
- Clean-install E2E run `47660954529` included the home search, patient modal bounds, and report PDF/print checks and was still in progress when this note was written.
- The latest sequential queue-refresh change and complete E2E suite are being verified by the newer runs on the same branch.

All changes remain on `feature/local-first-multistaff-disabled`. The existing clinical report content and result values were not changed.

## Analytics dashboard implementation — 2026-12-06

### Product and UI
- Replaced the previous dense analytics composition with the approved MedPath dark-theme layout: analytics heading and filters, six KPI cards, mixed sample-volume/TAT chart, specimen workflow donut, workflow funnel, revenue/collections, top tests, referring sources, and operational alerts.
- Added responsive layouts for desktop, tablet, and mobile. The page retains the shared MedPath card, button, typography, and theme-token conventions.
- Added date range selection (Today, 7 Days, 30 Days, Quarter), active test-department selection, refresh, loading/error/empty states, and CSV export of the current KPI summary.
- All chart series are populated from the analytics API response; no visual demo metrics or invented trend values are inserted by the frontend.

### Backend aggregation and API
- Added `GET /api/v1/analytics/summary?from=YYYY-MM-DD&to=YYYY-MM-DD&department=all`.
- Added the `ANALYTICS_READ` permission. It is available to Administrator, Receptionist, and Billing Operator roles, matching existing billing-read access; Pathologist and Lab Technician remain excluded from aggregate financial analytics.
- The Angular Analytics route now enforces `ANALYTICS_READ` and the sidebar hides Analytics for profiles without the permission, matching the backend endpoint authorization.
- Added Analytics DTO, service contract, implementation, and controller under the `analytics` module. Aggregation reads existing Billing, Order, Visit, Specimen, Result, and Test Catalog domain services; it does not create a duplicate analytics workbook or browser-side data store.
- Date windows are validated (maximum 367 inclusive days). Order/sample/referral/test metrics use the selected date window. Payments use their recorded timestamp in the selected window; outstanding dues are a current balance snapshot. Department filters apply to order, specimen, and linked invoice populations.
- Payment aggregation uses a new `BillingService.paymentHistoryForInvoices(Set<String>)` query so Excel payment rows are read in one workbook pass rather than once per invoice.
- Workflow status counts are derived from specimen state and the Result validation queue. Reports delivered are derived from specimen dispatch state and dispatch timestamp. Critical result sets use persisted critical classifications.
- Turnaround values use actual collected/status-changed timestamps, not day-rounded estimates. Trend buckets return sample counts and average TAT where completed specimen timestamps exist.

### Tests and CI
- Added `AnalyticsServiceImplTest` covering selected-period settled payment aggregation, current outstanding balance, and date-range validation.
- Backend CI passed on commit `201b5f84092c5621091f72b70f36e9b95a0730a0` (run `47665698730`).
- Earlier frontend CI passed after the redesigned dashboard template and mixed chart changes (run `47665424024` for commit `65059d4a9d0f005ea33cd436a505e1bef11eef08`). The final CSV line-ending adjustment is included in commit `8d9bd73408bf3f04caecbda10ef90f631ff98faf`; its latest workflow verification remains pending.
- Clean-install workflow E2E is running for the analytics integration and remains a final verification gate.

### Semantics and known constraints
- Order collection rate is specimens received divided by orders created in the selected period, capped at 100%; it is not a financial collection ratio.
- Outstanding dues are current unpaid balances and therefore intentionally do not decrease when the historical date window changes.
- Top referring source value represents order value, not recognized revenue. Test ranking is based on ordered test IDs.
- TAT is only reported for specimens with both collection and completion timestamps. Missing source timestamps are excluded rather than fabricated.
- Department grouping currently uses the active Test Catalog category as the department dimension. If the lab later requires a separate configurable department master, that should be introduced as its own domain feature.

All analytics changes are on `feature/local-first-multistaff-disabled`. No other branch was modified.
