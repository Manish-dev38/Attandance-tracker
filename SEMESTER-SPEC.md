# Attendwise Semester Timetables — Specification

Status: Draft synthesized from the confirmed design decisions. Complements `SPEC.md` (student app) and `ADMIN-SPEC.md` (admin attendance management).

## Problem Statement

As a student, I receive a new printed timetable each semester. The app currently has a single flat weekly timetable, so I cannot keep a new semester’s schedule without destroying the old one, and I cannot represent merged lab blocks, non-class slots such as LUNCH/LIB/SPORTS, room numbers, or custom period times. I want to create a new semester from a timetable like the one I was given, keep previous semesters intact, and have automatic cancellation and admin marking follow the new timetable automatically.

## Solution

Add a semesters model with name, effective start/end dates, active flag, default room and an editable period-time template. Timetable slots, holidays and subjects belong to a semester. A visual weekly grid editor plus a structured paste input lets the user build a semester quickly, including multi-period lab blocks with a shared label, optional room text and non-class slots. Existing flat timetable data is migrated into an archived legacy semester so history is preserved. The 9 PM cancellation job, student dashboard/history and admin bulk marking all use the active semester for the selected date.

## User Stories

### Semesters

1. As a student, I want to create a semester with a name, start date, end date and default room, so that a new timetable has a clear home.
2. As a student, I want to enter a name such as “6th Semester 2026-27” and an effective-from date such as 06/07/2026, so that the app matches my college notice.
3. As a student, I want to set one semester as active, so that daily tracking, calculations and automatic cancellation know which schedule to use.
4. As a student, I want previous semesters preserved and selectable for history, so that old attendance remains accurate and viewable.
5. As a student, I want dates outside a semester’s start/end range ignored by the cancellation job, so that it never applies the wrong timetable.
6. As a student, I want a new semester to start with zero historical attendance, so that no fake carry-over numbers appear.
7. As a student, I want my existing subjects and records migrated into an archived legacy semester automatically, so that upgrading does not lose data.
8. As an admin, I want each student’s active semester used when I bulk-mark attendance, so that I mark the classes they actually have that day.
9. As an admin, I want students without a configured active semester reported as “not scheduled”, so that no timetable is guessed for them.

### Period times and non-class slots

10. As a student, I want to define the seven period times from my timetable — 9:30–10:20, 10:20–11:10, 11:10–12:00, 12:00–12:50, 1:40–2:30, 2:30–3:20, 3:20–4:10 — so that the daily page shows my real schedule.
11. As a student, I want LUNCH marked as a break/non-class slot, so that it is displayed but never creates an attendance record.
12. As a student, I want LIB and SPORTS marked as non-class slots, so that they never affect attendance or automatic cancellation.
13. As a student, I want to edit period times later, so that a revised timetable can be applied.

### Weekly grid and lab blocks

14. As a student, I want a Monday-to-Saturday grid where I tap a period cell and choose a subject, so that building a timetable takes a few taps.
15. As a student, I want to assign a different subject to every period, so that a schedule like CN, DevOps, DAA, PPL on Monday is represented correctly.
16. As a student, I want to mark a range of periods as one lab block with a shared label — for example CN LAB(324) across periods 5–7 on Monday — so that the grid shows the merged block while each period remains a separate schedulable class.
17. As a student, I want a room shown per semester and optionally overridden per slot — for example default room 306 and lab rooms 324 or 124 — so that the timetable is readable.
18. As a student, I want to edit or delete any slot, so that a changed schedule can be corrected.
19. As a student, I want subjects auto-created from the codes I enter — CN, DevOps, DAA, PPL, CG, IPR — with my default 75% requirement and zero attendance, so that I do not have to add them separately first.
20. As a student, I want to rename an auto-created subject later, so that CN can become Computer Networks.
21. As a student, I want to paste a structured timetable in one step, so that I can enter a printed timetable quickly without tapping every cell.
22. As a student, I want the paste format to support one line per weekday, period-to-subject tokens and ranges for labs, so that merged blocks are preserved.
23. As a student, I want a preview of the parsed timetable before saving, so that a typo does not replace my schedule.

### Holidays and cancellation

24. As a student, I want holidays scoped to a semester, so that a holiday in one semester does not affect another.
25. As a student, I want the 9 PM job to skip dates outside the active semester range, so that it does not use the wrong timetable.
26. As a student, I want the job to ignore non-class slots, so that LUNCH, LIB and SPORTS are never cancelled.
27. As a student, I want each period of a lab block treated as its own scheduled class, so that a lab with three periods produces three records if all are unmarked.

