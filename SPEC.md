# Attendwise — Personal College Attendance Tracker (Specification)

Status: Draft for review. Derived from the original request and the design decisions confirmed during `/grilling`.

## Problem Statement

As a college student, I need to maintain at least 75% attendance, but faculty do not regularly give me my percentage. I need a reliable, private system that makes daily recording a matter of a few taps, tells me my real subject-wise percentages, calculates how many classes I can safely miss, and lets me plan leave before examinations. I want a genuine Android app I can install on my phone, not a mock dashboard, and I do not want to rely on the app being open for the end-of-day cancellation rules to run.

## Solution

Attendwise is a mobile-first personal attendance tracker built as one React/Vite/Tailwind codebase, wrapped with Capacitor into a signed, installable Android APK, and backed by a persistent PostgreSQL database with a server-side API. Students create an account, configure subjects and a weekly timetable, mark Present/Absent/Cancelled per period each day, and see accurate, continuously recalculated attendance and safe-leave numbers. A server-side job runs after 9:00 PM India Standard Time every day and cancels genuinely scheduled periods that were never marked, with a full audit trail and retry/catch-up handling. The same validation powers manual day closure. Data can be exported as CSV or JSON-backed up and restored, including to/from Google Drive through the Android system file picker.

## User Stories

### Accounts and security

1. As a new student, I want to register with my name, email, and password, so that I have a private account.
2. As a returning student, I want to log in and stay logged in on my phone, so that recording attendance takes seconds.
3. As a student, I want my session stored in a secure httpOnly cookie, so that scripts on the page cannot steal my credentials.
4. As a student, I want to log out, so that someone else using my phone cannot see my data.
5. As a student, I want all of my subjects, records, timetable, and holidays isolated to my account, so that no other student can read or change them.
6. As a student, I want my password stored as a salted hash, so that a database leak does not expose it.
7. As a student, I want clear error messages for invalid credentials, duplicate emails, and weak passwords, so that I know how to fix the problem.

### Subjects

8. As a student, I want to add a subject with name, code, required percentage, historical classes held, historical attended, expected remaining classes, and exam date, so that it appears on my dashboard.
9. As a student, I want the required percentage to default to 75%, so that I do not have to type it every time.
10. As a student, I want to set a different required percentage per subject, so that subjects with stricter rules are tracked correctly.
11. As a student, I want to edit a subject, so that I can correct its details or exam date.
12. As a student, I want to delete a subject and all its dependent records, so that a dropped course no longer clutters my dashboard.
13. As a student, I want the app to reject historical attended greater than historical held, so that my baseline cannot become impossible.
14. As a student, I want to open a subject detail page showing its numbers, percentage, safe leaves, and records, so that I can inspect one course closely.
15. As a student with no subjects, I want a helpful empty state with an add-subject action, so that I know what to do next; I do not want invented sample percentages.

### Attendance recording

16. As a student, I want to select a date and see that day's scheduled periods, so that I can mark attendance quickly.
17. As a student, I want one-tap Present, Absent, or Cancelled buttons per scheduled period, so that daily entry takes only a few taps.
18. As a student, I want to record more than one period for the same subject on the same day, so that back-to-back classes are both counted.
19. As a student, I want to add a manual entry with subject, date, period, and status, so that an unscheduled or extra class can be recorded.
20. As a student, I want duplicate entries for the same date and period blocked, so that one class is never counted twice.
21. As a student, I want to edit or correct any previous entry, including historical ones, so that mistakes can be fixed.
22. As a student, I want to delete an incorrect entry with confirmation, so that I do not lose data by accident.
23. As a student, I want every record to store subject ID, subject name, date, period, status, cancellation source, and creation/update timestamps, so that history is auditable.
24. As a student, I want Present to increase both held and attended, Absent to increase held only, and Cancelled to increase neither, so that my percentages are correct.
25. As a student, I want cancelled classes to stay visible in history but never affect calculations, so that I can verify them without corrupting my percentage.

### Weekly timetable and holidays

26. As a student, I want to configure periods for Monday through Saturday, so that the app knows what is actually scheduled.
27. As a student, I want to assign a different subject to each period, so that the timetable matches my real college schedule.
28. As a student, I want optional start and end times per period, so that my day is easy to read.
29. As a student, I want to activate or deactivate a period, so that a changed schedule does not cause false cancellations.
30. As a student, I want to edit and delete timetable entries, so that my schedule stays current.
31. As a student, I want a new account to start with an empty timetable and a guided add-period flow, so that no fictitious classes are generated.
32. As a student, I want to mark a date as a holiday with a description, so that no classes are scheduled or cancelled that day.
33. As a student, I want the daily page to use the timetable to show the exact subject for each period and weekday, so that I do not have to re-select subjects every time.

