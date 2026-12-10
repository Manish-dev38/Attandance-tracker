# Attendwise

Personal college attendance tracker — React + Vite on the inside, a real Android APK on the outside, PostgreSQL underneath.

## What works

- Android screen-time monitoring via UsageStatsManager: daily per-app foreground minutes, student dashboard with 7-day trend, admin totals and CSV export. Requires the user to grant Android Usage access.
- Semesters with their own timetable, period times, lab blocks, room, holidays and active flag; old semesters stay in history. The 9 PM job and admin marking use the active semester.
- Visual weekly grid editor plus structured paste for timetables, including multi-period lab blocks and non-class slots (LUNCH/LIB/SPORTS).
- Role-gated admin area (`/admin`) for emails listed in `ADMIN_EMAILS`: all-student overview, read-only student history, roll numbers, bulk three-digit marking with preview/confirm, single-student manual marking, audit and CSV exports.
- Email/password accounts with httpOnly cookie sessions and per-user data isolation.
- Subjects with their own required percentage, historical held/attended counts, remaining classes and exam date.
- Daily attendance by period with Present / Absent / Cancelled, duplicate prevention, historical corrections and deletion.
- Weekly timetable (Monday–Saturday) with subject-per-period mapping, times, active/inactive flags and holidays.
- Manual day closure showing exact unmarked periods and bulk-cancelling them after confirmation.
- Server-side automatic cancellation every day after 9:00 PM IST, with catch-up for missed runs, an audit log and a manual test trigger.
- Safe-leave calculator, recovery plan, projections and exam planner with a leave simulator.
- Dashboard, subject detail, attendance history with filters/search/summaries.
- CSV exports, CSV import, full JSON backup/restore, and Android system-file-picker access to Google Drive.
- Dark mobile-first UI with bottom navigation on phones and a sidebar on desktop.

No sample or fabricated attendance data is created for new accounts.

## Architecture

```
src/        React + Vite + Tailwind v4 UI
server/     Express API, validation, services, PostgreSQL access
shared/     Pure calculation functions and Asia/Kolkata date helpers
api/        Vercel serverless entry point
android/    Capacitor Android project and the Google Drive file-picker plugin
tests/      Calculation unit tests, real-DB API tests, Playwright mobile smoke test
```

Calculations live in `shared/calculations.ts` and are the single source of truth used by the dashboard, subject detail and exam planner. Cancelled records are excluded before any calculation.

### Attendance rules

- `held = historicalHeld + Present + Absent`
- `attended = historicalAttended + Present`
- `Cancelled` increases neither.
- `safeLeaves = min(remainingClasses, max(0, attended + remainingClasses - ceil(required * (held + remainingClasses))))`
- Recovery classes and projections use the same function, so numbers never disagree between screens.

### Automatic cancellation

The cron endpoint `GET/POST /api/cron/auto-cancel` calls one idempotent service. For each user and each eligible date it:

1. skips holidays and Sundays,
2. reads active timetable periods and their subjects,
3. inserts `Cancelled` records only for periods with no existing record, using `ON CONFLICT DO NOTHING`,
4. logs a run row and audit events.

It never updates Present, Absent or Cancelled records. Repeated runs create zero extra records. A server-side catch-up also runs on the first authenticated request after a 10-minute idle window, so a missed cron still gets processed. Cron errors are logged on the run row (`failed`, `error`) and replayed on the next run.

## Local development

Requires Node 22+ and access to a PostgreSQL database.

```bash
cp .env.example .env      # then set DATABASE_URL, SESSION_SECRET, CRON_SECRET
npm install
npm run migrate           # apply schema
npm run dev               # API on :3001, Vite on :5173
```

Open `http://localhost:5173`.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Pooled Neon connection string used by the app |
| `DATABASE_URL_DIRECT` | Direct connection used by migrations |
| `DATABASE_URL_TEST` | Dedicated test database used by integration tests |
| `SESSION_SECRET` | Reserved for future signed-token use; sessions are opaque DB tokens |
| `CRON_SECRET` | Bearer secret required by the cron endpoint |
| `ADMIN_EMAILS` | Comma-separated emails that receive admin access at login |
| `PORT` | API port (default 3001) |
| `APP_URL` | Public app URL for deployment notes |

## Tests

```bash
npm run typecheck
npm run test:unit        # pure calculation logic
npm run migrate:test     # prepare the test database
npm run test             # full API + database + cancellation integration suite
npm run dev              # keep running for the next command
npm run test:mobile      # Playwright at 390x844 against the dev server
```

The integration suite registers a temporary user, exercises subjects, records, calculations, timetable, auto-cancellation twice, holidays, manual closure, corrections, delete, logout/login persistence, CSV exports/import and JSON backup restore. It uses `attendwise_test`, never the live data.

