import { parseTimetablePaste } from '../../shared/timetable-paste.js'
import { query, transaction } from '../db.js'

export interface SemesterInput {
  name: string
  startDate: string
  endDate: string
  defaultRoom?: string | null
  isActive?: boolean
}

export const DEFAULT_PERIODS = [
  { periodNumber: 1, startTime: '09:30', endTime: '10:20', isBreak: false, label: null },
  { periodNumber: 2, startTime: '10:20', endTime: '11:10', isBreak: false, label: null },
  { periodNumber: 3, startTime: '11:10', endTime: '12:00', isBreak: false, label: null },
  { periodNumber: 4, startTime: '12:00', endTime: '12:50', isBreak: false, label: null },
  { periodNumber: 0, startTime: null, endTime: null, isBreak: true, label: 'LUNCH' },
  { periodNumber: 5, startTime: '13:40', endTime: '14:30', isBreak: false, label: null },
  { periodNumber: 6, startTime: '14:30', endTime: '15:20', isBreak: false, label: null },
  { periodNumber: 7, startTime: '15:20', endTime: '16:10', isBreak: false, label: null },
]

export async function listSemesters(userId: string) {
  return query(
    `SELECT s.*, (SELECT count(*)::int FROM timetable t WHERE t.semester_id=s.id) AS slots,
       (SELECT count(*)::int FROM subjects su WHERE su.semester_id=s.id) AS subjects
     FROM semesters s WHERE s.user_id=$1 ORDER BY s.start_date DESC`,
    [userId],
  )
}

export async function getSemester(userId: string, id: string) {
  const rows = await query('SELECT * FROM semesters WHERE user_id=$1 AND id=$2', [userId, id])
  return rows[0] ?? null
}

export async function activeSemester(userId: string, dateKey?: string) {
  if (!dateKey) {
    const rows = await query('SELECT * FROM semesters WHERE user_id=$1 AND is_active=true', [userId])
    return rows[0] ?? null
  }
  const rows = await query(
    'SELECT * FROM semesters WHERE user_id=$1 AND is_active=true AND start_date<=$2 AND end_date>=$2',
    [userId, dateKey],
  )
  return rows[0] ?? null
}

export async function createSemester(userId: string, input: SemesterInput) {
  return transaction(async (client) => {
    if (input.isActive) await client.query('UPDATE semesters SET is_active=false WHERE user_id=$1', [userId])
    const inserted = await client.query(
      `INSERT INTO semesters (user_id, name, start_date, end_date, is_active, default_room)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [userId, input.name, input.startDate, input.endDate, Boolean(input.isActive), input.defaultRoom ?? null],
    )
    const semester = inserted.rows[0]
    for (const period of DEFAULT_PERIODS) {
      await client.query(
        `INSERT INTO semester_periods (semester_id, period_number, start_time, end_time, is_break, label)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [semester.id, period.periodNumber, period.startTime, period.endTime, period.isBreak, period.label],
      )
    }
    return semester
  })
}

export async function updateSemester(userId: string, id: string, patch: Partial<SemesterInput>) {
  const current = await getSemester(userId, id)
  if (!current) return null
  await query(
    `UPDATE semesters SET name=$1, start_date=$2, end_date=$3, default_room=$4 WHERE user_id=$5 AND id=$6`,
    [
      patch.name ?? current.name,
      patch.startDate ?? current.start_date,
      patch.endDate ?? current.end_date,
      patch.defaultRoom === undefined ? current.default_room : patch.defaultRoom,
      userId,
      id,
    ],
  )
  return getSemester(userId, id)
}

export async function setActiveSemester(userId: string, id: string) {
  const target = await getSemester(userId, id)
  if (!target) return null
  await transaction(async (client) => {
    await client.query('UPDATE semesters SET is_active=false WHERE user_id=$1', [userId])
    await client.query('UPDATE semesters SET is_active=true WHERE user_id=$1 AND id=$2', [userId, id])
  })
  return getSemester(userId, id)
}

/**
 * Active semester for a date. If none is active, legacy flat timetable users
 * keep working via their archived "Previous timetable" semester.
 */