### Automatic 9 PM IST cancellation

34. As a student, I want a server-side job to run every day after 9:00 PM Asia/Kolkata even when my phone is off, so that unmarked classes are closed automatically.
35. As a student, I want the job to inspect the real timetable for that specific date, so that it does not assume five classes or one subject per day.
36. As a student, I want unmarked scheduled periods to become Cancelled records with the correct date, period, and subject, so that my history is complete.
37. As a student, I want existing Present, Absent, and Cancelled records left untouched, so that the job never overwrites my entries.
38. As a student, I want the job to be idempotent, so that running it twice or retrying after a failure never creates duplicates.
39. As a student, I want unscheduled periods and holidays ignored, so that no imaginary classes are cancelled.
40. As a student, I want failed runs logged and retried on a later invocation with catch-up for missed dates, so that an outage does not silently skip a day.
41. As a student, I want an audit history of automatic cancellations with the responsible run, so that I can see exactly what the system changed.
42. As a student, I want to manually trigger a test run in a safe environment, so that I can verify the job before trusting it.
43. As a student, I want to correct an automatically cancelled record later, with that override recorded in the audit history, so that a genuine late entry can still be fixed.

### Manual day closure

44. As a student, I want a daily overview showing total scheduled periods and the Present, Absent, Cancelled, and unmarked counts, so that I can see what is left.
45. As a student, I want the exact missing period numbers listed, so that I know what was not marked.
46. As a student, I want to close the day manually and cancel the remaining unmarked periods in one confirmed action, so that I do not tap each one separately.
47. As a student, I want manual closure and the automatic job to follow identical validation rules, so that both produce the same correct records.

### Calculations and dashboard

48. As a student, I want one overall percentage computed from historical plus recorded Present and Absent counts only, so that it matches college rules.
49. As a student, I want dashboard totals for classes held, attended, missed, overall percentage, required percentage, and progress toward the target, so that I can see my position at a glance.
50. As a student, I want a card for each subject with name, code, held, attended, missed, current percentage, required percentage, safe leaves, and status, so that I can compare courses.
51. As a student, I want green for comfortably safe, yellow for close to the threshold, and red for below the threshold, so that urgent subjects stand out.
52. As a student, I want a list of subjects needing immediate attention, so that I know where to focus.
53. As a student, I want upcoming examinations shown, so that I can plan ahead.
54. As a student, I want a quick summary of today's attendance, so that I know whether I am done for the day.
55. As a student, I want the total safe leaves across subjects where meaningful, so that I can plan a multi-subject break.
56. As a student, I want every number recalculated as soon as a record, historical count, required percentage, or remaining class count changes, so that I never act on stale data.

### Safe-leave calculator

57. As a student, I want the maximum number of future classes I can miss without dropping below my required percentage, so that I can take leave safely.
58. As a student, I want the calculator to include historical attendance, recorded attendance, remaining classes, and the subject's own requirement, so that the answer is trustworthy.
59. As a student, I want a plain-language explanation of the safe-leave result, so that I understand why it is that number.
60. As a student, I want never to see negative safe leaves, so that the UI stays sensible when I am already below target.
61. As a student, I want to know how many consecutive classes I must attend to recover if I am below target, so that I have a concrete recovery plan.
62. As a student, I want my projected percentage if I miss one more class and if I attend every remaining class, so that I can compare outcomes.
63. As a student, I want to know whether reaching the target is still mathematically possible, so that I am warned clearly when it is not.

### Examination planner and simulator

64. As a student, I want each subject's exam date, remaining classes, current percentage, required percentage, and safe leaves shown together, so that I can plan revision and leave.
65. As a student, I want to simulate missing 1, 2, or 3 classes, so that I can see the projected percentage for each option.
66. As a student, I want to simulate attending all remaining classes, so that I can see my best-case percentage.
67. As a student, I want an explicit warning when a simulated leave would drop me below the requirement, so that I do not take a risky leave.

### History, exports, and backup

68. As a student, I want a complete attendance history page, so that I can review the entire semester.
69. As a student, I want to filter history by subject, date range, and status, so that I can narrow down records quickly.
70. As a student, I want to search attendance records, so that I can find a specific entry.
71. As a student, I want to see daily summaries, so that a whole day can be reviewed at once.
72. As a student, I want CSV export of attendance history and subject summaries, so that I can use the data in a spreadsheet.
73. As a student, I want to restore or import previously exported attendance data, so that a lost device does not lose my semester.
74. As a student, I want a full JSON backup, so that subjects, timetable, holidays, and attendance can be restored together.
75. As a phone user, I want to save a backup to Google Drive through the Android file picker and restore from a file in Google Drive, so that my data survives a phone reset without any extra account setup.
76. As a web user, I want download/upload fallback for backups, so that the same feature works in the browser.

