# MedPath LIS — Render staging deployment

## Scope

This Blueprint deploys the current Phase 1 application from
`feature/local-first-multistaff-disabled` as a staging environment:

- Angular UI: `medpath-lis-ui-staging` (Render Static Site)
- Spring Boot API: `medpath-lis-api-staging` (Render Docker Web Service)
- Region: Singapore for the API
- Operating mode: Single-Operator; Multi-Staff remains disabled

Do not use this deployment for real patient/clinical data. The backend README
documents remaining security and integration work before production clinical use.

## Why the API requires a persistent disk

Phase 1 persists Excel workbooks and JSON system/security files on the local
filesystem. The API is configured with `MEDPATH_DATA_DIR=/var/data` and the
Blueprint attaches a persistent disk at `/var/data`. Do not remove this disk
or replace it with an ephemeral filesystem: Render discards ephemeral
filesystem changes on deploy/restart.

The disk-backed API is intentionally one instance. Render disk-backed services
cannot be scaled horizontally and deploys can briefly interrupt service.

## Render setup

1. Push the branch to GitHub.
2. Sign in to Render and connect the GitHub account that can access
   `chandan2info/medpath-lab`.
3. Choose **New → Blueprint** and select this repository and branch
   `feature/local-first-multistaff-disabled`.
4. Review the two services and the paid API compute/disk resources shown by
   Render before confirming the Blueprint sync.
5. Wait for the static site and API deploys to finish.
6. Check API health at `https://medpath-lis-api-staging.onrender.com/actuator/health`.
7. Open `https://medpath-lis-ui-staging.onrender.com`.
8. Complete first-run administrator setup. Use a unique password of at least
   12 characters; never use the sample password from the backend README.

## Configured backend environment

- `SERVER_ADDRESS=0.0.0.0`
- `PORT`: supplied by Render and consumed by Spring Boot
- `MEDPATH_DATA_DIR=/var/data`
- `MEDPATH_LOG_FILE=/var/data/Logs/medpath-backend.log`
- `MEDPATH_ALLOW_DATA_RESET=false`
- `MEDPATH_CORS_ALLOWED_ORIGINS=https://medpath-lis-ui-staging.onrender.com`

The Angular production environment points to
`https://medpath-lis-api-staging.onrender.com/api/v1`.

If Render assigns different service subdomains, update the Angular production
API URL and the API CORS origin to match the actual generated domains, then
redeploy both services.

## Post-deploy smoke checks

- [ ] `/actuator/health` returns `UP`
- [ ] UI loads and refreshes on its hash-based routes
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
