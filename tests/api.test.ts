import 'dotenv/config'
import assert from 'node:assert/strict'
import test from 'node:test'
import type { AddressInfo } from 'node:net'

process.env.NODE_ENV = 'test'
process.env.NO_LISTEN = '1'
process.env.ENABLE_LAZY_CATCHUP = 'false'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL

const { app } = await import('../server/index')
const { query } = await import('../server/db')
const server = app.listen(0)
const port = (server.address() as AddressInfo).port
const base = `http://127.0.0.1:${port}/api`
const email = `attendwise-test-${Date.now()}@example.com`
let cookie = ''

interface Resp {
  status: number
  body: any
  text: string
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
  if (setCookie && setCookie.startsWith('aw_session=')) cookie = setCookie.split(';')[0]
  return { status: res.status, body, text }
}

function ok(resp: Resp, expected = 200) {
  assert.equal(resp.status, expected, JSON.stringify(resp.body))
  return resp.body
}

test('Attendwise end-to-end: real database, calculations and scheduled cancellation', async (t) => {
  let subjectIds: Record<string, string> = {}

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await query('DELETE FROM users WHERE email=$1', [email])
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
    const mine = run.results.find((r: any) => r.targetDate === '2026-12-02')
    assert.equal(mine.skipped, 'holiday')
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
})
