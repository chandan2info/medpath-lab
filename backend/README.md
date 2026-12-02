# MedPath LIS Backend

Local-first Spring Boot backend for the MedPath LIS desktop application.

## Technology

- Java 21
- Spring Boot 4.2.0
- Maven
- REST API
- Spring Security
- BCrypt password hashing

## Run locally

From this directory:

```bash
mvn spring-boot:run
```

The service binds to loopback only (127.0.0.1) on port 8081.

## Endpoints

- GET /api/v1/system/info — application mode and service status
- GET /api/v1/system/settings/operating-mode — read the current operating mode (Administrator only)
- PUT /api/v1/system/settings/operating-mode — enable or disable Multi-Staff Mode at runtime (Administrator only)
- GET /actuator/health — process health
- GET /api/v1/auth/setup-status — whether first-run administrator setup is required
- POST /api/v1/auth/setup — create the initial administrator (only when no user exists)
- POST /api/v1/auth/login — authenticate and receive a short-lived bearer token
- POST /api/v1/auth/logout — revoke the current bearer token
- GET /api/v1/auth/me — return the authenticated user (requires bearer token)
- GET /api/v1/staff — list staff accounts (Administrator only)
- POST /api/v1/staff — create a staff account (Administrator only)
- PATCH /api/v1/staff/{userId}/role — update a staff role (Administrator only)
- PATCH /api/v1/staff/{userId}/status — enable or disable an account (Administrator only)
- PUT /api/v1/staff/{userId}/password — reset another staff member’s password (Administrator only)

### First-run administrator setup

Request:

```json
{
  "username": "labadmin",
  "displayName": "Lab Administrator",
  "password": "Use-a-unique-password-12"
}
```

Passwords must be at least 12 characters. The API returns a bearer token after setup. Do not use the example password.

For authenticated requests, send:

```
Authorization: Bearer <accessToken>
```

Tokens are held in memory and expire after 30 minutes of inactivity. Restarting the backend invalidates all active tokens, requiring users to sign in again.


## Initial LIS role-permission matrix

The backend is the authorization source of truth. The authenticated `GET /api/v1/auth/me` response includes a sorted `permissions` array for the signed-in user. The Angular UI may use this list to hide or disable actions, but hiding UI controls is not security enforcement; each future backend workflow endpoint must enforce its permission server-side using Spring Security authorities (for example, `@PreAuthorize("hasAuthority('RESULT_VALIDATE')")`).

| Capability | Administrator | Receptionist | Lab Technician | Pathologist | Billing Operator |
|---|:---:|:---:|:---:|:---:|:---:|
| Read patient records | ✓ | ✓ | ✓ | ✓ | ✓ |
| Register/update patients | ✓ | ✓ | — | — | — |
| Read test catalogue | ✓ | ✓ | ✓ | ✓ | — |
| Manage test catalogue | ✓ | — | — | — | — |
| Read/create/update orders | ✓ | ✓ | ✓ (read) | ✓ (read) | ✓ (read) |
| Read/create billing | ✓ | ✓ | — | — | ✓ |
| Refund billing | ✓ | — | — | — | — |
| Read/collect/process samples | ✓ | — | ✓ | ✓ (read) | — |
| Read/enter results | ✓ | — | ✓ | ✓ (read) | — |
| Validate results | ✓ | — | — | ✓ | — |
| Read reports | ✓ | ✓ | ✓ | ✓ | — |
| Generate/dispatch reports | ✓ | — | — | ✓ | — |
| Manage staff | ✓ | — | — | — | — |
| Manage settings | ✓ | — | — | — | — |
| Read audit trail | ✓ | — | — | — | — |

Role boundaries:
- **Receptionist:** patient registration, order creation and billing intake; no clinical result entry or validation.
- **Lab Technician:** sample workflow and result entry; cannot validate or dispatch reports.
- **Pathologist:** result validation and report finalization/dispatch; no staff administration or billing refunds.
- **Billing Operator:** billing operations only, with patient/order read access; no clinical workflow permissions.
- **Administrator:** all permissions, including staff, settings and audit administration.

These are the initial default role grants. The current backend has implemented the permission catalogue, role mapping, authority injection and permission exposure through `/auth/me`. Clinical workflow endpoints are not yet implemented in this backend, so their enforcement must be added as those controllers/services are introduced. Permission changes should be treated as security-sensitive configuration and audited before production use.

## Operating mode: Single-Operator and Multi-Staff

The application starts in **Single-Operator Mode** when no settings file exists. The initial Administrator can operate all LIS workflows using the Administrator role; no staff accounts are required. The current setting is stored in `<MEDPATH_DATA_DIR>/System/settings.json` with a schema version and is retained across backend restarts.

