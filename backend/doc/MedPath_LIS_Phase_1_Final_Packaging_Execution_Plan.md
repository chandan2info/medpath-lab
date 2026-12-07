# MedPath LIS Phase 1 — Final Desktop Packaging & Release Execution Plan

**Status:** Approved execution order  
**Target branch:** `feature/local-first-multistaff-disabled`  
**Repository:** `chandan2info/medpath-lab`  
**Plan date:** 2026-12-06

## 1. Purpose and release rule

This document is the final ordered execution checklist for turning the current MedPath LIS Phase 1 application into installable Windows and macOS desktop releases.

Execute the stages in order. Do not skip a stage or mark it complete until its acceptance criteria have been verified and the evidence is recorded in this document and the Phase 1 plan.

**Release gate:** Phase 1 is not complete merely because CI is green or installer files have been generated. Both operating-system installers must be installed and tested on their respective operating systems, including offline operation, data persistence, backup, restore, and upgrade/data-preservation checks.

## 2. Fixed Phase 1 architecture and constraints

The following decisions are fixed for this release:

- Desktop shell: Electron.
- Frontend: Angular production build, packaged inside Electron.
- Backend: Spring Boot local backend.
- Java runtime: Java 21, bundled with the desktop application so operators do not need to install Java or Maven.
- Storage: local-first Excel workbooks and local PDF archives.
- Operating mode: single-operator mode by default; Multi-Staff Mode remains disabled for Phase 1.
- Network: core lab workflows must operate offline; the local backend must not be exposed as a public service.
- Phase 2 PostgreSQL/cloud migration is out of scope.
- Operators must not need terminal, Maven, Node.js, or Java commands.
- Existing clinical data must not be deleted or overwritten during application upgrade or uninstall.
- Restore and recovery tests must use synthetic test data in isolated temporary directories, never production clinical data.

Keep all work on `feature/local-first-multistaff-disabled` unless an explicit project decision changes the branch.

## 3. Ordered execution checklist

### Stage 0 — Establish the release baseline

- [ ] Confirm the target branch and record its latest commit SHA.
- [ ] Confirm the working tree/PR changes intended for release are committed.
- [ ] Review the current Phase 1 plan and reconcile stale checklist items with the actual implementation.
- [ ] Record the exact CI run URLs and commit SHAs used as release evidence.
- [ ] Confirm no unresolved critical/high-severity defect is being silently carried into packaging.

**Acceptance criteria**
- A single, identified commit is the packaging baseline.
- Release evidence refers to that exact commit or clearly identifies the latest relevant code commit.
- Any known limitation is documented rather than marked complete.

### Stage 1 — Close CI and clean-install E2E gates

Run and verify the following GitHub Actions workflows for the release candidate:

- [ ] Backend CI — Java 21 build and `mvn clean verify`.
- [ ] Frontend CI — dependency install, browser-storage audit, Angular development build.
- [ ] Desktop Runtime CI — Electron main/preload validation and desktop dependency installation.
- [ ] Clean-install workflow E2E — isolated backend, clean Excel data directory, Playwright browser workflows.

**Acceptance criteria**
- All four workflows finish with a successful conclusion for the release candidate's relevant code.
- E2E executes the full intended clean-install workflow assertions; a started or in-progress run is not a pass.
- Any failure is fixed and the affected workflow is rerun. Do not weaken business assertions merely to obtain a green run.
- If a workflow did not run because of path filters, trigger it through a supported workflow dispatch or a meaningful change to a watched path; do not describe an older run as a run on the current commit.

### Stage 2 — Produce production backend and maintenance artifacts

- [ ] Inspect the backend Maven build and select a supported packaging approach for the normal Spring Boot service.
- [ ] Produce the executable Spring Boot backend artifact.
- [ ] Produce a separately launchable restore-maintenance artifact. Do not assume a class inside Spring Boot's nested `BOOT-INF` layout can be launched with an ordinary `java -cp backend.jar` command.
- [ ] Ensure the maintenance artifact includes all required dependencies and preserves the documented restore exit-code contract:
  - `0`: restore completed and verified.
  - `10`: restore failed but the original data was preserved/restored.
  - `20`: rollback failed; backend must remain stopped.
- [ ] Add artifact versioning and deterministic output names.
- [ ] Verify both artifacts start/run using the intended launch commands in a clean environment.
- [ ] Verify backend health checks, graceful shutdown, process failure handling, and maintenance process exit handling.

