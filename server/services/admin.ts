import { matchesRollSuffix, parseRollCodes } from '../../shared/bulk.js'
import { calculateSubject, overallPercentage, type CalculationInput } from '../../shared/calculations.js'
import { query, transaction } from '../db.js'
import { getDayOverview } from './attendance.js'
import { listSubjects } from './subjects.js'

interface StudentRow {
  id: string
  name: string
  email: string
  roll_number: string | null
  historical_held: number
  historical_attended: number
  recorded_present: string | number
  recorded_absent: string | number
  remaining_classes: number
  required_percentage: string | number
}

interface BulkInput {
  date: string
  status: 'Present' | 'Absent' | 'Cancelled'
  subject: string
  codes: string
}

export interface PlannedMark {
  studentId: string
  studentName: string
  rollNumber: string | null
  date: string
  periodNumber: number
  subjectId: string
  subjectName: string
}

function calculationInput(row: StudentRow): CalculationInput {
  return {
    historicalHeld: Number(row.historical_held ?? 0),
    historicalAttended: Number(row.historical_attended ?? 0),
    recordedPresent: Number(row.recorded_present ?? 0),
    recordedAbsent: Number(row.recorded_absent ?? 0),
    remainingClasses: Number(row.remaining_classes ?? 0),
    requiredPercentage: Number(row.required_percentage ?? 75),
  }
}

export async function listStudents(search = '') {
  const pattern = `%${search}%`
  const rows = await query<StudentRow>(
    `SELECT u.id, u.name, u.email, u.roll_number,
            s.historical_held, s.historical_attended, s.remaining_classes, s.required_percentage,
            COALESCE(a.present,0) AS recorded_present, COALESCE(a.absent,0) AS recorded_absent
     FROM users u
     LEFT JOIN subjects s ON s.user_id=u.id
     LEFT JOIN (
       SELECT user_id, subject_id,
              SUM((status='Present')::int) AS present,
              SUM((status='Absent')::int) AS absent
       FROM attendance_records GROUP BY user_id, subject_id
     ) a ON a.user_id=u.id AND a.subject_id=s.id
     WHERE u.name ILIKE $1 OR u.email ILIKE $1 OR u.roll_number ILIKE $1
     ORDER BY u.created_at DESC`,
    [pattern],
  )
  const byStudent = new Map<string, StudentRow[]>()
  for (const row of rows) {
    const list = byStudent.get(row.id) ?? []
    list.push(row)
    byStudent.set(row.id, list)
  }
  const users = await query<{ id: string; name: string; email: string; roll_number: string | null }>(
    'SELECT id, name, email, roll_number FROM users ORDER BY created_at DESC',
  )
  return users
    .filter((u) => !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase()) || (u.roll_number ?? '').toLowerCase().includes(search.toLowerCase()))
    .map((user) => {
      const calcs = (byStudent.get(user.id) ?? []).map(calculationInput)
      const held = calcs.reduce((sum, c) => sum + c.historicalHeld + c.recordedPresent + c.recordedAbsent, 0)
      const attended = calcs.reduce((sum, c) => sum + c.historicalAttended + c.recordedPresent, 0)
      return {
        ...user,
        totalHeld: held,
        totalAttended: attended,
        totalAbsences: held - attended,
        percentage: overallPercentage(calcs),
        safeLeaves: (byStudent.get(user.id) ?? []).reduce((sum, row) => sum + calculateSubject(calculationInput(row)).safeLeaves, 0),
        subjectCount: (byStudent.get(user.id) ?? []).length,
      }
    })
}

export async function allSubjectNames() {
  const rows = await query<{ name: string; code: string }>(
    'SELECT DISTINCT name, code FROM subjects ORDER BY name',
  )
  return rows
}

export async function resolveByRollNumber(rollNumber: string) {
  const rows = await query<{ id: string; name: string; roll_number: string | null }>(
    'SELECT id, name, roll_number FROM users WHERE lower(roll_number)=lower($1)',
    [rollNumber.trim()],
  )
  return rows[0] ?? null
}

export async function getStudent(userId: string) {
  const rows = await query('SELECT id, name, email, roll_number, is_admin FROM users WHERE id=$1', [userId])
  return rows[0] ?? null
}

export async function logAdminEvent(
  adminId: string,
  studentId: string | null,
  action: string,
  details: Record<string, unknown>,
  attendanceRecordId: string | null = null,
) {
  await query(
    `INSERT INTO audit_events (user_id, actor_user_id, attendance_record_id, action, details)
     VALUES ($1,$2,$3,$4,$5)`,
    [studentId ?? adminId, adminId, attendanceRecordId, action, JSON.stringify(details)],
  )
}

