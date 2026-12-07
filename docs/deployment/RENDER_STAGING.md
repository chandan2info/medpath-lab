# MedPath LIS — Render staging deployment

## Scope

This Blueprint deploys the current Phase 1 application from
`feature/local-first-multistaff-disabled` as a staging environment:

- Angular UI: `medpath-lis-ui-staging` (Render Static Site)
- Spring Boot API: `medpath-lis-api-staging` (Render Docker Web Service)
- Region: Singapore for the API
- Operating mode: Single-Operator; Multi-Staff remains disabled

Do not use this deployment for real patient/clinical data. Complete security,
backup/restore and clinical workflow validation before production use.

## Persistent Excel and JSON storage

The backend Dockerfile sets its runtime working directory to `/app`.
The Render Blueprint attaches the persistent disk at:

```text
/app/MedPath_Data
```

The backend is configured with `MEDPATH_DATA_DIR=/app/MedPath_Data`, so
Excel workbooks and JSON system/security files are written beneath that
directory. The log file is also stored beneath this persistent directory.

This keeps the storage directory inside the backend application's runtime
directory while retaining the data across service restarts and deployments.
The persistent disk mount takes precedence over the image's directory at that
path. Therefore, files baked into the Docker image under
`/app/MedPath_Data` would be hidden by the mounted disk.

The backend `.dockerignore` intentionally excludes `MedPath_Data/` so local
workbooks, patient records and other mutable data are not copied into the
Docker image or published to the container registry. Do not remove this
protection to seed production data. If the application requires reference
workbooks/templates on first startup, provide a separate, reviewed seed-data
mechanism that copies only approved non-sensitive templates when the
corresponding destination file does not already exist. Never overwrite
existing files on the persistent disk during startup or deployment.

Render's persistent disk protects files across restarts/deploys, but it is not
a backup strategy or a multi-instance shared store. Disk-backed services run
as a single instance and deployments can briefly interrupt service.

## Render setup

1. Push the branch to GitHub.
2. Sign in to Render and connect the GitHub account that can access
   `chandan2info/medpath-lab`.
3. Choose **New → Blueprint** and select this repository and branch
   `feature/local-first-multistaff-disabled`.
4. Review the two services and the paid API compute/disk resources shown by
   Render before confirming the Blueprint sync.
5. Wait for the static site and API deploys to finish.
6. Check API health at
   `https://medpath-lis-api-staging.onrender.com/actuator/health`.
7. Open `https://medpath-lis-ui-staging.onrender.com`.
8. Complete first-run administrator setup with a unique password of at least
   12 characters; never use a sample password.

## Configured backend environment

- `SERVER_ADDRESS=0.0.0.0`
- `PORT`: supplied by Render and consumed by Spring Boot
- `MEDPATH_DATA_DIR=/app/MedPath_Data`
- `MEDPATH_LOG_FILE=/app/MedPath_Data/Logs/medpath-backend.log`
- `MEDPATH_ALLOW_DATA_RESET=false`
- `MEDPATH_CORS_ALLOWED_ORIGINS=https://medpath-lis-ui-staging.onrender.com`

The Angular production environment points to
`https://medpath-lis-api-staging.onrender.com/api/v1`.

If Render assigns different service subdomains, update the Angular production
API URL and the API CORS origin to match the actual generated domains, then
redeploy both services.

## Post-deploy smoke checks

- [ ] `/actuator/health` returns `UP`
- [ ] UI loads and refreshes on its routes
- [ ] First-run administrator setup succeeds once
- [ ] Login and `/api/v1/auth/me` succeed
- [ ] Register a synthetic/test patient (never a real patient)
- [ ] Create a test order and invoice using synthetic data
- [ ] Restart/redeploy the API and confirm synthetic records remain on disk
- [ ] Confirm CORS permits the deployed UI and rejects unrelated origins
- [ ] Confirm Multi-Staff Mode remains disabled
- [ ] Confirm data reset remains disabled

## Important limitations

- The API uses in-memory bearer-token sessions; API restarts require users to
  sign in again.
- Login-attempt tracking is in-memory and resets on restart.
- A persistent disk protects files across restarts/deploys but is not a
  database, backup strategy, or multi-instance shared store.
- Complete security review, backup/restore validation, and end-to-end workflow
  verification are required before using real clinical data.
