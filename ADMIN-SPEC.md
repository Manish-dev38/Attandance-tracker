# Attendwise Admin Attendance Management — Specification

Status: Draft synthesized from the confirmed design decisions. Complements `SPEC.md` (the original student app).

## Problem Statement

As the person responsible for attendance in a class, I need to see every registered student’s attendance percentage and history in one place, and I need to mark attendance for many students quickly by entering only the last three digits of their roll numbers. Right now Attendwise is private per student: there is no admin role, no roll number, no cross-student view and no way for one person to record attendance on behalf of students. Marking must appear on the students’ own apps without replacing records they already made.

## Solution

Add a role-gated admin area to the existing Attendwise app. Admin identity comes from an environment allowlist checked at login, so nobody can register as an admin. Students get an optional, globally unique full roll number that they or an admin can set. The admin area provides a read-only all-student overview and detail pages, plus two marking flows: a fast bulk form that accepts last-three-digit roll-number codes, one status, a date and an optional subject filter, with a preview and final confirmation; and a single-student manual form using the full roll number for unscheduled exceptions. All admin writes are audited with before/after values, and existing records are never overwritten by admin actions. Students see newly created records on their next app refresh (foreground refresh plus 30-second polling on the relevant screens).

## User Stories

### Admin identity and access

1. As the app owner, I want my email configured as an admin in the deployment environment, so that I get admin access without a separate registration flow.
2. As an admin, I want to log in with my normal email and password and receive admin privileges automatically, so that I do not maintain two accounts.
3. As a student, I want the admin area completely hidden from my navigation and blocked on the server, so that I cannot see or change anyone else’s data.
4. As an admin, I want every admin API request checked against my server-side role, so that hiding the UI is not the only protection.
5. As an admin, I want my role to be derived from the environment allowlist on every login, so that removing an email from the allowlist revokes access at the next login.
6. As an admin, I want failed or unauthorized access attempts rejected with a clear message, so that I know when a session is not privileged.

### Student identity and roll numbers

7. As a student, I want to set my full roll number in my profile, so that the admin can find me quickly.
8. As an admin, I want to set or correct a student’s full roll number from their detail page, so that existing accounts can be onboarded.
9. As the system, I want full roll numbers globally unique and compared case-insensitively, so that a code never points to two different people by full value.
10. As an admin, I want to enter only the last three digits of a roll number in the bulk form, so that I can type many students quickly.
11. As the system, I want the three-digit code matched as a case-insensitive suffix of the stored full roll number, so that formatting differences do not cause misses.
12. As an admin, I want a three-digit code that matches more than one student reported as ambiguous and skipped, so that the system never guesses who I meant.
13. As an admin, I want unregistered codes reported as “not found” and never auto-created as accounts, so that a typo cannot create a fake student.

### All-student overview

14. As an admin, I want a list of all registered students with name, full roll number and overall attendance percentage, so that I can scan the whole class at once.
15. As an admin, I want to search the student list by name or roll number, so that I can find one student quickly.
16. As an admin, I want each student row to show classes held, attended, missed and safe leaves, so that I can spot problems without opening every record.
17. As an admin, I want to sort students by percentage or roll number, so that the weakest students surface first.
18. As an admin, I want to open any student’s detail page, so that I can see their subjects and attendance history.
19. As an admin, I want each student’s subject cards to show current percentage, required percentage, safe leaves and status, so that I can understand their position subject by subject.
20. As an admin, I want the student’s complete attendance history with date, period, subject, status and source, so that I can audit what happened.
21. As an admin, I want daily summaries for that student, so that I can review a whole day at once.
22. As an admin, I want the student’s exam dates and remaining classes visible, so that I can plan with them.
23. As an admin, I want opening a student’s history logged with my identity and timestamp, so that there is a full paper trail.
24. As an admin, I want the student data read-only, so that browsing cannot accidentally change it.

### Bulk attendance marking

