import 'dotenv/config'
import assert from 'node:assert/strict'
import { istDateKey } from '../shared/time'
import test from 'node:test'
import type { AddressInfo } from 'node:net'

process.env.NODE_ENV = 'test'
process.env.NO_LISTEN = '1'
process.env.ENABLE_LAZY_CATCHUP = 'false'
const adminEmail = `attendwise-admin-${Date.now()}@example.com`
process.env.ADMIN_EMAILS = adminEmail
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL

const { app } = await import('../server/index')
const { query } = await import('../server/db')
const server = app.listen(0)
const port = (server.address() as AddressInfo).port
const base = `http://127.0.0.1:${port}/api`
const email = `attendwise-test-${Date.now()}@example.com`
let cookie = ''
let primaryCookie = ''
const extraEmails: string[] = []

interface Resp {
  status: number
  body: any
  text: string
  cookie?: string
}

async function call(path: string, options: { method?: string; body?: unknown; cookie?: string } = {}): Promise<Resp> {
  const res = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.cookie ?? cookie ? { Cookie: options.cookie ?? cookie } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const text = await res.text()
  let body: any = null
  try {
    body = JSON.parse(text)
  } catch {
    body = text
  }
  const setCookie = res.headers.get('set-cookie')
  const sessionCookie = setCookie?.startsWith('aw_session=') ? setCookie.split(';')[0] : undefined
  if (sessionCookie) cookie = sessionCookie
  return { status: res.status, body, text, cookie: sessionCookie }
}

function ok(resp: Resp, expected = 200) {
  assert.equal(resp.status, expected, JSON.stringify(resp.body))
  return resp.body
}

