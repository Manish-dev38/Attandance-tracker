export type Status = 'Present' | 'Absent' | 'Cancelled'
export type State = 'No Data' | 'Safe' | 'At Risk' | 'Critical'

export interface User {
  id: string
  name: string
  email: string
  is_admin?: boolean
  roll_number?: string | null
}

export interface Calculation {
  totalHeld: number
  totalAttended: number
  totalAbsent: number
  percentage: number | null
  requiredPercentage: number
  maximumFutureAbsences: number
  safeLeaves: number
  recoveryClasses: number | null
  percentageIfMissOneClass: number | null
  percentageIfAttendAll: number | null
  canReachTarget: boolean
  state: State
  explanation: string
  scenarios: Array<{
    missedClasses: number
    projectedHeld: number
    projectedAttended: number
    projectedPercentage: number | null
    meetsRequirement: boolean
  }>
}

export interface Subject {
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
  recorded_present?: string | number
  recorded_absent?: string | number
  calculation: Calculation
}

export interface AttendanceRecord {
  id: string
  subject_id: string
  subject_name: string
  subject_code?: string
  attendance_date: string
  period_number: number
  status: Status
  cancellation_source: 'Manual' | 'Automatic' | null
  cancellation_run_id: string | null
  recorded_by_admin?: string | null
  created_at: string
  updated_at: string
}

export interface DayItem {
  periodNumber: number
  subjectId: string | null
  scheduledSubject: string
  subjectName: string
  startTime: string | null
  endTime: string | null
  isClass: boolean
  blockLabel: string | null
  room: string | null
  scheduled: boolean
  status: Status | null
  recordId: string | null
  cancellationSource: 'Manual' | 'Automatic' | null
  updatedAt: string | null
}

export interface DayOverview {
  date: string
  weekday: number
  holiday: { description: string } | null
  items: DayItem[]
  counts: { scheduled: number; present: number; absent: number; cancelled: number; unmarked: number; recorded: number }
  missingPeriods: number[]
  records: AttendanceRecord[]
}

export interface TimetableSlot {
  id: string
  weekday: number
  period_number: number
  subject_id: string
  subject_name: string
  subject_code: string
  start_time: string | null
  end_time: string | null
  is_active: boolean
}

export interface Holiday { id: string; holiday_date: string; description: string }