25. As an admin, I want a dedicated bulk marking page, so that daily attendance does not require visiting each student’s account.
26. As an admin, I want to choose a date with a date picker defaulting to today in India Standard Time, so that I mark the correct day.
27. As an admin, I want one status selector — Present, Absent or Cancelled — applied to all valid roll numbers in the batch, so that I can complete a whole class in one action.
28. As an admin, I want a subject dropdown that defaults to “All scheduled subjects” and can be narrowed to one subject, so that I can see and choose what is being marked.
29. As an admin, I want paste roll-number codes separated by commas, spaces or newlines, so that I can paste from a list or type quickly.
30. As the system, I want to trim whitespace, deduplicate codes and cap a batch at 200 entries, so that input stays predictable and safe.
31. As the system, I want each code resolved against each student’s own timetable for the selected date, so that the app never assumes the same subjects for everyone.
32. As an admin, I want all unmarked scheduled periods for that date marked when the subject filter is “All”, so that one action closes the day for every matched student.
33. As an admin, I want only the selected subject’s unmarked scheduled periods marked when I narrow the filter, so that I can target a single class.
34. As an admin, I want a student with no scheduled period for the selected subject reported as “not scheduled” and skipped, so that no invented record is created.
35. As an admin, I want an existing record for a target period reported as a conflict and skipped, so that no student’s entry is overwritten.
36. As an admin, I want the rest of the batch to continue even when some entries conflict, so that one mistake does not block everyone.
37. As an admin, I want a preview before applying showing matched names and full roll numbers, date, subject filter, exact periods to be marked, conflicts, ambiguous codes, not-found codes and not-scheduled cases, so that I can verify the batch.
38. As an admin, I want one final confirm button after the preview, so that nothing is written by accident.
39. As an admin, I want a result summary after applying listing what was created and what was skipped with reasons, so that I can follow up on exceptions.
40. As an admin, I want each created record to identify the admin who marked it, so that history is attributable.
41. As an admin, I want cancelled classes from bulk marking to follow the same rules as the automatic job — no effect on classes held or attended — so that percentages stay correct.

### Single-student manual marking

42. As an admin, I want a separate manual form using the full roll number, so that I can target exactly one student.
43. As an admin, I want the manual form to accept subject and period explicitly, so that an unscheduled or extra class can be recorded.
44. As an admin, I want the manual form to use the selected date and one status, so that it matches the bulk flow.
45. As the system, I want the manual form to apply the same duplicate rule and never overwrite an existing record, so that both forms behave identically.
46. As an admin, I want a conflict shown clearly when the target slot already has a record, so that I can use the normal correction flow instead.

### Auditing and exports

47. As an admin, I want every mark and correction logged with admin ID, student ID, date, period, subject, before/after status and timestamp, so that changes are traceable.
48. As an admin, I want an audit page where I can filter these events, so that I can investigate a disputed entry.
49. As an admin, I want CSV export of all students’ attendance and subject summaries, so that I can use the data in a spreadsheet.
50. As an admin, I want each export logged, so that I know when data left the app.

### Student-side effect

51. As a student, I want attendance marked by the admin to appear in my dashboard and daily page after a short refresh, so that my app reflects the official record.
52. As a student, I want no notification or pop-up when an admin marks attendance, so that the app stays quiet.
53. As a student, I want my existing records untouched by admin bulk marking, so that my own entries are not silently replaced.

## Implementation Decisions

### Identity and authorization

- Add an `ADMIN_EMAILS` environment allowlist. On login and on session validation, the user’s email is compared case-insensitively with the allowlist and stored as a boolean admin flag on the user row.
- Admin role is never self-assignable through registration or profile editing. The only way to become or stop being an admin is the environment allowlist.
- All admin endpoints are behind a server-side role guard in addition to UI gating. The admin area is a dedicated role-gated section, visible in the desktop sidebar and the mobile “More” sheet only for admins.
- The existing session-cookie authentication is reused; there is no second login system.

### Data model changes

- Add an optional, globally unique, case-insensitive `roll_number` column to users. It can be set by the student in their profile or by an admin from the student detail page.
- Add a boolean admin flag to users, derived from the allowlist.
- Extend the attendance audit model with an actor: admin marks and corrections record the acting admin, the affected student, the record, and before/after values. Add distinct actions for admin mark, admin correction, admin history view and admin export.
- Add an optional “recorded by admin” reference on attendance records so student history can show the source of an entry. Existing records remain valid with this empty.
- Keep the existing unique constraint on user + date + period. No new duplicate-permissive path is introduced.

### Shared rules and services