test('Attendwise end-to-end: real database, calculations and scheduled cancellation', async (t) => {
  let subjectIds: Record<string, string> = {}
  let adminFixtures: any = null

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await query('DELETE FROM users WHERE email=$1', [email])
    for (const extra of extraEmails) await query('DELETE FROM users WHERE email=$1', [extra])
    const { pool } = await import('../server/db')
    await pool.end()
  })

  await t.test('register and empty state', async () => {
    const res = await call('/auth/register', {
      method: 'POST',
      body: { name: 'Test Student', email, password: 'testpassword123' },
    })
    const body = ok(res, 201)
    assert.ok(cookie.startsWith('aw_session='))
    primaryCookie = cookie
    assert.equal(body.user.email, email)

    const dashboard = ok(await call('/dashboard')).overall
    assert.equal(dashboard.totalHeld, 0)
    assert.equal(dashboard.percentage, null)
    assert.deepEqual(ok(await call('/subjects')).subjects, [])
    assert.deepEqual(ok(await call('/timetable')).slots, [])
  })

  await t.test('subject management and validation', async () => {
    const invalid = await call('/subjects', {
      method: 'POST',
      body: { name: 'Bad', code: 'BAD', historicalHeld: 2, historicalAttended: 3 },
    })
    assert.equal(invalid.status, 400)
    assert.match(invalid.body.error, /cannot exceed/)

    const specs = [
      { name: 'Mathematics', code: 'MA101', historicalHeld: 10, historicalAttended: 8, remainingClasses: 20, requiredPercentage: 75 },
      { name: 'Physics', code: 'PH101', remainingClasses: 18, requiredPercentage: 75 },
      { name: 'DBMS', code: 'CS201', remainingClasses: 12, requiredPercentage: 80 },
      { name: 'Operating Systems', code: 'CS202', remainingClasses: 14, requiredPercentage: 75 },
    ]
    for (const spec of specs) {
      const created = ok(await call('/subjects', { method: 'POST', body: spec }), 201)
      assert.equal(created.subject.calculation.requiredPercentage, spec.requiredPercentage)
      subjectIds[spec.code] = created.subject.id
    }
    assert.equal(ok(await call('/subjects')).subjects.length, 4)

    const edited = ok(
      await call(`/subjects/${subjectIds.CS201}`, {
        method: 'PUT',
        body: { examDate: '2026-12-20', remainingClasses: 10 },
      }),
    )
    assert.equal(edited.subject.exam_date, '2026-12-20')
    assert.equal(edited.subject.calculation.scenarios.length, 4)
  })

  await t.test('present, absent and cancelled records; cancelled does not count', async () => {
    const date = '2026-12-01'
    ok(
      await call('/attendance', {
        method: 'POST',
        body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 1, status: 'Present' },
      }),
      201,
    )
    ok(
      await call('/attendance', {
        method: 'POST',
        body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 2, status: 'Absent' },
      }),
      201,
    )
    ok(
      await call('/attendance', {
        method: 'POST',
        body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 3, status: 'Cancelled' },
      }),
      201,
    )
    const subjects = ok(await call('/subjects')).subjects
    const math = subjects.find((s: any) => s.code === 'MA101')
    assert.equal(math.calculation.totalHeld, 12)
    assert.equal(math.calculation.totalAttended, 9)
    assert.equal(math.calculation.percentage, 75)
    assert.equal(math.calculation.totalAbsent, 3)

    const overwritten = ok(
      await call('/attendance', {
        method: 'POST',
        body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 1, status: 'Absent' },
      }),
      201,
    )
    assert.equal(overwritten.record.status, 'Absent')
    const history = ok(await call('/attendance/history?limit=100'))
    assert.equal(history.rows.filter((r: any) => r.attendance_date === date).length, 3)
  })

  await t.test('timetable with different subjects and auto-cancellation', async () => {
    const date = '2026-12-01'
    const slots = [
      { weekday: 2, periodNumber: 1, subjectId: subjectIds.MA101, startTime: '09:00', endTime: '09:45' },
      { weekday: 2, periodNumber: 2, subjectId: subjectIds.PH101 },
      { weekday: 2, periodNumber: 3, subjectId: subjectIds.CS201 },
      { weekday: 2, periodNumber: 4, subjectId: subjectIds.CS202 },
    ]
    for (const slot of slots) ok(await call('/timetable', { method: 'POST', body: slot }), 201)

    const before = ok(await call(`/attendance/day?date=${date}`))
    assert.equal(before.counts.scheduled, 4)
    assert.deepEqual(before.missingPeriods, [4])

    const run = ok(
      await call(`/cron/auto-cancel?date=${date}&secret=${process.env.CRON_SECRET}`),
    )
    const mine = run.results.find((r: any) => r.createdRecords.some((c: any) => c.date === date))
    assert.ok(mine)
    assert.ok(mine.createdRecords.some((c: any) => c.periodNumber === 4 && c.subjectName === 'Operating Systems'))

    const after = ok(await call(`/attendance/day?date=${date}`))
    const byPeriod = new Map<number, any>(after.items.map((i: any): [number, any] => [i.periodNumber, i]))
    assert.equal(byPeriod.get(1)?.status, 'Absent')
    assert.equal(byPeriod.get(2)?.status, 'Absent')
    assert.equal(byPeriod.get(3)?.status, 'Cancelled')
    assert.equal(byPeriod.get(4)?.status, 'Cancelled')
    assert.equal((byPeriod.get(4) as any).cancellationSource, 'Automatic')
    assert.equal(after.counts.unmarked, 0)
    assert.equal((byPeriod.get(9) ?? undefined), undefined, 'unscheduled periods are never generated')

    const again = ok(
      await call(`/cron/auto-cancel?date=${date}&secret=${process.env.CRON_SECRET}`),
    )
    const second = again.results.find((r: any) => r.targetDate === date)
    assert.equal(second.recordsCreated, 0)
    const history = ok(await call('/attendance/history?limit=100'))
    assert.equal(history.rows.filter((r: any) => r.attendance_date === date && r.period_number === 4).length, 1)

    const audit = ok(await call('/audit')).events
    assert.ok(audit.some((e: any) => e.action === 'auto_cancelled' && e.period_number === 4))
  })

  await t.test('holidays are ignored', async () => {
    ok(await call('/holidays', { method: 'POST', body: { holidayDate: '2026-12-02', description: 'College festival' } }), 201)
    ok(
      await call('/timetable', {
        method: 'POST',
        body: { weekday: 3, periodNumber: 1, subjectId: subjectIds.MA101 },
      }),
      201,
    )
    const run = ok(await call(`/cron/auto-cancel?date=2026-12-02&secret=${process.env.CRON_SECRET}`))
    assert.ok(run.results.some((r: any) => r.targetDate === '2026-12-02' && r.skipped === 'holiday'))
    const day = ok(await call('/attendance/day?date=2026-12-02'))
    assert.equal(day.records.length, 0)
  })

  await t.test('manual day closure uses the same rules', async () => {
    const date = '2026-12-03'
    for (const [period, code] of [[1, 'MA101'], [2, 'PH101'], [3, 'CS201']] as const) {
      ok(
        await call('/timetable', {
          method: 'POST',
          body: { weekday: 4, periodNumber: period, subjectId: subjectIds[code] },
        }),
        201,
      )
    }
    ok(
      await call('/attendance', {
        method: 'POST',
        body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 1, status: 'Present' },
      }),
      201,
    )
    const before = ok(await call(`/attendance/day?date=${date}`))
    assert.deepEqual(before.missingPeriods, [2, 3])
    const closed = ok(await call('/attendance/close-day', { method: 'POST', body: { attendanceDate: date } }))
    assert.equal(closed.recordsCreated, 2)
    assert.ok(closed.createdRecords.every((r: any) => r.date === date))
    const after = ok(await call(`/attendance/day?date=${date}`))
    assert.equal(after.counts.unmarked, 0)
    assert.equal(after.items.find((i: any) => i.periodNumber === 2).cancellationSource, 'Manual')
  })

  await t.test('safe-leave calculator and planner', async () => {
    const planner = ok(await call('/planner'))
    const math = planner.subjects.find((s: any) => s.code === 'MA101')
    assert.equal(math.calculation.totalHeld, 13)
    assert.equal(math.calculation.totalAttended, 9)
    assert.equal(math.calculation.scenarios.length, 4)
    assert.ok(math.calculation.safeLeaves >= 0)
    const calculated = ok(await call(`/calculator/${subjectIds.MA101}`))
    assert.ok(calculated.calculation.explanation.length > 0)
  })

  await t.test('edit, delete and persistence after logout/login', async () => {
    const day = ok(await call('/attendance/day?date=2026-12-01'))
    const record = day.items.find((i: any) => i.periodNumber === 1)
    ok(
      await call(`/attendance/${record.recordId}`, {
        method: 'PUT',
        body: { status: 'Present' },
      }),
    )
    const corrected = ok(await call('/attendance/day?date=2026-12-01'))
    assert.equal(corrected.items.find((i: any) => i.periodNumber === 1).status, 'Present')
    const audit = ok(await call('/audit')).events
    assert.ok(audit.some((e: any) => e.action === 'status_corrected'))

    const history = ok(await call('/attendance/history?limit=100'))
    const toDelete = history.rows.find((r: any) => r.attendance_date === '2026-12-03' && r.period_number === 3)
    ok(await call(`/attendance/${toDelete.id}`, { method: 'DELETE' }))
    const afterDelete = ok(await call('/attendance/history?limit=100'))
    assert.equal(afterDelete.rows.some((r: any) => r.id === toDelete.id), false)

    ok(await call('/auth/logout', { method: 'POST' }))
    const denied = await call('/dashboard')
    assert.equal(denied.status, 401)
    ok(
      await call('/auth/login', {
        method: 'POST',
        body: { email, password: 'testpassword123' },
      }),
    )
    primaryCookie = cookie
    const dashboard = ok(await call('/dashboard'))
    assert.equal(dashboard.overall.totalHeld, 13)
    assert.equal(dashboard.subjects.length, 4)
  })

  await t.test('CSV exports, import and JSON backup', async () => {
    const attendanceCsv = ok(await call('/data/export/attendance.csv'))
    assert.match(attendanceCsv, /attendance_date,period_number,subject_code/)
    assert.match(attendanceCsv, /MA101/)
    const subjectsCsv = ok(await call('/data/export/subjects.csv'))
    assert.match(subjectsCsv, /safe_leaves/)
    const backup = ok(await call('/data/backup.json'))
    assert.equal(backup.format, 'attendwise-backup')
    assert.equal(backup.subjects.length, 4)

    const csv = 'attendance_date,period_number,subject_code,subject_name,status\n2025-01-06,1,MA101,Mathematics,Present\n'
    const imported = ok(await call('/data/import/attendance.csv', { method: 'POST', body: { csv } }))
    assert.equal(imported.imported, 1)
    const backupImport = ok(await call('/data/import/attendance.csv', { method: 'POST', body: { csv } }))
    assert.equal(backupImport.imported, 1, 're-import is idempotent')

    const restored = ok(await call('/data/restore.json', { method: 'POST', body: backup }))
    assert.ok(restored.subjects >= 4)
    assert.equal(restored.attendance, 0, 'restore does not duplicate existing records')
  })

  await t.test('admin access control and roll numbers', async () => {
    extraEmails.push(adminEmail)
    const adminReg = await call('/auth/register', { method: 'POST', body: { name: 'Admin', email: adminEmail, password: 'adminpass123' } })
    const adminCookie = adminReg.cookie!
    ok(adminReg, 201)
    assert.equal(adminReg.body.user.is_admin, true)

    const denied = await call('/admin/students', { cookie: primaryCookie })
    assert.equal(denied.status, 403)
    const allowed = ok(await call('/admin/students', { cookie: adminCookie }))
    assert.ok(allowed.students.some((s: any) => s.email === email))

    const student2Email = `attendwise-s2-${Date.now()}@example.com`
    const student3Email = `attendwise-s3-${Date.now()}@example.com`
    extraEmails.push(student2Email, student3Email)
    const s2 = ok(await call('/auth/register', { method: 'POST', body: { name: 'Student Two', email: student2Email, password: 'studentpass123' } }), 201)
    const s3 = ok(await call('/auth/register', { method: 'POST', body: { name: 'Student Three', email: student3Email, password: 'studentpass123' } }), 201)
    const s2Cookie = s2.cookie!
    const s3Cookie = s3.cookie!
    const studentId = ok(await call('/auth/me', { cookie: primaryCookie })).user.id

    ok(await call(`/admin/students/${studentId}/roll-number`, { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'TEST777' } }))
    ok(await call(`/admin/students/${s2.user.id}/roll-number`, { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'ABC777' } }))
    ok(await call(`/admin/students/${s3.user.id}/roll-number`, { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'UNIQ123' } }))
    const duplicate = await call(`/admin/students/${s3.user.id}/roll-number`, { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'test777' } })
    assert.equal(duplicate.status, 409)

    const self = ok(await call('/profile/roll-number', { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'ADMIN001' } }))
    assert.equal(self.user.roll_number, 'ADMIN001')

    for (const [cookieValue, name, periodNumber] of [[s2Cookie, 'S2', 1], [s3Cookie, 'S3', 2]] as const) {
      const subject = ok(await call('/subjects', { method: 'POST', cookie: cookieValue, body: { name: `Subject ${name}`, code: `S${name}` } }), 201)
      ok(await call('/timetable', { method: 'POST', cookie: cookieValue, body: { weekday: 4, periodNumber, subjectId: subject.subject.id } }), 201)
    }
    adminFixtures = { adminCookie, s2Cookie, s3Cookie, s3Id: s3.user.id, studentId }
  })

  await t.test('bulk 3-digit marking: ambiguity, preview, apply, conflicts and no overwrite', async () => {
    const { adminCookie, s3Cookie, s3Id, studentId } = adminFixtures
    const date = '2026-12-10'
    const payload = { date, status: 'Present', subject: 'all', codes: '777,123,999' }

    const preview = ok(await call('/admin/mark/bulk/preview', { method: 'POST', cookie: adminCookie, body: payload }))
    assert.ok(preview.ambiguous.some((a: any) => a.code === '777'))
    assert.ok(preview.notFound.includes('999'))
    assert.ok(preview.planned.some((p: any) => p.studentId === s3Id && p.periodNumber === 2))

    const applied = ok(await call('/admin/mark/bulk/apply', { method: 'POST', cookie: adminCookie, body: payload }))
    assert.ok(applied.created.some((c: any) => c.studentId === s3Id))
    assert.equal(applied.notFound.includes('999'), true)
    const s3Day = ok(await call(`/attendance/day?date=${date}`, { cookie: s3Cookie }))
    assert.equal(s3Day.items.find((i: any) => i.periodNumber === 2)?.status, 'Present')

    const secondApply = ok(await call('/admin/mark/bulk/apply', { method: 'POST', cookie: adminCookie, body: payload }))
    assert.equal(secondApply.created.length, 0)
    assert.ok(secondApply.conflicts.some((c: any) => c.studentId === s3Id))

    ok(await call(`/admin/students/${studentId}/roll-number`, { method: 'PUT', cookie: adminCookie, body: { rollNumber: 'PRIM456' } }))
    const uniquePayload = { date, status: 'Present', subject: 'all', codes: '456' }
    const uniqueApply = ok(await call('/admin/mark/bulk/apply', { method: 'POST', cookie: adminCookie, body: uniquePayload }))
    assert.ok(uniqueApply.created.length >= 1)
    ok(await call('/attendance', { method: 'POST', cookie: primaryCookie, body: { subjectId: subjectIds.MA101, attendanceDate: date, periodNumber: 1, status: 'Absent' } }), 201)
    const before = ok(await call(`/attendance/day?date=${date}`, { cookie: primaryCookie }))
    assert.equal(before.items.find((i: any) => i.periodNumber === 1)?.status, 'Absent')
    const overwriteAttempt = ok(await call('/admin/mark/bulk/apply', { method: 'POST', cookie: adminCookie, body: uniquePayload }))
    assert.equal(overwriteAttempt.created.length, 0)
    const after = ok(await call(`/attendance/day?date=${date}`, { cookie: primaryCookie }))
    assert.equal(after.items.find((i: any) => i.periodNumber === 1)?.status, 'Absent')
  })

  await t.test('admin manual marking, audit and exports', async () => {
    const { adminCookie, s3Cookie, s3Id } = adminFixtures
    const date = '2026-12-10'
    const resolved = ok(await call('/admin/resolve?roll=UNIQ123', { cookie: adminCookie }))
    assert.equal(resolved.student.id, s3Id)
    const detail = ok(await call(`/admin/students/${s3Id}`, { cookie: adminCookie }))
    const subject = detail.subjects[0]
    const manual = { studentId: s3Id, subjectId: subject.id, attendanceDate: date, periodNumber: 3, status: 'Absent' }
    const created = await call('/admin/mark/single', { method: 'POST', cookie: adminCookie, body: manual })
    ok(created, 201)
    const conflict = await call('/admin/mark/single', { method: 'POST', cookie: adminCookie, body: manual })
    assert.equal(conflict.status, 409)
    const day = ok(await call(`/attendance/day?date=${date}`, { cookie: s3Cookie }))
    assert.equal(day.items.find((i: any) => i.periodNumber === 3)?.status, 'Absent')

    const audit = ok(await call('/admin/audit', { cookie: adminCookie })).events
    assert.ok(audit.some((e: any) => e.action === 'admin_marked'))
    assert.ok(audit.some((e: any) => e.action === 'admin_viewed'))
    const attendanceCsv = ok(await call('/admin/export/attendance.csv', { cookie: adminCookie }))
    assert.match(attendanceCsv, /UNIQ123/)
    const subjectsCsv = ok(await call('/admin/export/subjects.csv', { cookie: adminCookie }))
    assert.match(subjectsCsv, /safe_leaves/)
    const auditAfter = ok(await call('/admin/audit', { cookie: adminCookie })).events
    assert.ok(auditAfter.some((e: any) => e.action === 'admin_exported'))
  })

  await t.test('semesters: paste timetable, active schedule, lab blocks and non-class slots', async () => {
    const created = ok(await call('/semesters', {
      method: 'POST',
      cookie: primaryCookie,
      body: { name: '6th Semester 2026-27', startDate: '2026-07-06', endDate: '2027-04-30', defaultRoom: '306', isActive: true },
    }), 201)
    const semesterId = created.semester.id
    assert.equal(created.semester.is_active, true)
    assert.ok((ok(await call('/semesters', { cookie: primaryCookie })).semesters).some((s: any) => s.id === semesterId))

    const pasteText = `MON 1=CN 2=DevOps 3=DAA 4=PPL 5-7="CN LAB(324)"
TUE 1=CG 2=IPR 3=DAA 4=DevOps 5=CN 6=CG 7=PPL
WED 1=DAA 2=CN 3=CG 4=DevOps 5-7="DevOps Lab(124)"
THU 1-4="ACS LAB" 5=IPR 6=PPL 7=SPORTS
FRI 1=DevOps 2=CG 3=IPR 4=LIB! 5=PPL 6=DAA 7=CG
SAT 1=PPL 2=CN 3-4="Flutter LAB(124)" 5=DevOps 6=DAA 7=LIB!`
    const pasted = ok(await call(`/semesters/${semesterId}/timetable/paste`, { method: 'POST', cookie: primaryCookie, body: { text: pasteText } }))
    assert.equal(pasted.created.length, 42)
    const subjects = ok(await call(`/subjects?semesterId=${semesterId}`, { cookie: primaryCookie })).subjects
    assert.equal(subjects.length, 10)

    const monday = ok(await call('/attendance/day?date=2026-12-07', { cookie: primaryCookie }))
    const mondayItems = new Map<number, any>(monday.items.map((i: any) => [i.periodNumber, i]))
    assert.equal(mondayItems.get(1)?.subjectName, 'CN')
    assert.equal(mondayItems.get(5)?.blockLabel, 'CN LAB')
    assert.equal(mondayItems.get(5)?.room, '324')
    assert.equal(monday.counts.scheduled, 7)

    ok(await call('/attendance', {
      method: 'POST',
      cookie: primaryCookie,
      body: { subjectId: mondayItems.get(1).subjectId, attendanceDate: '2026-12-07', periodNumber: 1, status: 'Present' },
    }), 201)
    const run = ok(await call('/cron/test', { method: 'POST', cookie: primaryCookie, body: { date: '2026-12-07' } }))
    assert.equal(run.recordsCreated, 6)
    const after = ok(await call('/attendance/day?date=2026-12-07', { cookie: primaryCookie }))
    const afterItems = new Map<number, any>(after.items.map((i: any) => [i.periodNumber, i]))
    assert.equal(afterItems.get(1)?.status, 'Present')
    assert.equal(afterItems.get(2)?.status, 'Cancelled')
    assert.equal(afterItems.get(5)?.cancellationSource, 'Automatic')

    const thursday = ok(await call('/attendance/day?date=2026-12-10', { cookie: primaryCookie }))
    const sports = thursday.items.find((i: any) => i.periodNumber === 7)
    assert.equal(sports?.subjectName, 'SPORTS')
    assert.equal(sports?.isClass, false)

    const history = ok(await call(`/attendance/history?semesterId=${semesterId}&limit=100`, { cookie: primaryCookie }))
    assert.ok(history.total >= 7)

    const { adminCookie } = adminFixtures
    const primarySemesters = ok(await call('/semesters', { cookie: primaryCookie })).semesters
    const primaryDay = ok(await call('/attendance/day?date=2026-12-14', { cookie: primaryCookie }))
    assert.ok(
      primaryDay.counts.scheduled >= 7,
      JSON.stringify({ semesters: primarySemesters, day: primaryDay }).slice(0, 900),
    )
    const bulkPayload = { date: '2026-12-14', status: 'Present' as const, subject: 'all', codes: '456' }
    const bulkPreview = ok(await call('/admin/mark/bulk/preview', { method: 'POST', cookie: adminCookie, body: bulkPayload }))
    assert.ok(bulkPreview.planned.length >= 7, JSON.stringify(bulkPreview).slice(0, 600))
    const bulk = ok(await call('/admin/mark/bulk/apply', { method: 'POST', cookie: adminCookie, body: bulkPayload }))
    assert.ok(bulk.created.length >= 7, JSON.stringify(bulk).slice(0, 600))
  })

  await t.test('screen time: sync, student view, admin totals and 30-day retention', async () => {
    const { adminCookie, studentId } = adminFixtures
    const date = istDateKey()
    const apps = [
      { packageName: 'com.instagram.android', appLabel: 'Instagram', minutes: 45 },
      { packageName: 'com.android.chrome', appLabel: 'Chrome', minutes: 15 },
    ]
    ok(await call('/screentime/sync', { method: 'POST', cookie: primaryCookie, body: { date, apps } }))
    const mine = ok(await call('/screentime', { cookie: primaryCookie }))
    assert.equal(mine.totalMinutes, 60)
    assert.equal(mine.apps.length, 2)
    assert.equal(mine.shared, true)
    assert.equal(mine.trend[6].minutes, 60)

    ok(await call('/screentime/sync', {
      method: 'POST',
      cookie: primaryCookie,
      body: { date, apps: [{ packageName: 'com.instagram.android', appLabel: 'Instagram', minutes: 30 }] },
    }))
    const afterUpsert = ok(await call('/screentime', { cookie: primaryCookie }))
    assert.equal(afterUpsert.totalMinutes, 30)
    assert.equal(afterUpsert.apps.length, 1)

    const adminList = ok(await call('/admin/screentime', { cookie: adminCookie })).students
    const mineAdmin = adminList.find((s: any) => s.userId === studentId)
    assert.equal(mineAdmin.shared, true)
    assert.equal(mineAdmin.todayMinutes, 30)
    const adminDetail = ok(await call(`/admin/screentime/${studentId}`, { cookie: adminCookie }))
    assert.ok(adminDetail.days.some((d: any) => d.date === date && d.minutes === 30))

    const csv = ok(await call('/admin/screentime.csv', { cookie: adminCookie }))
    assert.match(csv, /com.instagram.android/)
    const audit = ok(await call('/admin/audit', { cookie: adminCookie })).events
    assert.ok(audit.some((e: any) => e.action === 'admin_screentime_exported'))

    ok(await call('/screentime/sync', {
      method: 'POST',
      cookie: primaryCookie,
      body: { date: '2025-01-01', apps: [{ packageName: 'com.old.app', appLabel: 'Old', minutes: 99 }] },
    }))
    const pruned = ok(await call(`/admin/screentime/${studentId}`, { cookie: adminCookie }))
    assert.equal(pruned.days.some((d: any) => d.date === '2025-01-01'), false)
  })
})
