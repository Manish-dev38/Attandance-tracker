import type pg from 'pg'
import { weekdayFromDateKey } from '../../shared/time.js'
import { query, transaction } from '../db.js'
import { cancelScheduledPeriods } from './cancellation.js'
import { resolveSemesterForDate } from './semesters.js'

export interface AttendanceRow {
  id: string
  user_id: string
  subject_id: string
  subject_name: string
  attendance_date: string
  period_number: number
  status: 'Present' | 'Absent' | 'Cancelled'
  cancellation_source: 'Manual' | 'Automatic' | null
  cancellation_run_id: string | null
  created_at: string
  updated_at: string
}

export interface AttendanceInput {
  subjectId: string
  attendanceDate: string
  periodNumber: number
  status: 'Present' | 'Absent' | 'Cancelled'
}

function sourceFor(status: AttendanceInput['status']): 'Manual' | null {
  return status === 'Cancelled' ? 'Manual' : null
}

interface Queryable {
  query<T extends pg.QueryResultRow = any>(text: string, params?: unknown[]): Promise<pg.QueryResult<T>>
}

async function ownedSubject(client: Queryable, userId: string, subjectId: string) {
  const result = await client.query<{ id: string; name: string }>(
    'SELECT id, name FROM subjects WHERE user_id=$1 AND id=$2',
    [userId, subjectId],
  )
  return result.rows[0] ?? null
}

export async function getDayOverview(userId: string, dateKey: string) {
  const semester = await resolveSemesterForDate(userId, dateKey)
  const holidayRows = semester
    ? await query<{ description: string }>(
        'SELECT description FROM holidays WHERE user_id=$1 AND holiday_date=$2 AND semester_id=$3',
        [userId, dateKey, semester.id],
      )
    : []
  const weekday = weekdayFromDateKey(dateKey)
  const slots = semester
    ? await query<{
        period_number: number
        subject_id: string | null
        subject_name: string | null
        start_time: string | null
        end_time: string | null
        is_class: boolean
        block_label: string | null
        room: string | null
      }>(
        `SELECT t.period_number, t.subject_id, s.name AS subject_name,
                COALESCE(t.start_time, sp.start_time) AS start_time,
                COALESCE(t.end_time, sp.end_time) AS end_time,
                t.is_class, t.block_label, t.room
         FROM timetable t
         LEFT JOIN subjects s ON s.id=t.subject_id AND s.user_id=t.user_id
         LEFT JOIN semester_periods sp ON sp.semester_id=t.semester_id AND sp.period_number=t.period_number
         WHERE t.user_id=$1 AND t.semester_id=$2 AND t.weekday=$3 AND t.is_active=true
         ORDER BY t.period_number`,
        [userId, semester.id, weekday],
      )
    : []
  const records = await query<AttendanceRow>(
    'SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 ORDER BY period_number',
    [userId, dateKey],
  )
  const byPeriod = new Map(records.map((r) => [r.period_number, r]))
  const scheduledPeriods = new Set(slots.map((s) => s.period_number))

  const items = slots.map((slot) => {
    const record = byPeriod.get(slot.period_number) ?? null
    return {
      periodNumber: slot.period_number,
      subjectId: slot.subject_id,
      scheduledSubject: slot.subject_name,
      subjectName: record?.subject_name ?? slot.subject_name ?? slot.block_label ?? 'Free period',
      startTime: slot.start_time,
      endTime: slot.end_time,
      isClass: slot.is_class,
      blockLabel: slot.block_label,
      room: slot.room,
      scheduled: true,
      status: record?.status ?? null,
      recordId: record?.id ?? null,
      cancellationSource: record?.cancellation_source ?? null,
      updatedAt: record?.updated_at ?? null,
    }
  })
  const extras = records
    .filter((r) => !scheduledPeriods.has(r.period_number))
    .map((r) => ({
      periodNumber: r.period_number,
      subjectId: r.subject_id,
      subjectName: r.subject_name,
      startTime: null,
      endTime: null,
      isClass: true,
      blockLabel: null,
      room: null,
      scheduled: false,
      status: r.status,
      recordId: r.id,
      cancellationSource: r.cancellation_source,
      updatedAt: r.updated_at,
    }))

  const present = records.filter((r) => r.status === 'Present').length
  const absent = records.filter((r) => r.status === 'Absent').length
  const cancelled = records.filter((r) => r.status === 'Cancelled').length
  const unmarked = items.filter((i) => i.status === null).length

  return {
    date: dateKey,
    weekday,
    holiday: holidayRows[0] ?? null,
    items: [...items, ...extras].sort((a, b) => a.periodNumber - b.periodNumber),
    counts: {
      scheduled: slots.length,
      present,
      absent,
      cancelled,
      unmarked,
      recorded: records.length,
    },
    missingPeriods: items.filter((i) => i.status === null).map((i) => i.periodNumber),
    records,
  }
}

