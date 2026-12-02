# MedPath LIS Backend Coding Standard

**Status:** Project standard  
**Applies to:** All backend modules and future backend pull requests  
**Current platform:** Java 21, Spring Boot 4, Maven  
**Current operating scope:** Phase 1, single operator, local-first, Excel-backed clinical/business records with local JSON system metadata

This document defines the mandatory backend architecture, coding, API, persistence, security, and testing conventions for MedPath LIS. It is intended to keep the codebase consistent and maintainable without introducing complexity that the current product scope does not require.

## 1. Engineering principles

MedPath LIS uses a **modular monolith** with pragmatic **Clean Architecture** and **Domain-Driven Design (DDD)** principles.

The following principles are mandatory:

- Organize code by business capability/module, not by technical layer across the entire application.
- Keep business rules independent of HTTP, Spring, Apache POI, and file-system implementation details.
- Keep dependencies pointing inward: API and infrastructure depend on application/domain contracts; domain code must not depend on infrastructure.
- Prefer explicit, typed contracts over generic maps, primitive strings, or unstructured objects.
- Prefer simple, readable solutions over speculative abstractions.
- Preserve the single-operator, local-first Phase 1 scope: Excel for clinical/business workflow records and simple local files for system metadata.
- Do not introduce microservices, distributed systems, JPA/database persistence, CQRS, event sourcing, or multi-user infrastructure unless an approved product requirement justifies it.

## 2. Standard module structure

Follow the package conventions already established by the Auth and resource modules. The standard describes responsibilities and naming; it does not require every module to contain every package.

The current codebase uses `controller` for HTTP endpoints, `model/dto` for transport data, `domain/model` for domain types, `repository` for persistence contracts, `repository/infrastructure/<technology>` for persistence adapters, and `service/impl` for application service implementations. New code should follow this established layout rather than introducing a parallel `api/dto/request` and `api/dto/response` convention.

Example:

```text
com.medpath.lis
├── common/
│   ├── api/
│   ├── config/
│   ├── exception/
│   └── util/
├── auth/
│   ├── constants/
│   ├── controller/
│   ├── domain/
│   │   └── model/
│   ├── model/
│   │   └── dto/
│   ├── repository/
│   ├── security/
│   ├── service/
│   └── validation/
├── patient/
│   ├── constants/                         (when module-owned constants exist)
│   ├── controller/
│   ├── domain/
│   │   └── model/
│   ├── model/
│   │   └── dto/
│   ├── repository/
│   │   └── infrastructure/
│   │       └── excel/
│   ├── service/
│   │   └── impl/
│   └── validation/                        (when reusable module validation exists)
├── catalog/
├── visit/
├── order/
├── billing/
├── specimen/
├── result/
└── reports/
```

Persistence adapter subpackages should describe the actual technology, for example `repository.infrastructure.excel` or `repository.infrastructure.json`. Keep repository interfaces/contracts in `repository`. The `service` package contains application service contracts; implementations belong in `service.impl` when the module uses that separation.

Package responsibilities:

| Package | Responsibility |
|---|---|
| `controller` | REST controllers and HTTP boundary |
| `model.dto` | Request and response data-transfer contracts used at the application/API boundary; use clear type names to distinguish requests and responses |
| `domain.model` | Domain entities, value objects, enums, and domain rules |
| `constants` | Stable module-owned constants; create only when needed |
| `service` | Application service/use-case interfaces |
| `service.impl` | Application service implementations |
| `repository` | Persistence ports/contracts |
| `repository.infrastructure.excel` | Excel-backed repository adapters |
| `repository.infrastructure.json` | JSON-file repository adapters, where explicitly permitted |
| `security` | Authentication and authorization infrastructure/policies |
| `validation` | Reusable module-specific validation |

Do not create empty packages or classes just to match the diagram. Add a package when the module has a real responsibility for it. Keep package names consistent with this convention. Do not rename existing packages solely to make them resemble a different architecture diagram; package migrations require a separate change with updated imports and tests.

## 3. Layer responsibilities and dependency rules

### API layer

- Accept HTTP requests and return HTTP responses.
- Validate request shape using Jakarta Bean Validation and `@Valid`.
- Delegate use cases to application services.
- Map application results to response DTOs.
- Set appropriate HTTP status codes.
- Must not contain business workflows, workbook operations, or persistence logic.
- Must not expose domain entities or repository models directly.

### Application/service layer