### Dashboard, history and admin

28. As a student, I want the Dashboard and Daily page to use the active semester, so that I see today’s correct subjects.
29. As a student, I want the history page filterable by semester, so that I can review a past semester without mixing it with the current one.
30. As an admin, I want the all-student overview to use each student’s active semester subjects, so that percentages reflect the current term.
31. As an admin, I want bulk marking to resolve each student’s active-semester timetable for the selected date, so that the same rules apply for everyone.

## Implementation Decisions

### Semester model

- Add a per-user `semesters` entity: name, start date, end date, active flag, default room, timestamps.
- Add a per-semester `period_times` entity: period number, start time, end time, break/non-class flag. This replaces hardcoded period times.
- Add `semester_id` to timetable slots, holidays and subjects. The active semester is unique per user.
- Add `block_label` and optional `room` to timetable slots. A lab block is stored as one row per period with the same subject and the same block label, so existing unique constraints remain valid.
- Add `is_class` (or equivalent non-class flag) to timetable slots. LUNCH, LIB and SPORTS are stored as non-class rows.

### Migration

- Existing flat timetable rows, holidays and subjects are assigned to an archived “Previous timetable” semester per affected user with a wide historical date range and `is_active=false`.
- Existing attendance records and percentages are not changed. No new attendance data is generated.
- The unique key for timetable slots becomes user + semester + weekday + period; the old user + weekday + period constraint is replaced through an expand-and-contract migration so existing rows stay valid.

### Timetable editing

- The primary UI is a weekly grid for the active semester, with tap-to-assign subject selection, period times shown from the template, and controls for block label, room and non-class flag.
- A structured paste format is supported: one line per weekday, `period=subject` tokens, ranges such as `5-7="CN LAB(324)"`, and a way to declare non-class slots. A preview is shown before saving.
- OCR/image upload is out of scope; the supplied image is transcribed into the structured format by the user.
- Subjects referenced by the timetable are auto-created if missing, with the user's default required percentage and zero historical counts. They remain fully editable.

### Calculation and scheduling

- The safe-leave calculation itself is unchanged; only the subject set and timetable source are semester-scoped.
- The 9 PM cancellation service resolves the active semester for the date; if none exists or the date is outside its range, it logs a skip and creates nothing.
- Non-class slots and holidays are ignored. Every period of a lab block is a separate scheduled class.
- Admin bulk marking and manual marking continue to use the same no-overwrite rule and resolve periods through the active semester.

### Freshness and history

- Dashboard, Daily, history and admin pages read from the active semester by default. History retains a semester filter for past terms.
- Student app refresh behavior (on foreground plus 30-second polling) is unchanged.

## Testing Decisions

A good test exercises externally observable behavior through the real API and database.

- **Primary seam — existing HTTP API tests with the dedicated test database.** Extend them with semester creation, activation, legacy migration behavior, subject auto-creation, period templates, non-class slots, lab blocks, date-range skips, history filtering and admin bulk marking against the active semester. No new harness.
- **Scheduling seam — the same API tests.** Verify the 9 PM job uses the active semester, ignores non-class slots, and creates one record per lab-block period when unmarked. Reuse existing cancellation tests as prior art.
- **Parsing seam — focused unit tests** for the structured paste grammar and range expansion. The API seam remains authoritative.
- **UI seam — Playwright at phone and desktop viewports.** Verify creating a semester, building the weekly grid, saving a lab block, and seeing the correct periods on the Daily page. Prior art: existing mobile smoke test.
- No new realtime seams; refresh behavior is already covered.

## Out of Scope

- OCR or direct image upload of a timetable.
- Sharing one class timetable across accounts; each user owns their semesters. Admin marking uses each student’s own active semester.
- Automatically deriving exam dates or attendance numbers from the image.
- Changing the safe-leave formula or automatic-cancellation time.
- Copying attendance or subject history into a new semester.
- Play Store or iOS work.

## Further Notes

- The supplied image is a printout; the header text “III B.TECH CSE I SEMESTER” is not authoritative. The app uses the name and dates entered by the user.
- The app must not fabricate attendance records when subjects are auto-created from timetable codes.
- The deployed Vercel project is not Git-linked, so this feature requires a manual redeploy after code is merged.
- No glossary or ADRs exist; no domain vocabulary was available to reuse beyond existing specs.