**Acceptance criteria**
- The backend starts from the packaged artifact, not from Maven.
- The maintenance process runs independently with all required dependencies.
- No developer-only paths, local machine assumptions, or unbundled dependencies are required.
- Restore status handling remains fail-safe; unknown or unsafe outcomes do not automatically restart the backend.

### Stage 3 — Bundle the Java 21 runtime

- [ ] Select and document the supported Java 21 runtime distribution and licensing notices.
- [ ] Bundle the correct runtime for each target OS and CPU architecture.
- [ ] Ensure Electron launches the bundled backend and maintenance process using the bundled runtime.
- [ ] Do not depend on a system-wide Java installation or a `JAVA_HOME` configured by the operator.
- [ ] Verify runtime paths containing spaces and non-ASCII characters.
- [ ] Verify application startup and shutdown when the runtime is bundled.

**Acceptance criteria**
- A clean Windows/macOS test machine without Java installed can launch MedPath LIS.
- Runtime files are included in the installer and resolved using packaged-resource paths.
- The runtime license/notice files are included in the distribution.

### Stage 4 — Build and verify the Angular production renderer

- [ ] Run the production Angular build using the repository's supported production configuration.
- [ ] Resolve all build errors and review CSS budget warnings/errors rather than ignoring them.
- [ ] Package the generated browser renderer in the Electron application at the exact path expected by the desktop main process.
- [ ] Verify routing, static assets, fonts, icons, and lazy-loaded chunks in packaged mode.
- [ ] Verify the packaged renderer cannot navigate to untrusted external pages and that IPC remains restricted to the trusted renderer.
- [ ] Verify API base URL and local backend connection work in packaged mode.

**Acceptance criteria**
- The packaged Electron app loads the production renderer without a development server.
- No missing assets, broken routes, browser console errors that affect workflows, or development-only URLs remain.
- Electron security checks remain enabled.

### Stage 5 — Configure platform-specific Electron packaging

- [ ] Configure Windows NSIS installer output.
- [ ] Configure macOS DMG installer output.
- [ ] Confirm application name, product identity, version, icons, metadata, and output names.
- [ ] Include renderer, backend, maintenance utility, Java runtime, required configuration, and license notices.
- [ ] Exclude source maps, test fixtures, synthetic E2E workbooks, developer tools, secrets, and local machine data.
- [ ] Configure application data directories outside the installation directory.
- [ ] Configure installer upgrade behavior so an upgrade does not overwrite user data.
- [ ] Configure uninstall behavior so user data is preserved by default and any destructive removal is explicit and clearly disclosed.
- [ ] Review macOS signing/notarization and Windows code-signing requirements; document whether release artifacts are signed or unsigned. Do not imply unsigned artifacts are signed.

**Expected release artifacts**
- Windows: `MedPath-LIS-Setup.exe`
- macOS: `MedPath-LIS.dmg`

Artifact names may be version-suffixed in the actual release pipeline, for example `MedPath-LIS-Setup-<version>.exe` and `MedPath-LIS-<version>.dmg`.

**Acceptance criteria**
- Each platform artifact is generated on a compatible platform runner.
- Installer contents are verified; placeholder backend or maintenance files are not accepted.
- The installer does not include real patient data or credentials.

### Stage 6 — Create the cross-platform GitHub Actions release pipeline

- [ ] Add a dedicated release workflow, separate from the lightweight Desktop Runtime CI.
- [ ] Use a Windows runner to build the Windows installer.
- [ ] Use a macOS runner to build the macOS installer.
- [ ] Pin and cache toolchain/dependency versions where appropriate.
- [ ] Build from a tagged/approved release commit.
- [ ] Upload installers and build metadata as workflow artifacts.
- [ ] Publish a GitHub Release only from an explicitly approved tag/release action.
- [ ] Preserve build logs and checksums (SHA-256) for each installer.
- [ ] Ensure secrets for signing/notarization are optional workflow inputs and are never stored in source control.
- [ ] Verify the release workflow fails if required runtime or application artifacts are missing.

**Acceptance criteria**
- Both installers are produced from the same approved source version.
- Artifact names, versions, checksums, and build commit are recorded.
- A failed platform build cannot be presented as a complete cross-platform release.

### Stage 7 — Windows installation and recovery validation

Perform these tests on a clean supported Windows machine or Windows CI runner with a real installer:

