import { Router, type RequestHandler } from 'express'
import { calculateSubject, overallPercentage } from '../shared/calculations.js'
import { istDateKey } from '../shared/time.js'
import {
  createSession,
  hashPassword,
  isAdminEmail,
  rateLimited,
  requireAdmin,
  requireAuth,
  sessionCookie,
  verifyPassword,
} from './auth.js'
import { query } from './db.js'
import {
  closeDay,
  dailySummaries,
  deleteAttendance,
  getDayOverview,
  history,
  updateAttendance,
  upsertAttendance,
} from './services/attendance.js'
import {
  adminAudit,
  allAttendanceCsv,
  allSubjectRows,
  bulkApply,
  bulkPreview,
  allSubjectNames,
  createAdminRecord,
  getStudent,
  resolveByRollNumber,
  listStudents,
  logAdminEvent,
  setOwnRollNumber,
  setRollNumber,
  studentDetail,
} from './services/admin.js'
import { cancelScheduledPeriods, listAudit, runCatchup } from './services/cancellation.js'
import {
  activeSemester,
  createSemester,
  getSemester,
  getSemesterDetail,
  listSemesters,
  pasteTimetable,
  resolveSemesterForDate,
  setActiveSemester,
  setPeriodTimes,
  updateSemester,
} from './services/semesters.js'
import { downloadAutomatedBackup, listAutomatedBackups, runAutomatedBackup } from './services/backup.js'
import {
  adminScreenTime,
  adminScreenTimeCsvRows,
  adminStudentScreenTime,
  studentScreenTime,
  syncScreenTime,
} from './services/screentime.js'
import { attendanceCsv, backupJson, importAttendanceCsv, restoreBackup, subjectsCsv, toCsv } from './services/data.js'
import {
  calculationInput,
  createSubject,
  deleteSubject,
  getSubject,
  listSubjects,
  updateSubject,
} from './services/subjects.js'
import {
  attendanceSchema,
  attendanceUpdateSchema,
  closeDaySchema,
  dateKey,
  holidaySchema,
  loginSchema,
  parse,
  pasteSchema,
  period,
  periodTimeSchema,
  registerSchema,
  screentimeSyncSchema,
  semesterSchema,
  subjectSchema,
  subjectPatchSchema,
  timetableSchema,
} from './validation.js'
import { z } from 'zod'

export const api = Router()

type AsyncHandler = (req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) => Promise<unknown>
const wrap = (fn: AsyncHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res)).catch(next)
}

const idParam = z.object({ id: z.string().uuid() })

async function semesterForRequest(req: Parameters<RequestHandler>[0], res: Parameters<RequestHandler>[1]) {
  const requested = req.query.semesterId as string | undefined
  if (requested) {
    const semester = await getSemester(req.user!.id, requested)
    if (!semester) {
      res.status(404).json({ error: 'Semester not found' })
      return null
    }
    return semester
  }
  return resolveSemesterForDate(req.user!.id, istDateKey())
}

// ---------- Auth ----------

api.post(
  '/auth/register',
  wrap(async (req, res) => {
    const input = parse(registerSchema, req.body)
    if (rateLimited(`register:${req.ip}`)) {
      res.status(429).json({ error: 'Too many attempts. Please try again later' })
      return
    }
    const exists = await query('SELECT 1 FROM users WHERE email=$1', [input.email])
    if (exists.length) {
      res.status(409).json({ error: 'An account with this email already exists' })
      return
    }
    const users = await query<{ id: string; name: string; email: string }>(
      'INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id, name, email',
      [input.name, input.email, hashPassword(input.password)],
    )
    await createSemester(users[0].id, {
      name: 'Previous timetable',
      startDate: '2000-01-01',
      endDate: '2099-12-31',
      isActive: false,
    })
    const admin = isAdminEmail(input.email)
    if (admin) await query('UPDATE users SET is_admin=true WHERE id=$1', [users[0].id])
    const token = await createSession(users[0].id)
    sessionCookie(res, token)
    res.status(201).json({ user: { ...users[0], is_admin: admin, roll_number: null } })
  }),
)