- Bulk and manual marking reuse the existing scheduling and validation logic from the student Daily page: resolve active timetable periods for the selected weekday, skip holidays, and never count cancelled classes toward attendance.
- A shared “create only if absent” operation enforces the no-overwrite rule. The student Daily page keeps its existing correction behavior; admin paths use the non-overwriting variant.
- Conflict detection is performed before writing, and the preview is derived from the same computation used by the final apply, so the preview cannot disagree with the result.
- The automatic 9 PM cancellation service remains unchanged and still never modifies existing records.

### Bulk flow contract

- Input: comma/space/newline separated three-digit codes, trimmed, deduplicated, capped at 200.
- Matching: full roll numbers are stored; codes match as case-insensitive suffixes. Ambiguous matches are skipped and reported with candidate names; unmatched codes are reported as not found.
- Date: defaults to today in Asia/Kolkata; any valid date can be chosen.
- Subject filter: “All scheduled subjects” by default, or one subject. With “All”, every unmarked scheduled period for that student and date is a candidate. With one subject selected, only that subject’s unmarked scheduled periods are candidates.
- Status: one selection for the whole batch.
- Preview: matched students with full roll numbers, exact periods and subjects, conflicts, ambiguous codes, not-found codes and not-scheduled cases. Apply happens only after explicit confirmation.
- Result: created records listed by student, roll number, date, period and subject; skipped entries listed with reason.
- No student accounts are created from bulk input.

### Manual flow contract

- Full roll number, date, subject, period and one status.
- Can target a period not present in the timetable, for exceptions.
- Still subject to the unique user + date + period constraint and the no-overwrite rule.

### Freshness

- Admin writes commit immediately to the database.
- Student apps fetch fresh data when brought to the foreground and poll the Dashboard and Daily screens every 30 seconds while open. No WebSocket, push or realtime subscription is introduced.
- No student-facing notification is sent for admin marks.

### Reporting and auditing

- Admin overview and student detail are read-only except for roll-number correction.
- Admin CSV exports reuse the existing CSV format and are logged.
- Audit entries are attributable to a specific admin and a specific student, with before/after values for every status change.

## Testing Decisions

A good test exercises externally observable behavior through the real API and database, not internal helper implementation details.

- **Primary seam — the existing HTTP API test suite with the dedicated test database.** Extend it with admin scenarios: non-admin forbidden, admin allowed, roll-number assignment, full and suffix lookup, ambiguity, not-found, bulk preview/apply, conflicts, no overwrite, single-student manual marking, audit entries, CSV export and student-side reads reflecting new records. This is the same seam already used for the original app, so no new harness is needed.
- **Scheduling seam — the same API test database.** Verify bulk marking uses each student’s own timetable, skips holidays and unscheduled periods, and that the 9 PM cancellation job does not alter admin-created records. Reuse the existing cancellation tests as prior art.
- **Parsing seam — focused unit tests** for three-digit parsing, deduplication, cap enforcement and suffix matching, because these are the highest-risk pure functions. The API seam remains authoritative.
- **UI seam — Playwright at phone and desktop viewports.** Verify admin navigation is hidden for students, the bulk preview/confirm flow shows the expected data, and a student view shows new records after refresh. Prior art: the existing mobile smoke test.
- **No new seams** are proposed for realtime delivery because there is no realtime component.

## Out of Scope

- No separate admin login system or admin-only password.
- No self-registration into the admin role.
- No admin ability to delete students, reset passwords, change required percentages, edit subjects, holidays or timetables, except setting/correcting roll numbers.
- No push notifications, SMS or email alerts to students when admin marks attendance.
- No realtime/WebSocket sync; refresh-based freshness only.
- No creation of student accounts from roll-number input.
- No bulk editing of historical records; conflicts are reported, not overwritten.
- No changes to the 9 PM automatic cancellation rules.
- No iOS app or Play Store work.

## Further Notes

- Existing live accounts have no roll numbers; admin must assign them (or students set them in profile) before bulk lookup works.
- Because roll numbers are only three digits at input time, ambiguity reporting and the preview are essential safety features.
- The deployed app is not Git-linked, so implementing this spec will require a manual Vercel redeploy after code is merged.
- No domain glossary or ADRs exist in the repository yet; no domain vocabulary or architecture decisions were available to reuse beyond the existing `SPEC.md`.
- Issue tracker and triage labels are already configured in `docs/agents/`, so this spec will be published with `ready-for-agent`.