Only an authenticated Administrator with `SETTINGS_MANAGE` can read or change the operating mode. Use `GET /api/v1/system/settings/operating-mode` to read the setting and `PUT` with `{\"multiStaffEnabled\": true}` or `{\"multiStaffEnabled\": false}` to switch it. No code change or redeployment is required.

When Multi-Staff Mode is disabled, staff account login and staff management are blocked. Existing staff records are preserved; they are not deleted or modified. Active non-Administrator sessions are revoked when the switch is turned off, and the bearer-token filter checks the mode on every authenticated request as a second enforcement layer. Re-enabling Multi-Staff Mode makes still-enabled staff accounts eligible to sign in again. Administrator access remains available in either mode.

The switch controls account-based multi-user operation only. It does not bypass authentication, grant extra clinical permissions, or replace endpoint-level authorization. Future clinical workflow endpoints must continue enforcing their specific permission authorities. Settings changes are logged with the acting username; durable audit storage remains future work.

## Local security store

User records are stored separately from Excel clinical data at:

```
<MEDPATH_DATA_DIR>/System/security/users.json
```

Only BCrypt password hashes are persisted, never plaintext passwords. On POSIX filesystems the file is restricted to owner read/write permissions. On Windows, protect the containing directory using restrictive NTFS ACLs.

Staff roles currently supported: ADMINISTRATOR, RECEPTIONIST, LAB_TECHNICIAN, PATHOLOGIST and BILLING_OPERATOR. Staff management is restricted to Administrators. The service prevents disabling or demoting the last enabled Administrator, prevents an Administrator from disabling or changing their own role, and revokes a staff member’s active sessions after account disablement, role changes or password resets. Five consecutive failed login attempts trigger a 15-minute in-memory lockout. Lockout counters and sessions reset when the backend restarts. Durable audit events, self-service password change/recovery, and persistent lockout tracking are not yet implemented.

## Configuration

The initial storage mode is LOCAL_EXCEL. The default data directory is ./MedPath_Data.

Set MEDPATH_DATA_DIR to override the data root.

## Backend package architecture

The backend follows a modular-monolith structure with explicit Spring-style layers and storage-specific repository adapters:

```text
com.medpath.lis
├── constants/                         # Application-wide constants
├── config/                             # Spring configuration
├── auth/
│   ├── controller/                     # REST controllers
│   ├── model/dto/                      # HTTP request and response DTOs
│   ├── service/                        # Service contracts
│   │   └── impl/                       # Service implementations
│   ├── domain/
│   │   └── model/                      # Authentication domain model
│   ├── repository/                     # Repository contracts
│   │   └── infrastructure/
│   │       └── json/                   # JSON-file repository adapter
│   ├── security/                       # Bearer filter and local token service
│   ├── validation/                     # Password policy
│   └── constants/                      # Auth-specific constants
├── settings/                           # Runtime settings and operating-mode feature switch\n│   ├── controller DTOs are kept in model/dto equivalents by module\n│   ├── domain/model/                    # Persisted settings model\n│   ├── repository/                      # Settings persistence contract and JSON adapter\n│   └── service/                         # Operating-mode application service\n├── controller/system/                  # System endpoints
└── common/
    ├── api/                            # Global REST exception mapping
    └── exception/                      # Shared application exceptions
```

Repository implementations are grouped by storage technology under `repository/infrastructure`. For example, JSON-file persistence lives under `json`; a future PostgreSQL adapter can live under `postgresql` while implementing the same repository contract. Services depend on repository interfaces, never on a concrete storage adapter.

### Design principles

- **Single Responsibility:** controllers map HTTP; application services execute use cases; repositories persist data; validators enforce input policies.
- **Open/Closed and Dependency Inversion:** `AuthService` depends on `UserRepository`, not JSON files. A future PostgreSQL adapter can implement the same port.
- **Interface Segregation:** the user persistence port exposes only operations needed by authentication.
- **DTO boundary:** API request/response records prevent persistence/domain objects and password hashes from leaking into HTTP contracts.
- **Centralized error mapping:** `GlobalExceptionHandler` maps application/storage failures to consistent HTTP responses.
- **Adapter pattern:** `JsonFileUserRepository` adapts local JSON persistence to the domain repository port.
- **Constructor injection:** dependencies are explicit and testable.

Avoid creating interfaces for every class without a real substitution or testing need. Keep the backend a modular monolith until independent deployment is justified.

## Architecture direction

Keep domain modules and storage adapters separated behind interfaces so a future PostgreSQL provider or service extraction can be introduced without coupling Angular screens to storage implementation details.

The service is configured to bind to localhost only. Do not expose it beyond the local machine or use it for production clinical data until the remaining security controls and full integration tests are complete.
