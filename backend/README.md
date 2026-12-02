# MedPath LIS Backend

Local-first Spring Boot backend for the MedPath LIS desktop application.

## Technology

- Java 17+
- Spring Boot 4.2.0
- Maven
- REST API

## Run locally

From this directory:

```bash
mvn spring-boot:run
```

The service binds to loopback only (127.0.0.1) on port 8081.

## Initial endpoints

- GET /api/v1/system/info — application mode and service status
- GET /actuator/health — process health

## Configuration

The initial storage mode is LOCAL_EXCEL. The default data directory is ./MedPath_Data.

Set MEDPATH_DATA_DIR to override the data root.

## Architecture direction

The backend starts as a modular monolith. Keep domain modules and storage adapters separated behind interfaces so a future PostgreSQL provider or service extraction can be introduced without coupling Angular screens to storage implementation details.

Authentication and clinical persistence are not implemented in this bootstrap commit. Do not expose this service beyond localhost or use it for production clinical data until those controls are implemented and tested.