### Android and user experience

77. As a student, I want a dark, polished, premium-looking app with a clear accent colour, so that tracking feels pleasant rather than administrative.
78. As a phone user, I want bottom navigation and large touch targets, so that I can use the app one-handed on an Android phone.
79. As a desktop user, I want sidebar navigation, so that the app works well on a larger screen.
80. As a student on a slow connection, I want small bundles and no heavy animations, so that the app opens quickly on a low-end phone.
81. As a student, I want loading, empty, success, and error states everywhere, so that I always know what is happening.
82. As a student, I want a signed APK I can install directly on my phone over Wi-Fi, so that I can use the real Android app before any Play Store release.
83. As a future Play Store publisher, I want a persistent signing keystore and documentation, so that later updates can be signed with the same key.

## Implementation Decisions

### Product and platform

- The product name is **Attendwise**.
- One React + Vite + TypeScript + Tailwind codebase is the product UI. Capacitor wraps that codebase into an Android APK; the same build also runs in a browser.
- Distribution for now is a direct APK install over Wi-Fi from the local dev machine; no Play Store submission in this scope.
- A persistent release keystore is generated locally and stored in a git-ignored properties file; the user is responsible for backing that file up.
- Recording attendance requires an internet connection. No offline queue or local-first database is in scope.
- New accounts start with no subjects, no attendance records, and no timetable entries. No sample or fabricated data is ever seeded for a user.
- All dates are interpreted in Asia/Kolkata (IST), including weekday derivation and the 9 PM cutoff.

### Backend and data

- Node.js + Express + TypeScript API with Zod for request validation.
- PostgreSQL on Neon in a dedicated database, separate from any existing database in the project.
- Passwords are hashed with a salted, slow cryptographic hash. Authentication uses opaque session tokens in httpOnly, SameSite cookies stored hashed in the database, with expiry.
- Every subject, record, timetable entry, and holiday carries a user ID. Every query and mutation is scoped to the authenticated user. Ownership is checked before update/delete.
- Normalized schema for users, subjects, attendance records, timetable, holidays, sessions, and cancellation audit runs.
- Unique constraint on `(user_id, attendance_date, period_number)` prevents duplicate scheduled-class entries; unique constraint on `(user_id, weekday, period_number)` keeps the timetable unambiguous.
- Indexes on user, subject, date, and period columns support history and dashboard queries.
- Attendance status is one of Present, Absent, Cancelled. `cancellation_source` is Manual, Automatic, or null.
- Cancelled records are retained and visible but excluded from held and attended totals in every calculation.
- Holidays suppress scheduled classes for that date; the job does not create records for holidays.
- Historical attended cannot exceed historical held, enforced in validation and again in the database.

### Calculation contract

Attendance and safe leaves are computed by a single reusable server-side function used by the dashboard, subject detail, exam planner, and any export. Inputs: historical held, historical attended, recorded Present, recorded Absent, expected remaining classes, required percentage. Decision-rich formula from the original request:

```
totalHeld = historicalHeld + recordedPresent + recordedAbsent
totalAttended = historicalAttended + recordedPresent
remainingClasses = expectedRemainingClasses
required = requiredPercentage / 100
maximumFutureAbsences = Math.max(
  0,
  totalAttended + remainingClasses - Math.ceil(required * (totalHeld + remainingClasses))
)
```

- Displayed safe leaves are floored at zero and capped at remaining classes so the UI never promises more leave than exists.
- Recovery classes = smallest number of consecutive attended classes needed for `(attended + n) / (held + n) >= required`; undefined when `required` is 100% and current attendance is below it.
- Projections: miss one class, attend all remaining classes, and simulator scenarios for missing 1, 2, and 3 classes.
- Reaching target is possible only if the all-attended projection meets the requirement; otherwise a clear impossibility warning is shown.

### Scheduling and cancellation

- The cancellation operation is one server-side service used by: a Vercel cron endpoint after 9 PM IST, a catch-up endpoint run on later invocations, and the manual day-closure action. There is one implementation of the rules, not three.
- For each eligible date the service resolves the IST weekday, skips holidays, reads active timetable periods, and creates Cancelled records only for periods with no existing record of any status.
- The job never updates existing records; it uses conflict-safe inserts so repeated runs are idempotent.
- Runs are logged in an audit table with date, trigger source, periods checked, records created, failures, and timestamps. Manual corrections to auto-cancelled records are logged as overrides.
- Retry handling: a failed or missed run is caught up by the next invocation, which replays a bounded recent date window. Cron scheduling uses UTC expressions equivalent to 9 PM IST and later catch-up times.
- A manual, authenticated test trigger exists for verifying the job in a test environment.