api.post(
  '/auth/login',
  wrap(async (req, res) => {
    const input = parse(loginSchema, req.body)
    if (rateLimited(`login:${req.ip}`)) {
      res.status(429).json({ error: 'Too many login attempts. Please try again later' })
      return
    }
    const rows = await query<{ id: string; name: string; email: string; password_hash: string; roll_number: string | null }>(
      'SELECT * FROM users WHERE email=$1',
      [input.email],
    )
    if (!rows.length || !verifyPassword(input.password, rows[0].password_hash)) {
      res.status(401).json({ error: 'Incorrect email or password' })
      return
    }
    const admin = isAdminEmail(input.email)
    await query('UPDATE users SET is_admin=$1 WHERE id=$2 AND is_admin<>$1', [admin, rows[0].id])
    const token = await createSession(rows[0].id)
    sessionCookie(res, token)
    res.json({ user: { id: rows[0].id, name: rows[0].name, email: rows[0].email, is_admin: admin, roll_number: rows[0].roll_number } })
  }),
)

api.post('/auth/logout', requireAuth, wrap(async (req, res) => {
  const hash = req.sessionToken
  if (hash) {
    const crypto = await import('node:crypto')
    const tokenHash = crypto.createHash('sha256').update(hash).digest('hex')
    await query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash])
  }
  res.clearCookie('aw_session', { path: '/' })
  res.json({ ok: true })
}))

api.get('/auth/me', requireAuth, (req, res) => res.json({ user: req.user }))

// Cron calls carry no student session, so register before the auth middleware.
const cronHandler: RequestHandler = wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET
  const provided = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || String(req.query.secret ?? '')
  if (!secret || provided !== secret) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  const rawDate = req.query.date as string | undefined
  if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    res.status(400).json({ error: 'Invalid date' })
    return
  }
  if (rawDate) {
    const users = await query<{ id: string }>('SELECT id FROM users')
    const results = []
    for (const user of users) results.push(await cancelScheduledPeriods(user.id, rawDate, 'manual'))
    res.json({ runs: results.length, recordsCreated: results.reduce((sum, r) => sum + r.recordsCreated, 0), results })
    return
  }
  res.json(await runCatchup('cron'))
})

api.get('/cron/auto-cancel', cronHandler)
api.post('/cron/auto-cancel', cronHandler)

const dailyJobHandler: RequestHandler = wrap(async (req, res) => {
  const secret = process.env.CRON_SECRET
  const provided = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '') || String(req.query.secret ?? '')
  if (!secret || provided !== secret) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  const cancellation = await runCatchup('cron')
  const backup = await runAutomatedBackup()
  res.json({ cancellation, backup })
})

api.get('/cron/daily-job', dailyJobHandler)
api.post('/cron/daily-job', dailyJobHandler)

api.use(requireAuth)

const rollNumberSchema = z.object({
  rollNumber: z.string().trim().max(40).regex(/^[A-Za-z0-9\-/]*$/, 'Use letters, numbers, - or /').nullable(),
})

api.put('/profile/roll-number', wrap(async (req, res) => {
  const input = parse(rollNumberSchema, req.body)
  res.json({ user: await setOwnRollNumber(req.user!.id, input.rollNumber) })
}))

// ---------- Screen time ----------

api.get('/screentime', wrap(async (req, res) => {
  res.json(await studentScreenTime(req.user!.id))
}))

api.post('/screentime/sync', wrap(async (req, res) => {
  const input = parse(screentimeSyncSchema, req.body)
  res.json(await syncScreenTime(req.user!.id, input.date, input.apps))
}))

// ---------- Admin ----------

api.use('/admin', requireAdmin)

api.get('/admin/students', wrap(async (req, res) => {
  res.json({ students: await listStudents(String(req.query.q ?? '')) })
}))

api.get('/admin/subjects', wrap(async (_req, res) => {
  res.json({ subjects: await allSubjectNames() })
}))

api.get('/admin/resolve', wrap(async (req, res) => {
  const roll = String(req.query.roll ?? '').trim()
  if (!roll) {
    res.json({ student: null })
    return
  }
  res.json({ student: await resolveByRollNumber(roll) })
}))

api.get('/admin/students/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const detail = await studentDetail(req.user!.id, id)
  if (!detail) {
    res.status(404).json({ error: 'Student not found' })
    return
  }
  res.json(detail)
}))