- Implement application use cases and coordinate workflows.
- Enforce application-level policies and orchestrate domain operations.
- Call repository interfaces, not concrete Excel implementations.
- Translate between request/response DTOs and domain models at the application boundary.
- Must not use Apache POI or directly access the file system.
- Keep methods focused and workflows explicit.

### Domain layer

- Own business concepts, invariants, and domain behavior.
- Use typed models, enums, and value objects where they clarify meaning.
- Must not depend on Spring, web/API classes, Apache POI, or file-system APIs.
- Must not contain persistence-specific row indexes, workbook columns, or storage paths.

### Repository contract

- Define the persistence operations required by the application.
- Accept and return domain types or purpose-built persistence-neutral types.
- Must not expose API DTOs, Apache POI types, workbook rows, or Excel-specific exceptions.
- Use `Optional` for lookups that may legitimately return no result.

### Infrastructure adapter

- Implement repository contracts.
- Own Excel workbook access, file I/O, row mapping, and Apache POI usage.
- Translate workbook and file failures into typed application-facing exceptions.
- Must not leak workbook-specific types or exceptions through repository contracts.
- Keep adapter-specific mapping and file handling private to the adapter where possible.

### Dependency direction

Allowed direction:

```text
API -> Service -> Domain / Repository contract
Infrastructure adapter -> Repository contract + Domain
```

Domain must not depend on API, service implementation, or infrastructure. Service code must not instantiate or depend on `Excel*Repository` concrete classes. Cross-module dependencies must use another module's public service/domain/repository contract, never its infrastructure implementation.

## 4. Java coding conventions

- Use Java 21 language features where they improve clarity; do not use features merely for novelty.
- Use `PascalCase` for classes/records/interfaces, `camelCase` for methods and variables, lowercase package names, and `UPPER_SNAKE_CASE` for constants.
- Use descriptive names that express business intent.
- Prefer constructor injection and `private final` dependencies. Do not use field injection.
- Prefer immutable objects and Java records for simple immutable data carriers.
- Keep classes cohesive and methods small enough to understand without excessive scrolling.
- Avoid deeply nested conditionals; use guard clauses and clear extraction where helpful.
- Avoid raw types, unchecked casts, generic `Object` values, and `Map<String, Object>` when a typed model is possible.
- Do not add getters/setters or boilerplate that records or suitable immutable types can replace.
- Do not add unnecessary interfaces with only one implementation unless the interface defines a meaningful boundary or supports a real substitution/test seam.
- Do not use static mutable state.
- Use `Locale.ROOT` for locale-independent case normalization.
- Handle nullability deliberately; do not use null as an undocumented control signal.

## 5. Constants and configuration — no magic values

**Do not scatter hardcoded business values, limits, statuses, messages, paths, timeouts, formats, or other changeable values through the code.** Use a named constant, enum, typed value, or external configuration property according to the value's meaning.

### Required approach

1. **Module constants:** Put stable module-specific values in a focused constants class, for example `PatientConstants`, `BillingConstants`, or `SpecimenConstants`.
2. **Shared constants:** Put genuinely cross-module values in a focused common constants class only when they have one shared meaning. Do not create a dumping-ground `Constants` class.
3. **Enums:** Use enums for finite sets of states, types, roles, categories, and workflow transitions. Avoid repeating status strings such as `"registered"`, `"paid"`, or `"validated"`.
4. **Configuration:** Use typed `@ConfigurationProperties` for environment-specific or operator-configurable values such as storage roots, timeouts, file names where configurable, and feature settings. Do not hardcode deployment-specific paths or secrets.
5. **Domain value objects:** Use a dedicated type when a value has business meaning or validation, such as money in paise, patient identifiers, or specimen versions.
6. **HTTP and framework values:** Prefer framework constants or typed APIs where available instead of repeating numeric status codes or protocol strings.
7. **Messages:** Centralize repeated user-facing or API messages when consistency matters. Keep exception messages meaningful and avoid duplicating long message text across handlers.
8. **Formats and patterns:** Name date/time formats, regex patterns, workbook sheet names, header names, and file extensions when they are part of a contract.
9. **Limits and thresholds:** Name pagination limits, maximum lengths, retry counts, and timeout values. Make them configuration properties if operators/deployments may need to change them.
10. **Tests:** Use named fixture constants/builders for repeated test values. Test-specific one-off values may remain inline when their meaning is obvious and the value is not a production rule.