### API contract (high level)

- Auth: register, login, logout, current user.
- Subjects: list, create, update, delete, detail.
- Attendance: upsert by date+period, update, delete, day overview, day close.
- Timetable: list, create, update, delete.
- Holidays: list, create, delete.
- Dashboard: aggregates, attention list, upcoming exams, today's summary.
- Calculator: subject-safe-leave projection and exam planner scenarios.
- History: filtered/searchable list with pagination and daily summaries.
- Data: CSV attendance export, CSV subject summary export, CSV import, JSON backup, JSON restore, cancellation audit history.
- Cron: protected test/catch-up trigger.

### Google Drive and file handling

- On Android, backup and restore use a small native Capacitor plugin calling the system document picker, so Google Drive appears as a save/open destination without OAuth credentials or Google Cloud setup.
- On web, the same features use download and file upload.
- JSON backup contains all user-owned data; CSV import supports attendance records and subject summaries previously exported by the app.

### UX implementation

- Dark theme with a professional accent colour, subtle borders, strong contrast, clean cards, and simple progress indicators rather than heavy chart libraries.
- Bottom navigation on phone widths; sidebar navigation on desktop widths.
- Daily page prioritises the scheduled periods for the selected date and presents status as short, obvious buttons.
- All remote-data screens have explicit loading, empty, error, and success feedback.

## Testing Decisions

A good test exercises externally observable behaviour with real persistence and real time semantics; it does not assert on internal helper implementation details or mock the database. Where a seam can cover several concerns, prefer the higher seam.

- **Primary seam — HTTP API against a dedicated test database.** Register a test user, create subjects, configure a timetable, insert historical counts, mark Present/Absent/Cancelled, edit and delete records, and read the dashboard/calculator/history responses. This single seam covers validation, authorization, persistence, and calculation correctness end to end.
- **Cancellation seam — the same HTTP API's protected test trigger against the test database.** Create a multi-subject timetable with different subjects in different periods, leave one period unmarked, run the job, assert the unmarked period became Cancelled with correct date/period/subject and that Present/Absent rows are unchanged. Run it a second time and assert no duplicates. Add a holiday and an unscheduled period and assert neither is cancelled. Inspect the audit response. This is the same code path the cron uses, so no separate scheduler mock is needed.
- **Calculation seam — focused unit tests on the pure calculation function** are acceptable as a fast companion because the formula is the highest-risk logic, but the API seam remains authoritative for behaviour.
- **UI seam — Playwright at a phone-sized viewport** against the local dev server verifies navigation, empty states, daily entry taps, dashboard rendering, and visible validation messages. This is a separate seam only because the Android requirement cannot be verified through the API.
- **Device seam — manual install of the built APK on the user's phone over Wi‑Fi** verifies that the Android wrapper, signing, and system file picker work on real hardware.
- No prior art exists in the repository; it is empty. No existing test seams or domain glossary were available to reuse.

## Out of Scope

- Offline attendance recording, local-first sync, and conflict resolution.
- Google Drive API/OAuth integration, account-level sync, or background Drive syncing; only the Android system file picker is used.
- Play Store submission, app review, and Play App Signing.
- Import/migration of any pre-existing attendance spreadsheet; accounts start empty.
- iOS app, desktop native app, shared/joint accounts, organisations, or multi-student dashboards.
- Push notifications, SMS/email reminders, SMS attendance capture, and college-system integrations.
- Heavy charting libraries, custom animations, and complex theming beyond dark mode.
- Deploying to Vercel until the user explicitly approves after local testing.
- Altering, deleting, or reusing the existing Neon database or existing Vercel projects.

## Further Notes

- The workspace is empty: there is no existing architecture, domain glossary, ADR, or test suite to respect or extend.
- The user wants an Android app above all; the APK is the primary deliverable, with the browser build retained as the shared codebase.
- The 9 PM rule is a hard requirement and must not be simulated in the browser.
- An issue tracker and triage-label vocabulary were not supplied with this request, so this draft has not been published to a tracker; run `/setup-matt-pocock-skills` if tracker publishing is wanted.
- After local tests pass, the remaining manual steps are: user approval to deploy, Vercel environment variables, cron configuration, and phone verification of the APK.