api.put('/admin/students/:id/roll-number', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(rollNumberSchema, req.body)
  const student = await setRollNumber(req.user!.id, id, input.rollNumber)
  if (!student) {
    res.status(404).json({ error: 'Student not found' })
    return
  }
  res.json({ student })
}))

const adminMarkSchema = z.object({
  studentId: z.string().uuid(),
  subjectId: z.string().uuid(),
  attendanceDate: dateKey,
  periodNumber: period,
  status: z.enum(['Present', 'Absent', 'Cancelled']),
})

api.post('/admin/mark/single', wrap(async (req, res) => {
  const input = parse(adminMarkSchema, req.body)
  const result = await createAdminRecord(req.user!.id, input.studentId, input)
  res.status(result.status === 'created' ? 201 : 409).json(result)
}))

const bulkSchema = z.object({
  date: dateKey,
  status: z.enum(['Present', 'Absent', 'Cancelled']),
  subject: z.string().min(1).default('all'),
  codes: z.string().min(1),
})

api.post('/admin/mark/bulk/preview', wrap(async (req, res) => {
  res.json(await bulkPreview(parse(bulkSchema, req.body)))
}))

api.post('/admin/mark/bulk/apply', wrap(async (req, res) => {
  res.json(await bulkApply(req.user!.id, parse(bulkSchema, req.body)))
}))

api.get('/admin/audit', wrap(async (req, res) => {
  res.json({ events: await adminAudit() })
}))

api.get('/admin/screentime', wrap(async (req, res) => {
  res.json({ students: await adminScreenTime() })
}))

api.get('/admin/screentime/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  res.json(await adminStudentScreenTime(id))
}))

api.get('/admin/backups', wrap(async (_req, res) => {
  res.json({ backups: await listAutomatedBackups() })
}))

api.get('/admin/backups/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const content = await downloadAutomatedBackup(id)
  await logAdminEvent(req.user!.id, null, 'admin_backup_downloaded', { backupId: id })
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.send(content)
}))

api.get('/admin/screentime.csv', wrap(async (req, res) => {
  await logAdminEvent(req.user!.id, null, 'admin_screentime_exported', { type: 'screen-time' })
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-screentime.csv"')
  res.send(toCsv(await adminScreenTimeCsvRows()))
}))

api.get('/admin/export/attendance.csv', wrap(async (req, res) => {
  await logAdminEvent(req.user!.id, null, 'admin_exported', { type: 'attendance' })
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-all-attendance.csv"')
  res.send(toCsv(await allAttendanceCsv()))
}))

api.get('/admin/export/subjects.csv', wrap(async (req, res) => {
  await logAdminEvent(req.user!.id, null, 'admin_exported', { type: 'subjects' })
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-all-subjects.csv"')
  res.send(toCsv(await allSubjectRows()))
}))

// ---------- Subjects ----------

api.get('/subjects', wrap(async (req, res) => {
  res.json({ subjects: await listSubjects(req.user!.id, req.query.semesterId as string | undefined) })
}))

api.post('/subjects', wrap(async (req, res) => {
  const input = parse(subjectSchema, req.body)
  res.status(201).json({ subject: await createSubject(req.user!.id, { ...input, examDate: input.examDate ?? null }) })
}))

api.put('/subjects/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(subjectPatchSchema, req.body)
  const subject = await updateSubject(req.user!.id, id, input)
  if (!subject) {
    res.status(404).json({ error: 'Subject not found' })
    return
  }
  res.json({ subject })
}))

api.delete('/subjects/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  if (!(await deleteSubject(req.user!.id, id))) {
    res.status(404).json({ error: 'Subject not found' })
    return
  }
  res.json({ ok: true })
}))

api.get('/subjects/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const subject = await getSubject(req.user!.id, id)
  if (!subject) {
    res.status(404).json({ error: 'Subject not found' })
    return
  }
  const records = await query(
    'SELECT * FROM attendance_records WHERE user_id=$1 AND subject_id=$2 ORDER BY attendance_date DESC, period_number DESC LIMIT 100',
    [req.user!.id, id],
  )
  res.json({ subject, records })
}))

// ---------- Daily attendance ----------

api.get('/attendance/day', wrap(async (req, res) => {
  const date = parse(dateKey, req.query.date ?? istDateKey())
  res.json(await getDayOverview(req.user!.id, date))
}))