## Deployed app

Live URL: **https://attendwise-khaki.vercel.app**

The Vercel project is `attendwise` (team `kuASH1ihchtcJi3Gl4pOlEbS`). It serves the SPA and all API routes from one catch-all function; `vercel.json` rewrites nested `/api/*` paths to it. Environment variables: `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET` and `NODE_ENV=production`.

Cron schedules in `vercel.json`:

- `0 16 * * *` UTC = 9:30 PM IST (main daily closure)
- `0 1 * * *` UTC = 6:30 AM IST (catch-up)

Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. Neon provides point-in-time recovery for the database; in-app JSON backup adds a user-controlled copy.

The Vercel project is **not Git-linked** because the GitHub integration is not installed on the team. Code changes must be deployed manually through the Vercel MCP/CLI until that integration is added; pushing to GitHub alone will not redeploy. To rebuild after a change, upload the source files and call `create_deployment` for the `attendwise` project.

## Building the Android APK

Prerequisites: JDK 17, Android SDK platform 35 and build-tools, and `JAVA_HOME`/`ANDROID_HOME` set in this shell.

```powershell
$env:JAVA_HOME = "$env:LOCALAPPDATA\Programs\Microsoft\jdk-17.0.10.7-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_API_URL = "https://attendwise-khaki.vercel.app"
npm run android:apk
```

`ANDROID_API_URL` makes the Android WebView load the app from the API's own origin so the session cookie stays same-origin. The shipped APK points at the live Vercel URL, so the phone works with the PC switched off. Only the one-time APK download uses the PC's LAN URL.

The signed APK is written to `android/app/build/outputs/apk/release/app-release.apk` (also copied to `Attendwise-release.apk` in the project root).

**Install on your phone:** with the dev server running, open `http://192.168.29.30:3001/attendwise.apk` in Chrome on your phone, download it, then open the download and allow "Install unknown apps" for Chrome. The phone and PC must be on the same Wi‑Fi, and the PC must keep `npm run dev` running while you use the app — the APK loads the app from that same origin so the login cookie works. If `192.168.29.30` changes, check `ipconfig` and rebuild with the new `ANDROID_API_URL`.

**Troubleshooting:** if the phone shows `ERR_CONNECTION_TIMED_OUT`, Windows Firewall is blocking the inbound port. Run `scripts/allow-firewall.ps1` as Administrator on the PC (it allows TCP 3001) and reopen the app. If the app shows a black screen after a failed load, force-stop it or clear its data, then reopen.

### Release keystore

`android/keystore.properties` and the `.jks` file are git-ignored and stay on this machine. Back both up: Play Store updates must be signed with the same key forever. A new key cannot be generated from scratch later without losing the ability to update the installed app.

### Google Drive backup

The Android app includes a small Capacitor plugin backed by `ACTION_CREATE_DOCUMENT` and `ACTION_OPEN_DOCUMENT`. Google Drive appears in the Android file picker, so backup and restore work without OAuth, API keys or Google Cloud console setup. In the browser, the same buttons fall back to file download/upload.

## Semester timetable paste format

One line per weekday, with `period=subject` tokens. Use a range for lab blocks, quotes for names with spaces, parentheses for a room, and `!` for non-class slots:

```
MON 1=CN 2=DevOps 3=DAA 4=PPL 5-7="CN LAB(324)"
TUE 1=CG 2=IPR 3=DAA 4=DevOps 5=CN 6=CG 7=PPL
WED 1=DAA 2=CN 3=CG 4=DevOps 5-7="DevOps Lab(124)"
THU 1-4="ACS LAB" 5=IPR 6=PPL 7=SPORTS
FRI 1=DevOps 2=CG 3=IPR 4=LIB! 5=PPL 6=DAA 7=CG
SAT 1=PPL 2=CN 3-4="Flutter LAB(124)" 5=DevOps 6=DAA 7=LIB!
```

The **Semesters** page previews the parsed grid before saving. Referenced subjects are auto-created with zero attendance and the default 75% requirement.

## Screen time privacy note

Screen-time monitoring is **direct-APK-only**. It asks for Android Usage access and reads only app names and foreground minutes. Students are not told in the app that admins can see their daily totals; this is a deliberate product decision recorded in `SCREEN-TIME-SPEC.md` and would not pass Google Play's usage-access policy.

## Security notes

- Passwords are salted and hashed with scrypt; sessions are opaque random tokens stored as SHA-256 hashes.
- Cookies are httpOnly and SameSite=Lax, and become Secure in production.
- All queries are parameterized and scoped by user ID; subject and record ownership is checked before mutation.
- Zod validates request bodies; the database repeats critical constraints (`attended <= held`, unique date+period).
- Login and registration have simple per-IP rate limiting.