export async function studentDetail(adminId: string, studentId: string) {
  const student = await getStudent(studentId)
  if (!student) return null
  const subjects = await listSubjects(studentId)
  const records = await query(
    'SELECT * FROM attendance_records WHERE user_id=$1 ORDER BY attendance_date DESC, period_number DESC LIMIT 200',
    [studentId],
  )
  const summaries = await query(
    `SELECT attendance_date AS date,
       count(*) FILTER (WHERE status='Present')::int AS present,
       count(*) FILTER (WHERE status='Absent')::int AS absent,
       count(*) FILTER (WHERE status='Cancelled')::int AS cancelled,
       count(*)::int AS total
     FROM attendance_records WHERE user_id=$1 GROUP BY attendance_date ORDER BY attendance_date DESC LIMIT 30`,
    [studentId],
  )
  await logAdminEvent(adminId, studentId, 'admin_viewed', { student: student.name, rollNumber: student.roll_number })
  return { student, subjects, records, summaries }
}

export async function setRollNumber(adminId: string, studentId: string, rollNumber: string | null) {
  const student = await getStudent(studentId)
  if (!student) return null
  if (rollNumber) {
    const clash = await query('SELECT id FROM users WHERE lower(roll_number)=lower($1) AND id<>$2', [rollNumber, studentId])
    if (clash.length) {
      const error = new Error('That roll number is already assigned to another student') as Error & { status?: number }
      error.status = 409
      throw error
    }
  }
  await query('UPDATE users SET roll_number=$1 WHERE id=$2', [rollNumber, studentId])
  await logAdminEvent(adminId, studentId, 'admin_corrected', { rollNumber: { from: student.roll_number, to: rollNumber } })
  return getStudent(studentId)
}

export async function setOwnRollNumber(userId: string, rollNumber: string | null) {
  if (rollNumber) {
    const clash = await query('SELECT id FROM users WHERE lower(roll_number)=lower($1) AND id<>$2', [rollNumber, userId])
    if (clash.length) {
      const error = new Error('That roll number is already assigned to another student') as Error & { status?: number }
      error.status = 409
      throw error
    }
  }
  await query('UPDATE users SET roll_number=$1 WHERE id=$2', [rollNumber, userId])
  return getStudent(userId)
}

export async function createAdminRecord(
  adminId: string,
  studentId: string,
  input: { subjectId: string; attendanceDate: string; periodNumber: number; status: 'Present' | 'Absent' | 'Cancelled' },
) {
  return transaction(async (client) => {
    const subject = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM subjects WHERE user_id=$1 AND id=$2',
      [studentId, input.subjectId],
    )
    if (!subject.rowCount) {
      const error = new Error('Subject not found for this student') as Error & { status?: number }
      error.status = 404
      throw error
    }
    const existing = await client.query(
      'SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND period_number=$3',
      [studentId, input.attendanceDate, input.periodNumber],
    )
    if (existing.rowCount) return { status: 'conflict' as const, record: existing.rows[0] }

    const inserted = await client.query(
      `INSERT INTO attendance_records
        (user_id, subject_id, subject_name, attendance_date, period_number, status, cancellation_source, recorded_by_admin)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (user_id, attendance_date, period_number) DO NOTHING RETURNING *`,
      [
        studentId,
        input.subjectId,
        subject.rows[0].name,
        input.attendanceDate,
        input.periodNumber,
        input.status,
        input.status === 'Cancelled' ? 'Manual' : null,
        adminId,
      ],
    )
    if (!inserted.rowCount) {
      const raced = await client.query(
        'SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND period_number=$3',
        [studentId, input.attendanceDate, input.periodNumber],
      )
      return { status: 'conflict' as const, record: raced.rows[0] }
    }
    const record = inserted.rows[0]
    await client.query(
      `INSERT INTO audit_events (user_id, actor_user_id, attendance_record_id, action, details)
       VALUES ($1,$2,$3,'admin_marked',$4)`,
      [
        studentId,
        adminId,
        record.id,
        JSON.stringify({ date: input.attendanceDate, period: input.periodNumber, subject: subject.rows[0].name, status: input.status }),
      ],
    )
    return { status: 'created' as const, record }
  })
}

async function resolveRollCodes(codes: string[]) {
  const matched: Array<{ code: string; student: any }> = []
  const notFound: string[] = []
  const ambiguous: Array<{ code: string; students: Array<{ id: string; name: string; roll_number: string | null }> }> = []
  const all = await query<{ id: string; name: string; roll_number: string | null }>(
    'SELECT id, name, roll_number FROM users WHERE roll_number IS NOT NULL',
  )
  for (const code of codes) {
    const candidates = all.filter((user) => matchesRollSuffix(user.roll_number, code))
    if (candidates.length === 0) notFound.push(code)
    else if (candidates.length > 1) ambiguous.push({ code, students: candidates })
    else matched.push({ code, student: candidates[0] })
  }
  return { matched, notFound, ambiguous }
}