api.post('/attendance', wrap(async (req, res) => {
  const input = parse(attendanceSchema, req.body)
  res.status(201).json({ record: await upsertAttendance(req.user!.id, input) })
}))

api.put('/attendance/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(attendanceUpdateSchema, req.body)
  const record = await updateAttendance(req.user!.id, id, input)
  if (!record) {
    res.status(404).json({ error: 'Attendance record not found' })
    return
  }
  res.json({ record })
}))

api.delete('/attendance/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  if (!(await deleteAttendance(req.user!.id, id))) {
    res.status(404).json({ error: 'Attendance record not found' })
    return
  }
  res.json({ ok: true })
}))

api.post('/attendance/close-day', wrap(async (req, res) => {
  const { attendanceDate } = parse(closeDaySchema, req.body)
  res.json(await closeDay(req.user!.id, attendanceDate))
}))

api.get('/attendance/history', wrap(async (req, res) => {
  const result = await history(req.user!.id, {
    subjectId: req.query.subjectId as string | undefined,
    status: req.query.status as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    q: req.query.q as string | undefined,
    semesterId: req.query.semesterId as string | undefined,
    page: Math.max(1, Number(req.query.page ?? 1)),
    limit: Math.min(200, Math.max(1, Number(req.query.limit ?? 50))),
  })
  res.json(result)
}))

api.get('/attendance/summaries', wrap(async (req, res) => {
  res.json({ summaries: await dailySummaries(req.user!.id) })
}))

// ---------- Semesters ----------

api.get('/semesters', wrap(async (req, res) => {
  res.json({ semesters: await listSemesters(req.user!.id) })
}))

api.post('/semesters', wrap(async (req, res) => {
  const input = parse(semesterSchema, req.body)
  if (input.endDate < input.startDate) {
    res.status(400).json({ error: 'End date must be on or after start date' })
    return
  }
  res.status(201).json({ semester: await createSemester(req.user!.id, input) })
}))

api.get('/semesters/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const detail = await getSemesterDetail(req.user!.id, id)
  if (!detail) {
    res.status(404).json({ error: 'Semester not found' })
    return
  }
  res.json(detail)
}))

api.put('/semesters/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(semesterSchema.partial(), req.body)
  const semester = await updateSemester(req.user!.id, id, input)
  if (!semester) {
    res.status(404).json({ error: 'Semester not found' })
    return
  }
  res.json({ semester })
}))

api.post('/semesters/:id/activate', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const semester = await setActiveSemester(req.user!.id, id)
  if (!semester) {
    res.status(404).json({ error: 'Semester not found' })
    return
  }
  res.json({ semester })
}))

api.put('/semesters/:id/periods', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(z.object({ periods: z.array(periodTimeSchema) }), req.body)
  const periods = await setPeriodTimes(req.user!.id, id, input.periods)
  if (!periods) {
    res.status(404).json({ error: 'Semester not found' })
    return
  }
  res.json({ periods })
}))

api.post('/semesters/:id/timetable/paste', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(pasteSchema, req.body)
  const result = await pasteTimetable(req.user!.id, id, input.text)
  if (!result) {
    res.status(404).json({ error: 'Semester not found' })
    return
  }
  res.json(result)
}))

// ---------- Timetable ----------

api.get('/timetable', wrap(async (req, res) => {
  const semester = await semesterForRequest(req, res)
  if (!semester) {
    res.json({ semesterId: null, slots: [] })
    return
  }
  res.json({
    semesterId: semester.id,
    slots: await query(
      `SELECT t.*, s.name AS subject_name, s.code AS subject_code
       FROM timetable t LEFT JOIN subjects s ON s.id=t.subject_id AND s.user_id=t.user_id
       WHERE t.user_id=$1 AND t.semester_id=$2 ORDER BY t.weekday, t.period_number`,
      [req.user!.id, semester.id],
    ),
  })
}))