export async function upsertAttendance(userId: string, input: AttendanceInput): Promise<AttendanceRow> {
  return transaction(async (client) => {
    const subject = await ownedSubject(client, userId, input.subjectId)
    if (!subject) {
      const error = new Error('Subject not found') as Error & { status?: number }
      error.status = 404
      throw error
    }
    const existing = await client.query<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND period_number=$3',
      [userId, input.attendanceDate, input.periodNumber],
    )
    if (existing.rowCount) {
      const before = existing.rows[0]
      const updated = await client.query<AttendanceRow>(
        `UPDATE attendance_records
         SET subject_id=$1, subject_name=$2, status=$3, cancellation_source=$4, cancellation_run_id=NULL
         WHERE id=$5 AND user_id=$6 RETURNING *`,
        [input.subjectId, subject.name, input.status, sourceFor(input.status), before.id, userId],
      )
      if (before.status !== input.status || before.subject_id !== input.subjectId) {
        await client.query(
          `INSERT INTO audit_events (user_id, attendance_record_id, action, details)
           VALUES ($1,$2,'status_corrected',$3)`,
          [
            userId,
            before.id,
            JSON.stringify({
              date: input.attendanceDate,
              period: input.periodNumber,
              fromStatus: before.status,
              toStatus: input.status,
              fromSubject: before.subject_name,
              toSubject: subject.name,
              source: before.cancellation_source,
            }),
          ],
        )
      }
      return updated.rows[0]
    }
    const inserted = await client.query<AttendanceRow>(
      `INSERT INTO attendance_records
        (user_id, subject_id, subject_name, attendance_date, period_number, status, cancellation_source)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, attendance_date, period_number) DO NOTHING
       RETURNING *`,
      [userId, input.subjectId, subject.name, input.attendanceDate, input.periodNumber, input.status, sourceFor(input.status)],
    )
    if (inserted.rowCount) return inserted.rows[0]
    const raced = await client.query<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND period_number=$3',
      [userId, input.attendanceDate, input.periodNumber],
    )
    return raced.rows[0]
  })
}

export async function updateAttendance(
  userId: string,
  id: string,
  patch: Partial<AttendanceInput>,
): Promise<AttendanceRow | null> {
  const current = await query<AttendanceRow>(
    'SELECT * FROM attendance_records WHERE id=$1 AND user_id=$2',
    [id, userId],
  )
  if (!current.length) return null
  const row = current[0]
  if (
    (patch.attendanceDate && patch.attendanceDate !== row.attendance_date) ||
    (patch.periodNumber && patch.periodNumber !== row.period_number)
  ) {
    const targetDate = patch.attendanceDate ?? row.attendance_date
    const targetPeriod = patch.periodNumber ?? row.period_number
    const clash = await query(
      'SELECT id FROM attendance_records WHERE user_id=$1 AND attendance_date=$2 AND period_number=$3 AND id<>$4',
      [userId, targetDate, targetPeriod, id],
    )
    if (clash.length) {
      const error = new Error('That date and period already has an attendance record') as Error & { status?: number }
      error.status = 409
      throw error
    }
  }
  const merged: AttendanceInput = {
    subjectId: patch.subjectId ?? row.subject_id,
    attendanceDate: patch.attendanceDate ?? row.attendance_date,
    periodNumber: patch.periodNumber ?? row.period_number,
    status: patch.status ?? row.status,
  }
  return upsertAttendance(userId, {
    ...merged,
    attendanceDate: merged.attendanceDate,
  }).then(async (result) => {
    if (result.id === id) return result
    // Moving a record to a new date/period creates a new row; remove the old one.
    await query('DELETE FROM attendance_records WHERE id=$1 AND user_id=$2', [id, userId])
    return result
  })
}