export async function resolveSemesterForDate(userId: string, dateKey: string) {
  const anyActive = await query('SELECT id FROM semesters WHERE user_id=$1 AND is_active=true', [userId])
  if (anyActive.length) {
    const rows = await query(
      'SELECT * FROM semesters WHERE user_id=$1 AND is_active=true AND start_date<=$2 AND end_date>=$2',
      [userId, dateKey],
    )
    return rows[0] ?? null
  }
  const legacy = await query(
    "SELECT * FROM semesters WHERE user_id=$1 AND name='Previous timetable' ORDER BY created_at DESC LIMIT 1",
    [userId],
  )
  return legacy[0] ?? null
}

export async function getSemesterDetail(userId: string, id: string) {
  const semester = await getSemester(userId, id)
  if (!semester) return null
  const [periods, slots, holidays] = await Promise.all([
    query('SELECT * FROM semester_periods WHERE semester_id=$1 ORDER BY is_break DESC, period_number', [id]),
    query(
      `SELECT t.*, s.name AS subject_name, s.code AS subject_code
       FROM timetable t LEFT JOIN subjects s ON s.id=t.subject_id
       WHERE t.semester_id=$1 ORDER BY t.weekday, t.period_number`,
      [id],
    ),
    query('SELECT * FROM holidays WHERE semester_id=$1 ORDER BY holiday_date DESC', [id]),
  ])
  return { semester, periods, slots, holidays }
}

export async function setPeriodTimes(
  userId: string,
  semesterId: string,
  periods: Array<{ periodNumber: number; startTime?: string | null; endTime?: string | null; isBreak?: boolean; label?: string | null }>,
) {
  const semester = await getSemester(userId, semesterId)
  if (!semester) return null
  await transaction(async (client) => {
    for (const period of periods) {
      await client.query(
        `INSERT INTO semester_periods (semester_id, period_number, start_time, end_time, is_break, label)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (semester_id, period_number) DO UPDATE
         SET start_time=EXCLUDED.start_time, end_time=EXCLUDED.end_time,
             is_break=EXCLUDED.is_break, label=EXCLUDED.label`,
        [
          semesterId,
          period.periodNumber,
          period.startTime ?? null,
          period.endTime ?? null,
          Boolean(period.isBreak),
          period.label ?? null,
        ],
      )
    }
  })
  return (await getSemesterDetail(userId, semesterId))?.periods
}

async function findOrCreateSubject(client: { query: Function }, userId: string, semesterId: string, label: string) {
  const existing = await client.query(
    'SELECT id FROM subjects WHERE user_id=$1 AND semester_id=$2 AND lower(code)=lower($3)',
    [userId, semesterId, label],
  )
  if (existing.rows.length) return existing.rows[0].id as string
  const created = await client.query(
    `INSERT INTO subjects (user_id, semester_id, name, code, required_percentage)
     VALUES ($1,$2,$3,$4,75) RETURNING id`,
    [userId, semesterId, label, label],
  )
  return created.rows[0].id as string
}

export async function pasteTimetable(userId: string, semesterId: string, text: string) {
  const semester = await getSemester(userId, semesterId)
  if (!semester) return null
  const parsed = parseTimetablePaste(text)
  const created: Array<{ weekday: number; period: number; label: string; isClass: boolean }> = []
  await transaction(async (client) => {
    await client.query('DELETE FROM timetable WHERE user_id=$1 AND semester_id=$2', [userId, semesterId])
    for (const slot of parsed) {
      const subjectId = slot.isClass
        ? await findOrCreateSubject(client, userId, semesterId, slot.label)
        : null
      const times = await client.query(
        'SELECT start_time, end_time FROM semester_periods WHERE semester_id=$1 AND period_number=$2',
        [semesterId, slot.startPeriod],
      )
      for (let period = slot.startPeriod; period <= slot.endPeriod; period++) {
        await client.query(
          `INSERT INTO timetable
            (user_id, semester_id, weekday, period_number, subject_id, start_time, end_time, is_active, is_class, block_label, room)
           VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10)`,
          [
            userId,
            semesterId,
            slot.weekday,
            period,
            subjectId,
            times.rows[0]?.start_time ?? null,
            times.rows[0]?.end_time ?? null,
            slot.isClass,
            slot.startPeriod === slot.endPeriod && slot.isClass ? null : slot.label,
            slot.room ?? (slot.isClass ? semester.default_room : null),
          ],
        )
        created.push({ weekday: slot.weekday, period, label: slot.label, isClass: slot.isClass })
      }
    }
  })
  return { created, subjectsCreated: new Set(parsed.filter((s) => s.isClass).map((s) => s.label)).size }
}
