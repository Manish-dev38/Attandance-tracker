import { query, transaction } from '../db.js'
import { pendingClosureDates, weekdayFromDateKey } from '../../shared/time.js'
import { resolveSemesterForDate } from './semesters.js'

export type CancellationTrigger = 'cron' | 'catchup' | 'manual' | 'day-close'

interface Slot {
  period_number: number
  subject_id: string | null
  subject_name: string | null
  start_time: string | null
  end_time: string | null
}

interface RunResult {
  runId: string
  targetDate: string
  trigger: CancellationTrigger
  periodsChecked: number
  recordsCreated: number
  skipped: string | null
  failed: boolean
  error: string | null
  createdRecords: Array<{ periodNumber: number; subjectId: string; subjectName: string; date: string }>
}

/**
 * The single implementation of the closure rules used by cron, catch-up and
 * manual day closure. It only inserts records for active scheduled periods
 * that have no record of any status, so repeated runs are idempotent.
 */
export async function cancelScheduledPeriods(
  userId: string,
  targetDate: string,
  trigger: CancellationTrigger,
  auditAction: 'auto_cancelled' | 'manual_cancelled' = 'auto_cancelled',
): Promise<RunResult> {
  return transaction(async (client) => {
    const runInsert = await client.query<{ id: string }>(
      `INSERT INTO cancellation_runs (user_id, target_date, trigger_source)
       VALUES ($1, $2, $3) RETURNING id`,
      [userId, targetDate, trigger],
    )
    const runId = runInsert.rows[0].id
    const base: RunResult = {
      runId,
      targetDate,
      trigger,
      periodsChecked: 0,
      recordsCreated: 0,
      skipped: null,
      failed: false,
      error: null,
      createdRecords: [],
    }

    try {
      const semester = await resolveSemesterForDate(userId, targetDate)
      if (!semester) {
        base.skipped = 'no-active-semester'
        await client.query(
          'UPDATE cancellation_runs SET details=$1 WHERE id=$2',
          [JSON.stringify({ skipped: base.skipped }), runId],
        )
        return base
      }

      const holiday = await client.query(
        'SELECT 1 FROM holidays WHERE user_id=$1 AND holiday_date=$2 AND semester_id=$3',
        [userId, targetDate, semester.id],
      )
      if (holiday.rowCount) {
        base.skipped = 'holiday'
        await client.query(
          'UPDATE cancellation_runs SET details=$1 WHERE id=$2',
          [JSON.stringify({ skipped: 'holiday' }), runId],
        )
        return base
      }

      const weekday = weekdayFromDateKey(targetDate)
      if (weekday > 6) {
        base.skipped = 'sunday'
        await client.query(
          'UPDATE cancellation_runs SET details=$1 WHERE id=$2',
          [JSON.stringify({ skipped: 'sunday' }), runId],
        )
        return base
      }

      const slotsResult = await client.query<Slot>(
        `SELECT t.period_number, t.subject_id, s.name AS subject_name, t.start_time, t.end_time
         FROM timetable t LEFT JOIN subjects s ON s.id = t.subject_id AND s.user_id = t.user_id
         WHERE t.user_id=$1 AND t.semester_id=$2 AND t.weekday=$3 AND t.is_active=true AND t.is_class=true
         ORDER BY t.period_number`,
        [userId, semester.id, weekday],
      )
      const slots = slotsResult.rows
      base.periodsChecked = slots.length

      for (const slot of slots) {
        const inserted = await client.query<{
          id: string
          period_number: number
          subject_id: string
          subject_name: string
        }>(
          `INSERT INTO attendance_records
             (user_id, subject_id, subject_name, attendance_date, period_number, status, cancellation_source, cancellation_run_id)
           VALUES ($1, $2, $3, $4, $5, 'Cancelled', $6, $7)
           ON CONFLICT (user_id, attendance_date, period_number) DO NOTHING
           RETURNING id, period_number, subject_id, subject_name`,
          [
            userId,
            slot.subject_id,
            slot.subject_name,
            targetDate,
            slot.period_number,
            trigger === 'day-close' ? 'Manual' : 'Automatic',
            runId,
          ],
        )
        if (!inserted.rowCount) continue
        const record = inserted.rows[0]
        base.recordsCreated++
        base.createdRecords.push({
          periodNumber: record.period_number,
          subjectId: record.subject_id,
          subjectName: record.subject_name,
          date: targetDate,
        })
        await client.query(
          `INSERT INTO audit_events (user_id, attendance_record_id, cancellation_run_id, action, details)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            userId,
            record.id,
            runId,
            auditAction,
            JSON.stringify({
              date: targetDate,
              period: record.period_number,
              subject: record.subject_name,
              trigger,
            }),
          ],
        )
      }

      await client.query(
        `UPDATE cancellation_runs
         SET periods_checked=$1, records_created=$2, details=$3
         WHERE id=$4`,
        [
          base.periodsChecked,
          base.recordsCreated,
          JSON.stringify({ createdRecords: base.createdRecords, weekday }),
          runId,
        ],
      )
      return base
    } catch (error) {
      base.failed = true
      base.error = error instanceof Error ? error.message : String(error)
      await client.query(
        `UPDATE cancellation_runs SET failed=true, error=$1, periods_checked=$2, records_created=$3 WHERE id=$4`,
        [base.error, base.periodsChecked, base.recordsCreated, runId],
      )
      return base
    }
  })
}

/** Replays a bounded window of eligible dates for every account. Safe to call repeatedly. */
export async function runCatchup(trigger: 'cron' | 'catchup' = 'catchup', now = new Date()) {
  const users = await query<{ id: string }>('SELECT id FROM users')
  const dates = pendingClosureDates(now)
  const results: RunResult[] = []
  for (const user of users) {
    for (const date of dates) {
      const stillExists = await query('SELECT 1 FROM users WHERE id=$1', [user.id])
      if (!stillExists.length) break
      try {
        results.push(await cancelScheduledPeriods(user.id, date, trigger))
      } catch (error) {
        // The account may be deleted between the existence check and the insert.
        console.warn('Catch-up skipped a user that disappeared', error)
        break
      }
    }
  }
  return {
    users: users.length,
    dates: dates.length,
    runs: results.length,
    recordsCreated: results.reduce((sum, r) => sum + r.recordsCreated, 0),
    failed: results.filter((r) => r.failed).length,
  }
}

export async function listAudit(userId: string) {
  return query(
    `SELECT a.*, r.attendance_date, r.period_number, r.subject_name, r.status AS record_status,
            ru.trigger_source
     FROM audit_events a
     LEFT JOIN attendance_records r ON r.id = a.attendance_record_id
     LEFT JOIN cancellation_runs ru ON ru.id = a.cancellation_run_id
     WHERE a.user_id=$1 ORDER BY a.created_at DESC LIMIT 200`,
    [userId],
  )
}