export async function deleteAttendance(userId: string, id: string): Promise<boolean> {
  return transaction(async (client) => {
    const found = await client.query<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE id=$1 AND user_id=$2',
      [id, userId],
    )
    if (!found.rowCount) return false
    await client.query('DELETE FROM attendance_records WHERE id=$1 AND user_id=$2', [id, userId])
    await client.query(
      `INSERT INTO audit_events (user_id, attendance_record_id, action, details)
       VALUES ($1,$2,'record_deleted',$3)`,
      [userId, id, JSON.stringify({ date: found.rows[0].attendance_date, period: found.rows[0].period_number })],
    )
    return true
  })
}

export async function closeDay(userId: string, dateKey: string) {
  return cancelScheduledPeriods(userId, dateKey, 'day-close', 'manual_cancelled')
}

export async function history(
  userId: string,
  filters: { subjectId?: string; status?: string; from?: string; to?: string; q?: string; semesterId?: string; page: number; limit: number },
) {
  const conditions = ['a.user_id=$1']
  const params: unknown[] = [userId]
  const add = (sql: string, value: unknown) => {
    params.push(value)
    conditions.push(sql.replace('?', `$${params.length}`))
  }
  if (filters.subjectId) add('a.subject_id=?', filters.subjectId)
  if (filters.semesterId) add('s.semester_id=?', filters.semesterId)
  if (filters.status) add('a.status=?', filters.status)
  if (filters.from) add('a.attendance_date>=?', filters.from)
  if (filters.to) add('a.attendance_date<=?', filters.to)
  if (filters.q) {
    const pattern = `%${filters.q}%`
    params.push(pattern, pattern)
    conditions.push(`(s.name ILIKE $${params.length - 1} OR s.code ILIKE $${params.length})`)
  }
  const where = conditions.join(' AND ')
  const offset = (filters.page - 1) * filters.limit
  const [rows, countRows] = await Promise.all([
    query<AttendanceRow>(
      `SELECT a.*, s.code AS subject_code FROM attendance_records a
       JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id
       WHERE ${where} ORDER BY a.attendance_date DESC, a.period_number DESC
       LIMIT ${filters.limit} OFFSET ${offset}`,
      params,
    ),
    query<{ count: string }>(
      `SELECT count(*)::text AS count FROM attendance_records a
       JOIN subjects s ON s.id=a.subject_id AND s.user_id=a.user_id WHERE ${where}`,
      params,
    ),
  ])
  return { rows, total: Number(countRows[0]?.count ?? 0), page: filters.page, limit: filters.limit }
}

export async function dailySummaries(userId: string, limit = 30) {
  return query(
    `SELECT attendance_date AS date,
       count(*) FILTER (WHERE status='Present')::int AS present,
       count(*) FILTER (WHERE status='Absent')::int AS absent,
       count(*) FILTER (WHERE status='Cancelled')::int AS cancelled,
       count(*)::int AS total
     FROM attendance_records WHERE user_id=$1
     GROUP BY attendance_date ORDER BY attendance_date DESC LIMIT $2`,
    [userId, limit],
  )
}
