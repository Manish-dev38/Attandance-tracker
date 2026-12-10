import { trendDays } from '../../shared/screentime.js'
import { addDaysToKey, istDateKey } from '../../shared/time.js'
import { query, transaction } from '../db.js'

export interface UsageApp {
  packageName: string
  appLabel: string
  minutes: number
}

export async function syncScreenTime(userId: string, date: string, apps: UsageApp[]) {
  const cutoff = addDaysToKey(istDateKey(), -30)
  await transaction(async (client) => {
    const packages = apps.map((app) => app.packageName)
    if (packages.length) {
      await client.query(
        `DELETE FROM screen_time_daily WHERE user_id=$1 AND usage_date=$2 AND package_name <> ALL($3::text[])`,
        [userId, date, packages],
      )
    } else {
      await client.query('DELETE FROM screen_time_daily WHERE user_id=$1 AND usage_date=$2', [userId, date])
    }
    for (const app of apps) {
      await client.query(
        `INSERT INTO screen_time_daily (user_id, usage_date, package_name, app_label, minutes)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (user_id, usage_date, package_name)
         DO UPDATE SET app_label=EXCLUDED.app_label, minutes=EXCLUDED.minutes, updated_at=now()`,
        [userId, date, app.packageName, app.appLabel, app.minutes],
      )
    }
    await client.query('DELETE FROM screen_time_daily WHERE user_id=$1 AND usage_date<$2', [userId, cutoff])
  })
  return { saved: apps.length, date }
}

export async function studentScreenTime(userId: string) {
  const today = istDateKey()
  const from = addDaysToKey(today, -6)
  const rows = await query<{ usage_date: string; package_name: string; app_label: string; minutes: number }>(
    `SELECT usage_date, package_name, app_label, minutes FROM screen_time_daily
     WHERE user_id=$1 AND usage_date>=$2 ORDER BY usage_date DESC, minutes DESC`,
    [userId, from],
  )
  const apps = rows
    .filter((row) => row.usage_date === today)
    .map((row) => ({ packageName: row.package_name, appLabel: row.app_label, minutes: row.minutes }))
  const trend = trendDays(rows, today, 7)
  return {
    date: today,
    totalMinutes: apps.reduce((sum, app) => sum + app.minutes, 0),
    shared: rows.length > 0,
    apps,
    trend,
  }
}

export async function adminScreenTime() {
  const today = istDateKey()
  const rows = await query<{ id: string; name: string; roll_number: string | null; minutes: string | null; days: string | null }>(
    `SELECT u.id, u.name, u.roll_number,
            SUM(CASE WHEN s.usage_date=$1 THEN s.minutes ELSE 0 END) AS minutes,
            COUNT(DISTINCT s.usage_date) AS days
     FROM users u LEFT JOIN screen_time_daily s ON s.user_id=u.id
     GROUP BY u.id ORDER BY u.name`,
    [today],
  )
  return rows.map((row) => ({
    userId: row.id,
    name: row.name,
    rollNumber: row.roll_number,
    todayMinutes: Number(row.minutes ?? 0),
    daysShared: Number(row.days ?? 0),
    shared: Number(row.days ?? 0) > 0,
  }))
}

export async function adminStudentScreenTime(studentId: string) {
  const rows = await query<{ usage_date: string; minutes: number }>(
    `SELECT usage_date, SUM(minutes)::int AS minutes FROM screen_time_daily
     WHERE user_id=$1 GROUP BY usage_date ORDER BY usage_date DESC LIMIT 30`,
    [studentId],
  )
  return {
    shared: rows.length > 0,
    days: rows.map((row) => ({ date: row.usage_date, minutes: row.minutes })),
  }
}

export async function adminScreenTimeCsvRows() {
  const rows = await query<Record<string, unknown>>(
    `SELECT u.roll_number, u.name AS student_name, s.usage_date, s.package_name, s.app_label, s.minutes
     FROM screen_time_daily s JOIN users u ON u.id=s.user_id
     ORDER BY s.usage_date DESC, u.name, s.minutes DESC`,
  )
  return [
    ['roll_number', 'student_name', 'date', 'package_name', 'app_label', 'minutes'],
    ...rows.map((row) => [row.roll_number, row.student_name, row.usage_date, row.package_name, row.app_label, row.minutes]),
  ]
}