- [ ] Install from the generated NSIS installer.
- [ ] Launch the application without Java, Maven, Node.js, or internet access.
- [ ] Verify backend startup and health detection.
- [ ] Complete synthetic patient registration, test order, billing, sample, result, validation, report, and history workflows.
- [ ] Confirm Excel workbooks are created/updated in the intended user data directory.
- [ ] Confirm generated PDFs are stored in the expected year/month archive structure and can be reopened.
- [ ] Create, list, and download a backup.
- [ ] Validate and restore a synthetic backup through the application UI.
- [ ] Verify restore success, safe failure, and rollback-failure handling; confirm the backend remains stopped for unsafe rollback outcomes.
- [ ] Verify application shutdown does not corrupt or leave workbooks locked.
- [ ] Upgrade from the previous test version and verify user data remains intact.
- [ ] Uninstall and verify user data is preserved by default.
- [ ] Test denied folder permissions, locked workbook, insufficient disk space, and interrupted startup/write scenarios where safely reproducible.

**Acceptance criteria**
- All critical tests pass on Windows.
- Any failure affecting patient data durability, backup, restore, or safe startup blocks release.

### Stage 8 — macOS installation and recovery validation

Perform these tests on a clean supported macOS machine or macOS CI runner with a real DMG:

- [ ] Open and install from the generated DMG.
- [ ] Launch the application without Java, Maven, Node.js, or internet access.
- [ ] Verify Gatekeeper/signing behavior matches the documented signing status.
- [ ] Verify backend startup and health detection.
- [ ] Complete the same synthetic end-to-end lab workflows used for Windows.
- [ ] Confirm Excel workbooks and PDFs are stored in the intended user data directory.
- [ ] Create, list, download, validate, and restore a synthetic backup through the UI.
- [ ] Verify restore success, safe failure, and rollback-failure handling.
- [ ] Verify app shutdown and workbook lock release.
- [ ] Upgrade from the previous test version and verify user data remains intact.
- [ ] Uninstall and verify user data is preserved by default.
- [ ] Test permissions, locked workbook, insufficient disk space, and interrupted startup/write scenarios where safely reproducible.

**Acceptance criteria**
- All critical tests pass on macOS.
- Any failure affecting patient data durability, backup, restore, or safe startup blocks release.

### Stage 9 — Final release review and Phase 1 sign-off

- [ ] Confirm Stages 0–8 have evidence and are complete.
- [ ] Confirm all required CI workflows are green for the approved release candidate.
- [ ] Confirm Windows and macOS installer artifacts and SHA-256 checksums are available.
- [ ] Confirm clean-install, upgrade, offline workflow, backup, restore, and data-preservation tests passed on both platforms.
- [ ] Confirm operator instructions explain installation, first launch, data location, backup, restore, upgrade, and uninstall/data preservation.
- [ ] Confirm known limitations and unsupported OS/CPU combinations are documented.
- [ ] Update `backend/doc/MedPath_LIS_Local_First_Storage_and_Migration_Plan.md` with final evidence and actual status.
- [ ] Record the release version, tag, source commit, CI run URLs, installer artifact links, checksums, and test results.
- [ ] Mark Phase 1 complete only after all release gates pass.

## 4. Explicit non-goals for this packaging execution

Do not add these items to the Phase 1 packaging scope unless separately approved:

- PostgreSQL migration or cloud deployment.
- Multi-Staff Mode enablement.
- Cloud synchronization or multi-lab SaaS features.
- New product features unrelated to release stability, data durability, security, or packaging.

## 5. Release-blocking conditions

The release must remain blocked if any of the following is true:

1. Any required CI workflow is failing or the clean-install E2E run has not completed successfully.
2. The backend or maintenance utility is still a placeholder or cannot run from packaged artifacts.
3. A clean machine requires Java/Maven/Node.js to be installed by the operator.
4. Either platform installer has not been tested on its target operating system.
5. Offline core workflows fail.
6. Excel/PDF persistence is not durable or data is lost during upgrade/uninstall.
7. Backup or restore fails, or restore safety/rollback behavior is unverified.
8. The application exposes the local backend beyond the intended local machine boundary.
9. The installer contains secrets, real patient data, or test-only data.
10. Release documentation or data-preservation behavior is unclear.

## 6. Execution reporting format

After each stage, record:

- **Stage:** number and title.
- **Status:** Not started / In progress / Blocked / Passed.
- **Commit:** exact commit SHA.
- **Evidence:** CI run, test report, artifact, or platform test result.
- **Issues:** defects found and their resolution commit.
- **Next stage:** the next permitted stage.

Do not use “complete”, “passed”, “release-ready”, or “Phase 1 complete” without the evidence required by that stage.

---

**Final decision:** Execute Stages 0 through 9 in this exact order on `feature/local-first-multistaff-disabled`. This is the approved final packaging and release execution sequence for MedPath LIS Phase 1.
