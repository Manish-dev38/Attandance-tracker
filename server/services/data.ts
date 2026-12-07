import { query } from '../db.js'
import { history, upsertAttendance } from './attendance.js'
import { activeSemester } from './semesters.js'
import { listSubjects } from './subjects.js'

function escapeCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(escapeCell).join(',')).join('\r\n')
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''))
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  row.push(cell.replace(/\r$/, ''))
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

function columns(rows: string[][]): Record<string, number> {
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s_-]+/g, ''))
  return Object.fromEntries(header.map((h, i) => [h, i]))
}

function cell(row: string[], map: Record<string, number>, key: string): string {
  const index = map[key]
  return index === undefined ? '' : (row[index] ?? '').trim()
}

export async function attendanceCsv(userId: string) {
  const result = await history(userId, { page: 1, limit: 100000 })
  const rows: unknown[][] = [
    ['attendance_date', 'period_number', 'subject_code', 'subject_name', 'status', 'cancellation_source', 'created_at', 'updated_at'],
  ]
  for (const r of result.rows as unknown as Array<Record<string, unknown>>) {
    rows.push([
      r.attendance_date,
      r.period_number,
      r.subject_code,
      r.subject_name,
      r.status,
      r.cancellation_source,
      r.created_at,
      r.updated_at,
    ])
  }
  return toCsv(rows)
}

export async function subjectsCsv(userId: string) {
  const subjects = await listSubjects(userId)
  const rows: unknown[][] = [
    [
      'name',
      'code',
      'required_percentage',
      'historical_held',
      'historical_attended',
      'remaining_classes',
      'exam_date',
      'classes_held',
      'classes_attended',
      'classes_missed',
      'percentage',
      'safe_leaves',
    ],
  ]
  for (const s of subjects) {
    rows.push([
      s.name,
      s.code,
      s.required_percentage,
      s.historical_held,
      s.historical_attended,
      s.remaining_classes,
      s.exam_date,
      s.calculation.totalHeld,
      s.calculation.totalAttended,
      s.calculation.totalAbsent,
      s.calculation.percentage,
      s.calculation.safeLeaves,
    ])
  }
  return toCsv(rows)
}

export async function backupJson(userId: string) {
  const [semesters, semesterPeriods, subjects, timetable, holidays, attendance, audit] = await Promise.all([
    query('SELECT * FROM semesters WHERE user_id=$1 ORDER BY start_date', [userId]),
    query('SELECT sp.* FROM semester_periods sp JOIN semesters s ON s.id=sp.semester_id WHERE s.user_id=$1', [userId]),
    query('SELECT * FROM subjects WHERE user_id=$1 ORDER BY created_at', [userId]),
    query('SELECT * FROM timetable WHERE user_id=$1 ORDER BY weekday, period_number', [userId]),
    query('SELECT * FROM holidays WHERE user_id=$1 ORDER BY holiday_date', [userId]),
    query('SELECT * FROM attendance_records WHERE user_id=$1 ORDER BY attendance_date, period_number', [userId]),
    query('SELECT * FROM audit_events WHERE user_id=$1 ORDER BY created_at', [userId]),
  ])
  return {
    format: 'attendwise-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    semesters,
    semesterPeriods,
    subjects,
    timetable,
    holidays,
    attendance,
    audit,
  }
}

async function findOrCreateSubject(userId: string, code: string, name: string) {
  const existing = await query<{ id: string }>(
    'SELECT id FROM subjects WHERE user_id=$1 AND lower(code)=lower($2)',
    [userId, code],
  )
  if (existing.length) return existing[0].id
  const created = await query<{ id: string }>(
    `INSERT INTO subjects (user_id, name, code, required_percentage)
     VALUES ($1,$2,$3,75) RETURNING id`,
    [userId, name || code, code],
  )
  return created[0].id
}

const VALID = new Set(['present', 'absent', 'cancelled'])

export async function importAttendanceCsv(userId: string, text: string) {
  const rows = parseCsv(text)
  if (rows.length < 2) {
    const error = new Error('CSV file has no attendance rows') as Error & { status?: number }
    error.status = 400
    throw error
  }
  const map = columns(rows)
  let imported = 0
  const errors: string[] = []
  for (const row of rows.slice(1)) {
    const date = cell(row, map, 'attendancedate')
    const period = Number(cell(row, map, 'periodnumber'))
    const statusRaw = cell(row, map, 'status').toLowerCase()
    const code = cell(row, map, 'subjectcode')
    const name = cell(row, map, 'subjectname')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(period) || !VALID.has(statusRaw)) {
      errors.push(`Skipped invalid row: ${row.join(',')}`)
      continue
    }
    try {
      const subjectId = await findOrCreateSubject(userId, code, name)
      await upsertAttendance(userId, {
        subjectId,
        attendanceDate: date,
        periodNumber: period,
        status: statusRaw === 'present' ? 'Present' : statusRaw === 'absent' ? 'Absent' : 'Cancelled',
      })
      imported++
    } catch (error) {
      console.error('CSV import row failed', error)
      errors.push(`Skipped row ${date}/${period}: ${error instanceof Error ? error.message : 'unknown error'}`)
    }
  }
  return { imported, errors }
}

