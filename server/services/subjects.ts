import { calculateSubject, type CalculationInput, type SubjectCalculation } from '../../shared/calculations.js'
import { num, query } from '../db.js'
import { activeSemester } from './semesters.js'

export interface SubjectRow {
  id: string
  user_id: string
  name: string
  code: string
  required_percentage: string | number
  historical_held: number
  historical_attended: number
  remaining_classes: number
  exam_date: string | null
  created_at: string
  updated_at: string
  recorded_present: string | number
  recorded_absent: string | number
}

export type SubjectWithCalculation = SubjectRow & { calculation: SubjectCalculation }

export function calculationInput(row: SubjectRow): CalculationInput {
  return {
    historicalHeld: num(row.historical_held),
    historicalAttended: num(row.historical_attended),
    recordedPresent: num(row.recorded_present),
    recordedAbsent: num(row.recorded_absent),
    remainingClasses: num(row.remaining_classes),
    requiredPercentage: num(row.required_percentage),
  }
}

const SELECT = `
  SELECT s.*,
    COALESCE(SUM(CASE WHEN a.status='Present' THEN 1 ELSE 0 END), 0) AS recorded_present,
    COALESCE(SUM(CASE WHEN a.status='Absent' THEN 1 ELSE 0 END), 0) AS recorded_absent
  FROM subjects s
  LEFT JOIN attendance_records a
    ON a.subject_id=s.id AND a.user_id=s.user_id
`

export async function listSubjects(userId: string, semesterId?: string | null): Promise<SubjectWithCalculation[]> {
  let target = semesterId
  if (target === undefined) target = (await activeSemester(userId))?.id ?? null
  const rows = await query<SubjectRow>(
    `${SELECT} WHERE s.user_id=$1 ${target ? 'AND s.semester_id=$2' : ''} GROUP BY s.id ORDER BY s.created_at DESC`,
    target ? [userId, target] : [userId],
  )
  return rows.map((row) => ({ ...row, calculation: calculateSubject(calculationInput(row)) }))
}

export async function getSubject(userId: string, id: string): Promise<SubjectWithCalculation | null> {
  const rows = await query<SubjectRow>(`${SELECT} WHERE s.user_id=$1 AND s.id=$2 GROUP BY s.id`, [userId, id])
  return rows[0] ? { ...rows[0], calculation: calculateSubject(calculationInput(rows[0])) } : null
}

export async function createSubject(
  userId: string,
  data: {
    name: string
    code: string
    requiredPercentage: number
    historicalHeld: number
    historicalAttended: number
    remainingClasses: number
    examDate: string | null
  },
) {
  const semester = await activeSemester(userId)
  const rows = await query<{ id: string }>(
    `INSERT INTO subjects
      (user_id, semester_id, name, code, required_percentage, historical_held, historical_attended, remaining_classes, exam_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [
      userId,
      semester?.id ?? null,
      data.name,
      data.code,
      data.requiredPercentage,
      data.historicalHeld,
      data.historicalAttended,
      data.remainingClasses,
      data.examDate,
    ],
  )
  return getSubject(userId, rows[0].id)
}

export async function updateSubject(
  userId: string,
  id: string,
  data: {
    name?: string
    code?: string
    requiredPercentage?: number
    historicalHeld?: number
    historicalAttended?: number
    remainingClasses?: number
    examDate?: string | null
  },
) {
  const current = await query<SubjectRow>('SELECT * FROM subjects WHERE user_id=$1 AND id=$2', [userId, id])
  if (!current.length) return null
  const s = current[0]
  const merged = {
    name: data.name ?? s.name,
    code: data.code ?? s.code,
    requiredPercentage: data.requiredPercentage ?? num(s.required_percentage),
    historicalHeld: data.historicalHeld ?? num(s.historical_held),
    historicalAttended: data.historicalAttended ?? num(s.historical_attended),
    remainingClasses: data.remainingClasses ?? num(s.remaining_classes),
    examDate: data.examDate === undefined ? s.exam_date : data.examDate,
  }
  if (merged.historicalAttended > merged.historicalHeld) {
    const error = new Error('Historical attended cannot exceed historical held') as Error & { status?: number }
    error.status = 400
    throw error
  }
  await query(
    `UPDATE subjects SET name=$1, code=$2, required_percentage=$3, historical_held=$4,
      historical_attended=$5, remaining_classes=$6, exam_date=$7
     WHERE user_id=$8 AND id=$9`,
    [
      merged.name,
      merged.code,
      merged.requiredPercentage,
      merged.historicalHeld,
      merged.historicalAttended,
      merged.remainingClasses,
      merged.examDate,
      userId,
      id,
    ],
  )
  return getSubject(userId, id)
}

export async function deleteSubject(userId: string, id: string) {
  const result = await query('DELETE FROM subjects WHERE user_id=$1 AND id=$2 RETURNING id', [userId, id])
  return result.length > 0
}
