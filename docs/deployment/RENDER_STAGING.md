# MedPath LIS — Render staging deployment

## Scope

This guide describes the Phase 1 staging deployment from
`feature/nov-26`:

- Angular UI: Render Static Site
- Spring Boot API: Render Docker Web Service
- Operating mode: Single-Operator; Multi-Staff remains disabled

Do not use this deployment for real patient/clinical data. Complete security,
backup/restore and clinical workflow validation before production use.

## Persistent Excel and JSON storage

The backend Dockerfile sets its runtime working directory to `/app`.
The Render persistent disk must be mounted at:

```text
/app/MedPath_Data
```

Set `MEDPATH_DATA_DIR=/app/MedPath_Data`. Excel workbooks and JSON system
files, including administrator configuration, are stored beneath this path.

The backend `.dockerignore` intentionally excludes `MedPath_Data/` so local
workbooks, patient records and mutable data are not copied into the Docker
image. Do not remove this protection.

### Staging catalogue seed

The repository includes a reviewed starter workbook at
`backend/src/main/resources/seed/staging/Test_Master.xlsx`. It is for staging
workflow validation only. Its prices are illustrative test values, not
approved laboratory prices; its preparation/specimen guidance must be checked
against the laboratory's SOP. Do not use it for real billing or clinical
decisions.

Set this environment variable on the **staging API only**:

- `MEDPATH_CATALOG_SEED_ENABLED=true`

The default is `false`. When enabled, startup validates the packaged workbook
and copies it to
`/app/MedPath_Data/Configuration/Test_Master.xlsx` only when that destination
does not exist. If a workbook already exists, it is preserved without being
modified. The seed initializer does not reset or replace any other data.

For production, leave `MEDPATH_CATALOG_SEED_ENABLED=false` and install an
approved laboratory catalogue through the administrator catalogue import
workflow.

Render's persistent disk protects files across restarts/deploys, but it is not
a backup strategy or a multi-instance shared store. Disk-backed services run
as a single instance and deployments can briefly interrupt service.

## Render setup

1. Push/deploy branch `feature/nov-26`.
2. Configure the backend as a Docker Web Service with Docker root directory
   `backend` and Dockerfile path `./Dockerfile`.
3. Leave the Render Docker Command blank; the Dockerfile defines the entrypoint.
4. Attach a persistent disk mounted at `/app/MedPath_Data`.
5. Set the backend environment variables below.
6. Check API health at `/actuator/health`.
7. Complete first-run administrator setup with a unique password of at least
   12 characters; never use a sample password.

## Backend environment

- `SERVER_ADDRESS=0.0.0.0`
- `PORT`: supplied by Render and consumed by Spring Boot
- `MEDPATH_DATA_DIR=/app/MedPath_Data`
- `MEDPATH_LOG_FILE=/app/MedPath_Data/Logs/medpath-backend.log`
- `MEDPATH_ALLOW_DATA_RESET=false`
- `MEDPATH_CATALOG_SEED_ENABLED=true` (staging only)
- `MEDPATH_CORS_ALLOWED_ORIGINS`: exact deployed frontend origin

Set the Angular production API URL to the deployed backend URL plus
`/api/v1`. Use the actual Render service subdomains.

## Post-deploy smoke checks

- [ ] `/actuator/health` returns `UP`
- [ ] Logs show the staging catalogue was installed on a fresh disk, or that
      an existing catalogue was preserved
- [ ] `/api/v1/test-catalog` returns the expected active staging tests
- [ ] UI loads and refreshes on its routes
- [ ] First-run administrator setup succeeds once
- [ ] Login and `/api/v1/auth/me` succeed
- [ ] Register synthetic/test patients only
- [ ] Create a test order and invoice using synthetic data
- [ ] Restart/redeploy the API and confirm records and catalogue remain
- [ ] Confirm Multi-Staff Mode remains disabled
- [ ] Confirm data reset remains disabled

## Important limitations

- The API uses in-memory bearer-token sessions; API restarts require users to
  sign in again.
- Login-attempt tracking is in-memory and resets on restart.
- A persistent disk is not a database, backup strategy, or multi-instance
  shared store.
- Complete security review, backup/restore validation, and end-to-end workflow
  verification are required before using real clinical data.
