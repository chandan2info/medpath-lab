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
- GET /actuator/health — process health
- GET /api/v1/auth/setup-status — whether first-run administrator setup is required
- POST /api/v1/auth/setup — create the initial administrator (only when no user exists)
- POST /api/v1/auth/login — authenticate and receive a short-lived bearer token
- POST /api/v1/auth/logout — revoke the current bearer token
- GET /api/v1/auth/me — return the authenticated user (requires bearer token)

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

## Local security store

User records are stored separately from Excel clinical data at:

```
<MEDPATH_DATA_DIR>/System/security/users.json
```

Only BCrypt password hashes are persisted, never plaintext passwords. On POSIX filesystems the file is restricted to owner read/write permissions. On Windows, protect the containing directory using restrictive NTFS ACLs.

The current implementation supports first-run Administrator creation and login. Staff account administration, role assignment, failed-login throttling, password recovery and durable audit events remain subsequent authentication tasks.

## Configuration

The initial storage mode is LOCAL_EXCEL. The default data directory is ./MedPath_Data.

Set MEDPATH_DATA_DIR to override the data root.

## Backend package architecture

The backend is structured as a modular monolith with dependency inversion at the persistence boundary:

```text
com.medpath.lis
├── api/system/                         # System endpoints
├── auth/
│   ├── api/                            # Thin REST controllers
│   │   └── dto/                        # Request/response contracts
│   ├── service/                        # Authentication use cases and business rules
│   ├── domain/
│   │   ├── model/                      # User domain model
│   │   └── repository/                 # Repository port (interface)
│   ├── infrastructure/
│   │   └── persistence/                # JSON file repository adapter
│   ├── validation/                     # Password policy
│   └── constants/                      # Auth-specific constants
├── common/api/                         # Central REST exception mapping
├── auth/                               # Token filter and local session service
└── config/                             # Spring Security and infrastructure config
```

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
