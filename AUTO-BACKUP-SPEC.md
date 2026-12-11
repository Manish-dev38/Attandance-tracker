# Attendwise Automated Daily Backup — Specification

Status: Draft synthesized from the confirmed design decisions. Complements all existing specs.

## Problem Statement

As the app owner, I need a daily, unattended backup of all Attendwise data stored somewhere outside the app database. The existing manual JSON backup only works when a user opens the app and taps a button. I want a 10:00 PM IST server job that writes an account-wide JSON backup into a dedicated Google Drive folder and keeps one semester (150 days) of files.

## Solution

Extend the existing Vercel cron so the 16:30 UTC (10:00 PM IST) run performs both the normal catch-up cancellation pass and a full account-wide backup. The backup is generated server-side from PostgreSQL, uploaded to a dedicated Google Drive folder with a service account, and older files beyond 150 are deleted. Admins can list and download automated backups from the admin area. Failures are logged, retried on the next run, and recorded in the audit trail. Manual backup remains unchanged.

## User Stories

1. As the app owner, I want a full backup created automatically every day at 10:00 PM IST without opening the app.
2. As the app owner, I want the backup in a Google Drive folder I control, uploaded by a Google service account.
3. As the app owner, I want one JSON file per day named `attendwise-backup-YYYY-MM-DD.json`.
4. As the app owner, I want the newest 150 daily backups kept and older files deleted automatically.
5. As the app owner, I want one backup to contain all users, subjects, attendance, semesters, timetable, holidays, screen time and audit events.
6. As the app owner, I want password hashes, session tokens and password-reset tokens excluded from backups.
7. As an admin, I want to list automated backups by date and download them from the admin area.
8. As an admin, I want restore to stay a deliberate manual import, not a one-click button.
9. As the app owner, I want backup failures logged, retried on the next scheduled run, and visible in the audit trail.
10. As a student, I want my normal manual “Backup & data” button to keep working exactly as before.
11. As the app owner, I want the existing 9 PM cancellation and 1 AM catch-up behaviour unchanged in effect, despite sharing a cron slot.

## Implementation Decisions

### Scheduling

- Vercel Hobby allows two cron jobs. Keep exactly two:
  - `30 16 * * *` UTC = 10:00 PM IST → combined cancellation catch-up + backup endpoint.
  - `0 1 * * *` UTC = 6:30 AM IST → existing cancellation catch-up endpoint.
- The combined endpoint runs cancellation first, then backup, so a backup failure does not undo attendance work.
- Cron requests remain protected by `CRON_SECRET`.

### Backup generation

- Add a server-side full-backup service that builds one JSON document from all users and their related rows: subjects, attendance records, semesters, semester periods, timetable, holidays, screen-time daily rows, cancellation runs and audit events.
- Exclude password hashes, session rows, password-reset token hashes and any raw credentials.
- Mark the backup with format, version, timezone `Asia/Kolkata`, and generated timestamp.

### Google Drive storage

- Use a Google OAuth **user refresh token** for `mk4471071@gmail.com`, authorized once through the `scripts/google-oauth.mjs` helper with the Drive scope.
- Store `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` and `GOOGLE_OAUTH_REFRESH_TOKEN` as sensitive Vercel environment variables; store the folder ID separately.
- The user's Google account owns or has Editor access to the dedicated Drive folder.
- Upload with the Drive REST API using a refreshed OAuth access token. A service-account JWT path remains as a fallback for Shared Drive setups, but personal My Drive does not allow service-account uploads.
- On each run, list backup files in that folder, sort by name descending, delete files beyond the newest 150.

### Admin UI and API

- Admin API lists backup files with name, date and size, and proxies downloads from Drive.
- Admin page shows a backup list with download links and the last backup status from the audit trail.
- Restoration remains through the existing import/restore flow using a downloaded file.

### Failure handling and audit

- Add audit actions for automated backup success and failure.
- On failure, log the error server-side, create a failed audit event, and let the next scheduled run retry. No email alerting in this feature.
- A successful run writes an audit event with file name and row counts, not the file contents.

### Security

- Service account credentials never enter the repository or client bundle.
- Admin endpoints are role-gated.
- Downloaded backups contain personal data; access is logged.
- Backups exclude authentication secrets.

## Testing Decisions

A good test exercises externally observable behavior through the real API and database.

- **Primary seam — existing HTTP API tests with the dedicated test database.** Run the backup generator directly through a test-only endpoint with Drive upload stubbed, verifying JSON contents, secret exclusion and audit events.
- **Drive seam — stubbed Drive API calls** asserting upload metadata, folder ID, naming and deletion of files beyond the 150 newest. No real Google credentials in CI.
- **UI seam — Playwright at phone/desktop viewports** verifying the admin backup list and download button.
- **Live verification ticket** covers real service-account upload, retention and download with the owner's credentials.
- No new database harness is needed.

## Out of Scope

- One-click restore from automated backups.
- Per-student automated backups.
- Email/SMS alerting on backup failure.
- Google Drive OAuth for individual users.
- Changing manual backup/restore behaviour.
- Changing the 75% calculation, 9 PM cancellation rules or attendance model.

## Further Notes

- This feature requires a Google Cloud OAuth client (Testing mode with the owner's Gmail as test user), a one-time refresh token, and a Drive folder visible to that Google account.
- Google service accounts have no personal My Drive storage quota; OAuth user authorization is used instead.
- The deployed Vercel project is not Git-linked; a manual redeploy is required.
- No glossary or ADRs exist; no domain vocabulary was available to reuse.