### What counts as a magic value

Avoid examples like:

```java
if (row.size() > 16) { ... }
if (attempts >= 5) { ... }
.limit(100)
sheet.getSheet("Visits");
status.equals("registered");
Path.of(root).resolve("Data").resolve("Visits.xlsx");
```

Prefer named values:

```java
private static final int IDEMPOTENCY_KEY_COLUMN_INDEX = 16;
private static final int DEFAULT_MAX_PAGE_SIZE = 100;
private static final String VISITS_SHEET_NAME = "Visits";
private static final String VISIT_STATUS_REGISTERED = "registered";
```

For finite workflow states, prefer an enum over string constants. For storage locations and operator settings, prefer configuration properties over constants.

### Acceptable literals

Not every literal needs a constant. Language syntax, obvious local calculations, and values mandated by an external protocol or annotation may need to remain inline. Do not create a constant for every `0`, `1`, empty string, or obvious one-off value if doing so reduces readability. When a literal has business meaning, is repeated, is likely to change, or represents a contract, it must be named or configured.

The rule is: **no unexplained or changeable magic values in production code.** A reviewer should be able to identify the meaning and ownership of every important value.

## 6. API and DTO standards

- Use resource-oriented REST endpoints and consistent plural resource paths.
- Use separate request and response DTOs.
- Apply `@Valid` and Jakarta validation annotations to external input.
- Use appropriate HTTP semantics: `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, and `500` as applicable.
- Use typed response contracts; do not return arbitrary maps for known response structures.
- Do not expose internal exception messages, stack traces, file paths, workbook details, or secrets.
- Keep API naming and response envelope conventions consistent across modules.
- Treat API contract changes as compatibility changes; coordinate them with the frontend.

Example request:

```java
public record CreatePatientRequest(
        @NotBlank String givenName,
        @NotBlank String familyName,
        @NotBlank String mobile
) {}
```

## 7. Exception and error-handling standards

- Use typed exceptions for expected business failures and infrastructure failures.
- Use a centralized `@RestControllerAdvice` for consistent HTTP error responses.
- Return RFC 9457 `ProblemDetail` responses (or the project's agreed standard envelope consistently).
- Map business exceptions to suitable status codes, such as not found, conflict, or bad request.
- Translate low-level Excel/file exceptions at the infrastructure boundary.
- The global API exception handler must not import or reference concrete infrastructure adapters or their nested exception classes.
- Do not swallow exceptions or return success after a failed write.
- Log unexpected failures with useful context, without logging passwords, tokens, or unnecessary patient data.
- Avoid duplicate logging at every layer; log where the failure is handled or where useful diagnostic context is first available.

## 8. Excel persistence standards for Phase 1

Excel workbooks are the approved persistence mechanism for clinical and business workflow records in the current single-operator phase. Local system metadata, such as authentication users and operating-mode settings, may use atomic JSON files under the system data directory. Do not store patient, visit, order, billing, specimen, result, or report records in JSON.

- All clinical/business workbook access must remain inside infrastructure Excel adapters.
- JSON-file adapters are permitted only for local system metadata such as authentication users and operating-mode settings; keep their file I/O inside infrastructure adapters and use atomic replacement and restrictive file permissions.
- Use Apache POI only in the infrastructure layer.
- Keep workbook schema details (sheet names, column names, column indexes, formats) named and centralized within the adapter or a dedicated schema definition.
- Validate workbook structure and handle missing/corrupt workbooks explicitly.
- Write to a temporary file and replace the target only after a successful workbook write.
- Prefer atomic replacement; handle filesystems that do not support atomic moves.
- Ensure temporary files are cleaned up on success and failure.
- Use controlled synchronization for same-process access to a workbook.
- Use UUIDs or another explicitly defined identifier strategy; do not generate identifiers from fragile row positions.
- Use idempotency keys for operations where safe retries are required.
- Use optimistic version checks for updates where stale writes are possible.
- Preserve existing data and workbook compatibility. Any schema change requires an explicit compatibility/migration plan and tests.
- Do not claim a save succeeded until the final file replacement has completed.
- Do not introduce distributed locks, multi-user concurrency infrastructure, or a database for Phase 1 without an approved requirement.
- Keep backups/recovery and workbook integrity considerations documented for production readiness.

## 9. Workflow and cross-module rules

MedPath workflows include patient registration, visit registration, test ordering, billing, specimen collection, result entry, validation, report generation, and dispatch.

- Every workflow transition must define its allowed source state, target state, and preconditions.
- Reject invalid transitions with typed business exceptions.
- Prevent duplicate execution where the operation is not naturally idempotent.
- Preserve version and audit information for important changes.
- Keep ownership of business rules in the module responsible for that capability.
- Do not let one module directly read another module's workbook or concrete repository adapter.
- Use public service or repository contracts for cross-module collaboration.
- Avoid circular module dependencies. If two modules need each other, introduce a well-defined shared contract or move the true shared concept to an appropriate common/domain location.
- Keep multi-step operations explicit and test their failure behavior.

## 10. Security and patient-data protection

- Hash passwords using an approved Spring Security password encoder; never store plaintext passwords.
- Never log passwords, access tokens, secrets, or full authentication headers.
- Enforce authentication and authorization on the backend, not only in the frontend.
- Validate and normalize external input.
- Avoid exposing patient personal data unless the endpoint requires it.
- Use safe, structured logs with minimal personal information.
- Store secrets and environment-specific configuration outside source code.
- Apply least privilege to filesystem access and protect local data directories.
- Review any export, report, or print endpoint for accidental disclosure of unrelated patient records.

## 11. Testing standards

Use JUnit 5 and the Spring Boot test support already present in the project. Use Mockito for isolated service tests where appropriate.

Required test coverage by change type:

| Change | Expected tests |
|---|---|
| Domain rule | Domain unit tests |
| Service/use case | Service unit tests, success and failure paths |
| API endpoint | Controller/HTTP tests, validation and status codes |
| Excel adapter | Repository tests using temporary directories/workbooks |
| Cross-module workflow | Integration or workflow tests |
| Bug fix | Regression test reproducing the defect |

Additional requirements:

- Tests must not read or write the developer's real `MedPath_Data` directory.
- Use temporary directories and isolated workbook fixtures.
- Test invalid input, missing records, duplicate requests, stale versions, and storage failures where relevant.
- Do not rely on test execution order or shared mutable fixtures.
- Use named test constants/builders for repeated fixtures.
- Keep tests deterministic and independent of network access.
- Test API compatibility where frontend contracts are affected.

## 12. Build, quality, and review gates

The minimum backend verification command is:

```bash
mvn clean verify
```

A pull request is not ready to merge until:

- The build and tests pass.
- New business behavior has relevant tests.
- No unrelated generated files, secrets, or local data are committed.
- API and workbook compatibility have been considered.
- Package boundaries and dependency direction are respected.
- No unexplained magic values have been introduced.
- Errors are handled consistently.
- The PR description explains behavior changes and validation performed.

Recommended quality tooling to introduce incrementally (not assumed to be configured already):

| Tool | Purpose |
|---|---|
| JaCoCo | Test coverage reporting |
| Checkstyle or Spotless | Formatting and style enforcement |
| ArchUnit | Package and architecture dependency tests |
| OWASP Dependency-Check | Dependency vulnerability checks |

Do not add quality tools without configuring them, documenting their scope, and ensuring the build remains maintainable.

## 13. Pull request checklist

Use this checklist for every backend pull request:

- [ ] Code is in the correct business module and package.
- [ ] Controller contains no business or persistence logic.
- [ ] Service depends on interfaces/contracts, not concrete Excel adapters.
- [ ] Domain code has no Spring, HTTP, or infrastructure dependency.
- [ ] Repository contracts use domain/persistence-neutral types.
- [ ] Excel/Apache POI code is isolated in infrastructure.
- [ ] Request and response DTOs are separate and validated.
- [ ] Important values are constants, enums, or configuration properties; no unexplained magic values.
- [ ] Exceptions are typed and translated at the correct boundary.
- [ ] Security and patient-data exposure have been reviewed.
- [ ] Success, failure, duplicate, and stale-update paths are tested as applicable.
- [ ] Workbook schema and existing data compatibility are preserved.
- [ ] `mvn clean verify` passes.
- [ ] No unrelated files, secrets, or local workbook data are included.

## 14. Scope and evolution

This standard describes the current Phase 1 implementation. It does not prohibit future evolution. A future storage adapter or deployment model may be introduced when supported by a concrete product requirement, with the repository contracts and domain behavior kept stable where practical.

Any exception to this standard must be deliberate, documented in the pull request, and justified by a real technical or product constraint.
