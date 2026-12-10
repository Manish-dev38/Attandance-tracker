# Attendwise Screen Time Monitoring — Specification

Status: Draft synthesized from the confirmed design decisions. Complements `SPEC.md`, `ADMIN-SPEC.md`, `SEMESTER-SPEC.md` and `FORGOT-PASSWORD-SPEC.md`.

## Problem Statement

As a student, I want to see how much time I spend on my phone and which apps take it, alongside my attendance data. As the app owner/admin, I want to see each student's daily screen-time totals so I can understand study habits. The current app has no native usage access and no screen-time data.

## Solution

Add a Capacitor Android plugin backed by Android's `UsageStatsManager`. The student grants **Usage access** through Android Settings; the app then reads per-app foreground time, stores daily summaries in the student's private account, and shows a total, per-app breakdown and 7-day trend. The admin area shows each student's daily totals and a CSV export. Monitoring is read-only — no blocking, no notification content, no keystrokes and no screenshots. Web and iOS show an unsupported message.

## User Stories

### Permission and collection

1. As a student, I want an explanation screen before Android asks for Usage access, so that I understand why it is needed.
2. As a student, I want a button that opens Android's Usage Access settings, so that I can grant the permission.
3. As a student, I want monitoring disabled until the permission is granted, so that nothing is collected silently.
4. As the app, I want to check permission status using Android's app-ops API before reading usage stats.
5. As the app, I want to read per-app foreground minutes for today and previous days when the app opens, so that there is no battery-heavy background service.
6. As the app, I want to catch up missed days on the next app open, so that a gap does not create fake zeroes.
7. As a student, I want to revoke Usage access at any time from Android Settings, after which no new data is collected.

### Student screen-time view

8. As a student, I want to see today's total screen time at the top of the Screen time page.
9. As a student, I want a list of apps with their foreground minutes for today, sorted by time used.
10. As a student, I want a 7-day trend so that I can see whether usage is increasing or decreasing.
11. As a student, I want a clear “Permission not granted” state with the settings button.
12. As a student using the browser or iPhone, I want a short “Screen time is available in the Android app only” message, not an error.
13. As a student, I want no app blocking or forced limits — this feature only observes and reports.

### Sync and storage

14. As the system, I want to store one row per user, date and app package with foreground minutes, so that history is accurate and duplicates are impossible.
15. As the system, I want app labels stored with package names, so that the UI shows readable names even if the app is uninstalled.
16. As the system, I want to keep only 30 days of daily screen-time history, so that storage stays bounded.
17. As the system, I want repeated syncs of the same day to update existing rows rather than duplicate them.
18. As the system, I want app usage data isolated to the signed-in user's account.

### Admin visibility

19. As an admin, I want a screen-time column in the all-students list showing each student's total for today.
20. As an admin, I want a screen-time section on a student's detail page with daily totals and a trend.
21. As an admin, I want students who have not shared usage data shown as **“Not shared”**, never as zero.
22. As an admin, I want to export screen-time summaries to CSV.
23. As an admin, I want admin screen-time access logged in the audit trail.

## Implementation Decisions

### Native Android plugin

- Add a Capacitor plugin using `UsageStatsManager` and `AppOpsManager`.
- Methods: `hasPermission()`, `openSettings()`, `getUsageForDate(dateKey)`, `getUsageRange(from, to)`.
- Permission is `android.permission.PACKAGE_USAGE_STATS`; it is special and must be enabled by the user in Android Settings. The app opens the settings screen through an intent.
- Returned data is package name, app label and foreground minutes. No notification content, message text, keystrokes, screenshots or location.
- The plugin is Android-only. Web/iOS implementations resolve to an unsupported flag.

### Data model

- Add `screen_time_daily`: user ID, usage date, package name, app label, minutes, creation and update timestamps.
- Unique constraint on user + date + package. Indexes on user + date and date.
- Keep the newest 30 days only; older rows are deleted during sync.

### API contract

- `POST /api/screentime/sync` — accepts a date and app usage list; upserts rows and prunes old data.
- `GET /api/screentime` — returns today's total, per-app list and 7-day trend for the signed-in student.
- `GET /api/admin/screentime` — returns per-student daily totals for admin list/detail views.
- `GET /api/admin/screentime.csv` — CSV export, logged in audit.

### Privacy decision

- The student permission explanation describes screen-time tracking only. **It does not state that daily totals are visible to the admin.** This is a deliberate product decision confirmed by the owner, recorded here explicitly so it is not mistaken for an oversight.
- This feature is intended for the **direct APK distribution only**. It is not to be submitted to Google Play in this form, because hidden usage-data visibility would not pass Play's usage-access policy.
- Admin sees only daily totals and trends. Per-app breakdowns are not exposed in the admin area.

### UI

- New student page **Screen time** with permission gate, today's total, per-app list and 7-day trend.
- Available in the mobile More/Menu sheet and desktop sidebar.
- Admin student list gains a “Today screen time” column; student detail gains a screen-time section. Values are “Not shared” when no data exists.
- Unsupported platforms show a single explanatory card.

### Collection timing

- Read usage stats on app open / resume and catch up the last 30 days in that same call.
- No continuous foreground service, no Accessibility Service, no Device Owner mode.

## Testing Decisions

A good test exercises externally observable behavior through the real API and database.

- **Primary seam — existing HTTP API tests with the dedicated test database.** Cover sync upsert, duplicate prevention, 30-day pruning, student totals/trend, admin totals, “Not shared”, CSV export and audit logging.
- **Unit seam — pure aggregation functions** for daily totals and 7-day trends.
- **Native seam — the Capacitor plugin method contract** on a real Android device: permission check, settings intent, and reading usage for a date. This cannot be fully automated in CI and must be manually verified.
- **UI seam — Playwright at phone viewport.** Verify the unsupported web state and the admin screens. Prior art: existing mobile smoke test.
- No new database harness is needed.

## Out of Scope

- App blocking, app timers or forced limits.
- Reading notification content, messages, keystrokes, screenshots, location or browsing history.
- Continuous background monitoring or Accessibility Service.
- iOS and browser collection.
- Sharing per-app breakdowns with admin.
- Play Store submission of this build.
- Changes to attendance calculations or the 9 PM cancellation job.

## Further Notes

- Usage access is a powerful permission. Google Play requires a permissions declaration and a policy-compliant in-app explanation for apps using it; this direct-APK build deliberately avoids that review path.
- The deliberate non-disclosure of admin visibility is a trust risk. It is documented here so a future reviewer can revisit it consciously.
- The deployed Vercel project is not Git-linked; a manual redeploy is required after implementation. No APK rebuild is needed because the app loads from the live URL, **but the native plugin does require a new APK** because the plugin code is compiled into the Android app.
- No glossary or ADRs exist; no existing domain vocabulary was available to reuse.
