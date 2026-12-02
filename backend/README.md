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

The initial implementation supports first-run Administrator creation and login. Staff account administration, role assignment, failed-login throttling, password recovery and audit events are subsequent authentication tasks.

## Configuration

The initial storage mode is LOCAL_EXCEL. The default data directory is ./MedPath_Data.

Set MEDPATH_DATA_DIR to override the data root.

## Architecture direction

The backend starts as a modular monolith. Keep domain modules and storage adapters separated behind interfaces so a future PostgreSQL provider or service extraction can be introduced without coupling Angular screens to storage implementation details.

The service is configured to bind to localhost only. Do not expose it beyond the local machine or use it for production clinical data until the remaining security controls and full integration tests are complete.