api.post('/timetable', wrap(async (req, res) => {
  const input = parse(timetableSchema, req.body)
  const semesterId = input.semesterId ?? (await semesterForRequest(req, res))?.id
  if (!semesterId) {
    res.status(400).json({ error: 'Create a semester before adding periods' })
    return
  }
  if (input.subjectId) {
    const owned = await query('SELECT 1 FROM subjects WHERE user_id=$1 AND id=$2', [req.user!.id, input.subjectId])
    if (!owned.length) {
      res.status(404).json({ error: 'Subject not found' })
      return
    }
  } else if (input.isClass) {
    res.status(400).json({ error: 'A class period needs a subject' })
    return
  }
  try {
    const rows = await query(
      `INSERT INTO timetable
        (user_id, semester_id, weekday, period_number, subject_id, start_time, end_time, is_active, is_class, block_label, room)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        req.user!.id, semesterId, input.weekday, input.periodNumber, input.subjectId ?? null,
        input.startTime ?? null, input.endTime ?? null, input.isActive, input.isClass,
        input.blockLabel ?? null, input.room ?? null,
      ],
    )
    res.status(201).json({ slot: rows[0] })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      res.status(409).json({ error: 'That day and period already has a subject' })
      return
    }
    throw error
  }
}))

api.put('/timetable/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const input = parse(timetableSchema.partial(), req.body)
  const current = await query('SELECT * FROM timetable WHERE user_id=$1 AND id=$2', [req.user!.id, id])
  if (!current.length) {
    res.status(404).json({ error: 'Timetable slot not found' })
    return
  }
  const slot = current[0]
  const subjectId = input.subjectId === undefined ? slot.subject_id : input.subjectId
  if (subjectId) {
    const owned = await query('SELECT 1 FROM subjects WHERE user_id=$1 AND id=$2', [req.user!.id, subjectId])
    if (!owned.length) {
      res.status(404).json({ error: 'Subject not found' })
      return
    }
  }
  const rows = await query(
    `UPDATE timetable SET weekday=$1, period_number=$2, subject_id=$3, start_time=$4, end_time=$5,
       is_active=$6, is_class=$7, block_label=$8, room=$9
     WHERE user_id=$10 AND id=$11 RETURNING *`,
    [
      input.weekday ?? slot.weekday,
      input.periodNumber ?? slot.period_number,
      subjectId,
      input.startTime === undefined ? slot.start_time : input.startTime,
      input.endTime === undefined ? slot.end_time : input.endTime,
      input.isActive ?? slot.is_active,
      input.isClass ?? slot.is_class,
      input.blockLabel === undefined ? slot.block_label : input.blockLabel,
      input.room === undefined ? slot.room : input.room,
      req.user!.id,
      id,
    ],
  )
  res.json({ slot: rows[0] })
}))

api.delete('/timetable/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const rows = await query('DELETE FROM timetable WHERE user_id=$1 AND id=$2 RETURNING id', [req.user!.id, id])
  if (!rows.length) {
    res.status(404).json({ error: 'Timetable slot not found' })
    return
  }
  res.json({ ok: true })
}))

// ---------- Holidays ----------

api.get('/holidays', wrap(async (req, res) => {
  const semester = await semesterForRequest(req, res)
  if (!semester) {
    res.json({ holidays: [] })
    return
  }
  res.json({
    holidays: await query(
      'SELECT * FROM holidays WHERE user_id=$1 AND semester_id=$2 ORDER BY holiday_date DESC',
      [req.user!.id, semester.id],
    ),
  })
}))

api.post('/holidays', wrap(async (req, res) => {
  const input = parse(holidaySchema, req.body)
  const semester = await semesterForRequest(req, res)
  if (!semester) {
    res.status(400).json({ error: 'Create a semester before adding holidays' })
    return
  }
  try {
    const rows = await query(
      'INSERT INTO holidays (user_id, semester_id, holiday_date, description) VALUES ($1,$2,$3,$4) RETURNING *',
      [req.user!.id, semester.id, input.holidayDate, input.description],
    )
    res.status(201).json({ holiday: rows[0] })
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      res.status(409).json({ error: 'That date is already marked as a holiday' })
      return
    }
    throw error
  }
}))

api.delete('/holidays/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const rows = await query('DELETE FROM holidays WHERE user_id=$1 AND id=$2 RETURNING id', [req.user!.id, id])
  if (!rows.length) {
    res.status(404).json({ error: 'Holiday not found' })
    return
  }
  res.json({ ok: true })
}))

// ---------- Dashboard, planner, audit ----------

api.get('/dashboard', wrap(async (req, res) => {
  const subjects = await listSubjects(req.user!.id)
  const calculations = subjects.map((s) => s.calculation)
  const today = istDateKey()
  const day = await getDayOverview(req.user!.id, today)
  const exams = subjects
    .filter((s) => s.exam_date && s.exam_date >= today)
    .sort((a, b) => (a.exam_date! < b.exam_date! ? -1 : 1))
    .slice(0, 6)
    .map((s) => ({ id: s.id, name: s.name, code: s.code, examDate: s.exam_date, daysAway: Math.ceil((new Date(`${s.exam_date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000) }))
  const attention = subjects
    .filter((s) => s.calculation.state === 'Critical' || s.calculation.state === 'At Risk')
    .sort((a, b) => (a.calculation.percentage ?? 0) - (b.calculation.percentage ?? 0))
    .map((s) => ({ id: s.id, name: s.name, code: s.code, percentage: s.calculation.percentage, state: s.calculation.state }))
  const overallInputs = subjects.map(calculationInput)
  const held = overallInputs.reduce((sum, s) => sum + s.historicalHeld + s.recordedPresent + s.recordedAbsent, 0)
  const attended = overallInputs.reduce((sum, s) => sum + s.historicalAttended + s.recordedPresent, 0)
  res.json({
    overall: {
      totalHeld: held,
      totalAttended: attended,
      totalAbsences: held - attended,
      percentage: overallPercentage(overallInputs),
      requiredPercentage: 75,
      safeLeaves: calculations.reduce((sum, c) => sum + c.safeLeaves, 0),
    },
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      examDate: s.exam_date,
      requiredPercentage: s.calculation.requiredPercentage,
      totalHeld: s.calculation.totalHeld,
      totalAttended: s.calculation.totalAttended,
      totalAbsent: s.calculation.totalAbsent,
      percentage: s.calculation.percentage,
      safeLeaves: s.calculation.safeLeaves,
      state: s.calculation.state,
      explanation: s.calculation.explanation,
    })),
    attention,
    exams,
    today: { date: today, counts: day.counts, missingPeriods: day.missingPeriods, holiday: day.holiday },
  })
}))