export async function restoreBackup(userId: string, payload: unknown) {
  const backup = payload as Record<string, unknown>
  if (!backup || backup.format !== 'attendwise-backup' || !Array.isArray(backup.subjects)) {
    const error = new Error('This is not an Attendwise backup file') as Error & { status?: number }
    error.status = 400
    throw error
  }
  const idMap = new Map<string, string>()
  const semesterMap = new Map<string, string>()
  const currentActive = await activeSemester(userId)
  for (const semester of (backup.semesters ?? []) as Array<Record<string, unknown>>) {
    const existing = await query<{ id: string }>(
      'SELECT id FROM semesters WHERE user_id=$1 AND name=$2 ORDER BY created_at LIMIT 1',
      [userId, String(semester.name ?? '')],
    )
    if (existing.length) {
      semesterMap.set(String(semester.id), existing[0].id)
      continue
    }
    const inserted = await query<{ id: string }>(
      `INSERT INTO semesters (user_id, name, start_date, end_date, is_active, default_room)
       VALUES ($1,$2,$3,$4,false,$5) RETURNING id`,
      [
        userId,
        String(semester.name ?? 'Restored semester'),
        String(semester.start_date ?? '2000-01-01'),
        String(semester.end_date ?? '2099-12-31'),
        semester.default_room ?? null,
      ],
    )
    semesterMap.set(String(semester.id), inserted[0].id)
  }
  for (const period of (backup.semesterPeriods ?? []) as Array<Record<string, unknown>>) {
    const semesterId = semesterMap.get(String(period.semester_id))
    if (!semesterId) continue
    await query(
      `INSERT INTO semester_periods (semester_id, period_number, start_time, end_time, is_break, label)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (semester_id, period_number) DO NOTHING`,
      [
        semesterId,
        Number(period.period_number),
        period.start_time ?? null,
        period.end_time ?? null,
        period.is_break === true,
        period.label ?? null,
      ],
    )
  }
  for (const subject of backup.subjects as Array<Record<string, unknown>>) {
    const id = await findOrCreateSubject(
      userId,
      String(subject.code ?? 'IMPORTED'),
      String(subject.name ?? 'Imported subject'),
    )
    idMap.set(String(subject.id), id)
    await query(
      `UPDATE subjects SET required_percentage=$1, historical_held=$2, historical_attended=$3,
        remaining_classes=$4, exam_date=$5, semester_id=COALESCE(semester_id, $6) WHERE id=$7`,
      [
        Number(subject.required_percentage ?? 75),
        Number(subject.historical_held ?? 0),
        Number(subject.historical_attended ?? 0),
        Number(subject.remaining_classes ?? 0),
        subject.exam_date ?? null,
        semesterMap.get(String(subject.semester_id)) ?? currentActive?.id ?? null,
        id,
      ],
    )
  }
  let timetableRestored = 0
  for (const slot of (backup.timetable ?? []) as Array<Record<string, unknown>>) {
    const subjectId = slot.subject_id ? idMap.get(String(slot.subject_id)) ?? null : null
    const semesterId = semesterMap.get(String(slot.semester_id)) ?? currentActive?.id ?? null
    await query(
      `INSERT INTO timetable
        (user_id, semester_id, weekday, period_number, subject_id, start_time, end_time, is_active, is_class, block_label, room)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (user_id, semester_id, weekday, period_number) DO NOTHING`,
      [
        userId,
        semesterId,
        Number(slot.weekday),
        Number(slot.period_number),
        subjectId,
        slot.start_time ?? null,
        slot.end_time ?? null,
        slot.is_active !== false,
        slot.is_class !== false,
        slot.block_label ?? null,
        slot.room ?? null,
      ],
    )
    timetableRestored++
  }
  let holidaysRestored = 0
  for (const holiday of (backup.holidays ?? []) as Array<Record<string, unknown>>) {
    await query(
      `INSERT INTO holidays (user_id, semester_id, holiday_date, description) VALUES ($1,$2,$3,$4)
       ON CONFLICT (user_id, holiday_date) DO NOTHING`,
      [
        userId,
        semesterMap.get(String(holiday.semester_id)) ?? currentActive?.id ?? null,
        String(holiday.holiday_date),
        String(holiday.description ?? ''),
      ],
    )
    holidaysRestored++
  }
  let attendanceRestored = 0
  for (const record of (backup.attendance ?? []) as Array<Record<string, unknown>>) {
    const subjectId = idMap.get(String(record.subject_id))
    if (!subjectId) continue
    const inserted = await query(
      `INSERT INTO attendance_records
        (user_id, subject_id, subject_name, attendance_date, period_number, status, cancellation_source, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (user_id, attendance_date, period_number) DO NOTHING RETURNING id`,
      [
        userId,
        subjectId,
        String(record.subject_name ?? ''),
        String(record.attendance_date),
        Number(record.period_number),
        String(record.status),
        record.cancellation_source ?? null,
        record.created_at ?? new Date().toISOString(),
        record.updated_at ?? new Date().toISOString(),
      ],
    )
    if (inserted.length) attendanceRestored++
  }
  return {
    subjects: idMap.size,
    timetable: timetableRestored,
    holidays: holidaysRestored,
    attendance: attendanceRestored,
  }
}
