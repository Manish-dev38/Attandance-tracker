# Attendwise Forgot Password — Specification

Status: Draft synthesized from the confirmed design decisions. Complements `SPEC.md`, `ADMIN-SPEC.md` and `SEMESTER-SPEC.md`.

## Problem Statement

As a student, if I forget my password I currently have no way to regain access to my attendance data. There is no reset flow, no token storage and no email delivery. I need a private, self-service way to reset my password without an admin having to change it for me.

## Solution

Add a "Forgot password?" link to the login screen. The student enters their email and always receives a generic confirmation. If the account exists, the server creates a single-use, 30-minute reset token, stores only its SHA-256 hash, and emails a reset link through Resend. The link opens a reset page where the student enters and confirms a new password. The server validates the token, updates the password hash, invalidates all existing sessions and logs the event. Rate limiting and generic responses prevent account enumeration and abuse.

## User Stories

1. As a student, I want a “Forgot password?” link on the login screen, so that I can recover my account myself.
2. As a student, I want to enter my email and get a clear confirmation, so that I know what to do next.
3. As a student whose email is not registered, I want the same generic confirmation as a registered user, so that nobody can enumerate accounts.
4. As the system, I want to create a cryptographically random single-use reset token for a valid account, so that a link cannot be guessed.
5. As the system, I want to store only a SHA-256 hash of the token, so that a database leak cannot reveal usable links.
6. As the system, I want tokens to expire after 30 minutes, so that an old email link cannot be used indefinitely.
7. As the system, I want to rate-limit reset requests by IP and by email, so that attackers cannot flood mailboxes.
8. As a student, I want to receive an email from Attendwise with a reset link, so that I can open it on my phone.
9. As a student, I want the email link to open the app's reset page directly with the token prefilled from the URL, so that I do not copy and paste anything.
10. As a student, I want the reset page to show a masked version of my email, so that I can confirm I am resetting the right account.
11. As a student, I want to enter a new password and confirm it, so that typos are caught.
12. As a student, I want an 8-character minimum and clear validation messages, so that I know whether my password is acceptable.
13. As a student, I want an expired or already-used link to show a clear message and a way to request a new one, so that I am not stuck.
14. As a student, I want all my existing sessions invalidated after a successful reset, so that a stolen session cannot keep working.
15. As a student, I want to be sent back to the login screen after a successful reset, so that I can sign in with the new password.
16. As an admin, I want password reset events logged without storing the raw token, so that abuse can be investigated.
17. As the app owner, I want email delivery configured through Resend with an API key and verified sender, so that real students receive links.
18. As a developer, I want a test mode that logs the reset token instead of sending email, so that the flow can be tested without external services.

## Implementation Decisions

### Data model

- Add a per-user password-reset token table: user ID, token hash, expiry, used-at timestamp, creation timestamp and optional request IP.
- Add a unique index on the token hash. Index by user and creation time.
- Extend the audit action vocabulary with password reset requested and completed. Never store the raw token in the audit details.

### API contract

- `POST /api/auth/forgot-password` accepts an email, always returns the same generic response, and creates a token only for existing accounts.
- `GET /api/auth/reset/validate?token=...` reports whether the token is valid and returns a masked email hint.
- `POST /api/auth/reset-password` accepts the token and new password, validates expiry/single-use, updates the password hash, deletes all sessions for that user, marks the token used and logs the event.
- Rate limiting is applied per IP and per email on request, and per token on reset attempts.
- Password rules match registration: 8–128 characters, confirmation match enforced in the UI.

### Email delivery

- Use the Resend HTTP API directly with `RESEND_API_KEY` and `RESEND_FROM`. No extra SDK is required.
- The reset URL is `${APP_URL}/reset-password?token=<token>`. `APP_URL` must be set to the deployed HTTPS URL in production.
- Email content is plain text plus simple HTML with one link. No tracking, no unrelated marketing.
- If email delivery fails, log the failure and still return the generic response to the client. A `EMAIL_MODE=test` setting skips sending and logs the token for automated tests.

### UI

- Login gains a small “Forgot password?” link under the password field.
- A public `/forgot-password` page with email input, submit button and generic confirmation state.
- A public `/reset-password` page reads the token from the query string, validates it on load, shows the masked email, new password and confirm fields, and handles expired/invalid links with a “Request a new link” action.
- Both pages follow the existing dark mobile-first design and are reachable without a session.

### Security

- Tokens are generated with a cryptographically secure random source and stored only as hashes.
- Tokens are single-use and expire after 30 minutes.
- All sessions are deleted on successful reset.
- Responses do not reveal whether an email is registered.
- Reset endpoints are rate-limited and audited.

## Testing Decisions

A good test exercises externally observable behavior through the real API and database.

- **Primary seam — existing HTTP API tests with the dedicated test database.** Extend them with: unknown email generic response, valid email token creation, validate endpoint, expired token, reused token, wrong password rules, successful reset, session invalidation and audit entries. Use `EMAIL_MODE=test` so no external email is sent; read the generated token from the test database for the reset calls.
- **Email seam — a focused test of the Resend request shape** using a stubbed fetch, asserting the API key header, sender, recipient and reset URL. No real email in CI.
- **UI seam — Playwright at phone viewport.** Verify the login link, request page confirmation, reset page validation and successful reset redirect. Prior art: existing mobile smoke test.
- No new database harness; the test database is already configured.

## Out of Scope

- Admin-assisted password resets or one-time codes generated by an admin.
- Password change while logged in (this feature is only for forgotten passwords).
- Email verification at registration.
- SMS or WhatsApp delivery.
- Changing the existing session-cookie mechanism.
- Play Store or iOS work.

## Further Notes

- Production email will not work until `RESEND_API_KEY`, `RESEND_FROM` and `APP_URL` are set in Vercel and the sender is verified in Resend. The implementation should fail closed with a generic user response and a server-side error log if these are missing.
- The deployed Vercel project is not Git-linked, so this feature requires a manual redeploy.
- No glossary or ADRs exist; no existing domain vocabulary was available to reuse.