api.get('/planner', wrap(async (req, res) => {
  const subjects = await listSubjects(req.user!.id)
  res.json({
    subjects: subjects.map((s) => ({
      id: s.id,
      name: s.name,
      code: s.code,
      examDate: s.exam_date,
      remainingClasses: s.remaining_classes,
      calculation: s.calculation,
    })),
  })
}))

api.get('/calculator/:id', wrap(async (req, res) => {
  const { id } = parse(idParam, req.params)
  const subject = await getSubject(req.user!.id, id)
  if (!subject) {
    res.status(404).json({ error: 'Subject not found' })
    return
  }
  const extra = parse(z.object({ missed: z.number().int().min(0).max(99).default(0) }).partial(), req.query)
  res.json({
    calculation: subject.calculation,
    projection: calculateSubject({
      ...calculationInput(subject),
      recordedAbsent: calculationInput(subject).recordedAbsent + (extra.missed ?? 0),
    }),
  })
}))

api.get('/audit', wrap(async (req, res) => {
  res.json({ events: await listAudit(req.user!.id) })
}))

api.post('/cron/test', wrap(async (req, res) => {
  const input = parse(z.object({ date: dateKey }), req.body)
  res.json(await cancelScheduledPeriods(req.user!.id, input.date, 'manual'))
}))

// ---------- Data export / import ----------

api.get('/data/export/attendance.csv', wrap(async (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-attendance.csv"')
  res.send(await attendanceCsv(req.user!.id))
}))

api.get('/data/export/subjects.csv', wrap(async (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-subjects.csv"')
  res.send(await subjectsCsv(req.user!.id))
}))

api.get('/data/backup.json', wrap(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Disposition', 'attachment; filename="attendwise-backup.json"')
  res.json(await backupJson(req.user!.id))
}))

api.post('/data/import/attendance.csv', wrap(async (req, res) => {
  const input = parse(z.object({ csv: z.string().min(1) }), req.body)
  res.json(await importAttendanceCsv(req.user!.id, input.csv))
}))

api.post('/data/restore.json', wrap(async (req, res) => {
  res.json(await restoreBackup(req.user!.id, req.body))
}))