async function plansForStudent(student: { id: string; name: string; roll_number: string | null }, input: BulkInput) {
  const day = await getDayOverview(student.id, input.date)
  const slots = day.items.filter((item) => item.scheduled && item.status === null && item.isClass && item.subjectId)
  const filtered = input.subject === 'all' ? slots : slots.filter((item) => item.subjectName === input.subject)
  return {
    planned: filtered.map<PlannedMark>((item) => ({
      studentId: student.id,
      studentName: student.name,
      rollNumber: student.roll_number,
      date: input.date,
      periodNumber: item.periodNumber,
      subjectId: item.subjectId!,
      subjectName: item.subjectName,
    })),
    conflicts: day.items
      .filter((item) => item.scheduled && item.status !== null && (input.subject === 'all' || item.subjectName === input.subject))
      .map((item) => ({
        studentId: student.id,
        studentName: student.name,
        rollNumber: student.roll_number,
        periodNumber: item.periodNumber,
        subjectName: item.subjectName,
        status: item.status,
      })),
    holiday: day.holiday !== null,
  }
}

export async function bulkPreview(input: BulkInput) {
  const codes = parseRollCodes(input.codes)
  const resolved = await resolveRollCodes(codes)
  const planned: PlannedMark[] = []
  const conflicts: any[] = []
  const notScheduled: any[] = []
  for (const { student } of resolved.matched) {
    const result = await plansForStudent(student, input)
    if (result.holiday || result.planned.length === 0) {
      notScheduled.push({ studentId: student.id, studentName: student.name, rollNumber: student.roll_number, reason: result.holiday ? 'holiday' : 'not scheduled' })
    }
    planned.push(...result.planned)
    conflicts.push(...result.conflicts)
  }
  return {
    date: input.date,
    status: input.status,
    subject: input.subject,
    codes,
    planned,
    conflicts,
    ambiguous: resolved.ambiguous,
    notFound: resolved.notFound,
    notScheduled,
  }
}

export async function bulkApply(adminId: string, input: BulkInput) {
  const preview = await bulkPreview(input)
  const created: any[] = []
  const skipped: any[] = []
  for (const mark of preview.planned) {
    const result = await createAdminRecord(adminId, mark.studentId, {
      subjectId: mark.subjectId,
      attendanceDate: mark.date,
      periodNumber: mark.periodNumber,
      status: input.status,
    })
    if (result.status === 'created') created.push(mark)
    else skipped.push({ ...mark, reason: 'conflict' })
  }
  return {
    created,
    skipped,
    conflicts: preview.conflicts,
    ambiguous: preview.ambiguous,
    notFound: preview.notFound,
    notScheduled: preview.notScheduled,
  }
}

export async function adminAudit() {
  return query(
    `SELECT a.*, actor.name AS actor_name, student.name AS student_name
     FROM audit_events a
     LEFT JOIN users actor ON actor.id=a.actor_user_id
     LEFT JOIN users student ON student.id=a.user_id
     WHERE a.action IN ('admin_marked','admin_corrected','admin_viewed','admin_exported','admin_screentime_exported','automated_backup_created','automated_backup_failed','admin_backup_downloaded')
     ORDER BY a.created_at DESC LIMIT 200`,
  )
}

export async function allSubjectRows() {
  const subjects = await query<StudentRow & { name: string; code: string; student_name: string }>(
    `SELECT s.*, u.roll_number, u.name AS student_name,
            COALESCE(a.present,0) AS recorded_present, COALESCE(a.absent,0) AS recorded_absent
     FROM subjects s JOIN users u ON u.id=s.user_id
     LEFT JOIN (
       SELECT user_id, subject_id, SUM((status='Present')::int) AS present, SUM((status='Absent')::int) AS absent
       FROM attendance_records GROUP BY user_id, subject_id
     ) a ON a.user_id=s.user_id AND a.subject_id=s.id
     ORDER BY u.roll_number NULLS LAST, s.code`,
  )
  return [
    ['roll_number', 'student_name', 'subject_name', 'subject_code', 'required_percentage', 'historical_held', 'historical_attended', 'remaining_classes', 'classes_held', 'classes_attended', 'classes_missed', 'percentage', 'safe_leaves'],
    ...subjects.map((row) => {
      const calc = calculateSubject(calculationInput(row))
      return [row.roll_number, row.student_name, row.name, row.code, row.required_percentage, row.historical_held, row.historical_attended, row.remaining_classes, calc.totalHeld, calc.totalAttended, calc.totalAbsent, calc.percentage, calc.safeLeaves]
    }),
  ]
}

export async function allAttendanceCsv() {
  const rows = await query<Record<string, unknown>>(
    `SELECT a.attendance_date, a.period_number, u.roll_number, u.name AS student_name,
            s.code AS subject_code, a.subject_name, a.status, a.cancellation_source, a.recorded_by_admin
     FROM attendance_records a
     JOIN users u ON u.id=a.user_id
     JOIN subjects s ON s.id=a.subject_id AND s.user_id=u.id
     ORDER BY a.attendance_date DESC, u.roll_number NULLS LAST, a.period_number`,
  )
  return [
    ['date', 'period', 'roll_number', 'student_name', 'subject_code', 'subject_name', 'status', 'source', 'recorded_by_admin'],
    ...rows.map((r) => [r.attendance_date, r.period_number, r.roll_number, r.student_name, r.subject_code, r.subject_name, r.status, r.cancellation_source, r.recorded_by_admin]),
  ]
}
