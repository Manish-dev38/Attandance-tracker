import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { useRefresh } from '../lib/useRefresh'
import { formatDateKey } from '../../shared/time'
import { Card, EmptyState, ErrorBanner, Progress, Spinner, Stat, StatusBadge, percentText, toneForState } from '../components/ui'
import type { State } from '../lib/types'

interface SubjectCard {
  id: string; name: string; code: string
  totalHeld: number; totalAttended: number; totalAbsent: number
  percentage: number | null; requiredPercentage: number; safeLeaves: number
  state: State; explanation: string; examDate: string | null
}

interface DashboardData {
  overall: { totalHeld: number; totalAttended: number; totalAbsences: number; percentage: number | null; requiredPercentage: number; safeLeaves: number }
  subjects: SubjectCard[]
  attention: Array<{ id: string; name: string; code: string; percentage: number | null; state: State }>
  exams: Array<{ id: string; name: string; code: string; examDate: string; daysAway: number }>
  today: { date: string; counts: { scheduled: number; present: number; absent: number; cancelled: number; unmarked: number }; missingPeriods: number[]; holiday: { description: string } | null }
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [error, setError] = useState('')
  const tick = useRefresh()

  useEffect(() => {
    let alive = true
    api<DashboardData>('/dashboard').then((d) => { if (alive) setData(d) }).catch((e) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [tick])

  if (error) return <ErrorBanner message={error} />
  if (!data) return <Spinner />

  const { overall, subjects, today } = data
  const progress = overall.percentage === null ? 0 : Math.min(100, (overall.percentage / 75) * 100)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-widest text-accent">Overview</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Your attendance</h1>
          <p className="mt-1 text-sm muted">{formatDateKey(today.date)} · Asia/Kolkata</p>
        </div>
        <Link to="/daily" className="btn btn-primary text-sm">Mark today's classes</Link>
      </div>

      <Card className="relative overflow-hidden">
        <div className="absolute -right-10 -top-16 h-44 w-44 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm muted">Overall attendance</p>
            <p className="mt-1 text-5xl font-bold tracking-tight">{percentText(overall.percentage)}</p>
            <p className="mt-1 text-xs muted">Target {overall.requiredPercentage}%</p>
          </div>
          <div className="w-full max-w-[260px]">
            <div className="mb-2 flex justify-between text-xs muted"><span>Progress to target</span><span>{Math.round(progress)}%</span></div>
            <Progress value={progress} tone={overall.percentage !== null && overall.percentage < 75 ? 'bad' : 'good'} />
            <p className="mt-2 text-[11px] muted">
              {overall.percentage === null ? 'Add classes to see your percentage.' : overall.percentage >= 75 ? 'You are at or above the requirement.' : `${(75 - overall.percentage).toFixed(1)}% below the requirement.`}
            </p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Held" value={overall.totalHeld} />
          <Stat label="Attended" value={overall.totalAttended} />
          <Stat label="Absences" value={overall.totalAbsences} />
          <Stat label="Safe leaves" value={overall.safeLeaves} hint="Across subjects" />
        </div>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Today</h2>
          <Link to="/daily" className="text-xs font-semibold text-accent">Open day →</Link>
        </div>
        {today.holiday ? (
          <p className="rounded-xl border border-line bg-panel2 px-4 py-3 text-sm muted">Holiday today · {today.holiday.description}. No classes are scheduled.</p>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[['Scheduled', today.counts.scheduled], ['Present', today.counts.present], ['Absent', today.counts.absent], ['Cancelled', today.counts.cancelled]].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-line bg-panel2 py-2">
                  <p className="text-lg font-semibold">{value}</p><p className="text-[10px] uppercase tracking-wide muted">{label}</p>
                </div>
              ))}
            </div>
            {today.missingPeriods.length > 0 && (
              <p className="mt-3 text-sm text-warn">Unmarked periods: {today.missingPeriods.join(', ')}</p>
            )}
            {today.counts.scheduled === 0 && <p className="mt-3 text-sm muted">No timetable periods for today. Add your schedule to track this day.</p>}
          </>
        )}
      </Card>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Subjects</h2>
          <Link to="/subjects" className="text-xs font-semibold text-accent">Manage →</Link>
        </div>
        {subjects.length === 0 ? (
          <EmptyState title="No subjects yet" hint="Add your first subject, then set up your weekly timetable. No sample data is ever created for you." action={<Link to="/subjects" className="btn btn-primary text-sm">Add a subject</Link>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {subjects.map((s) => (
              <Link key={s.id} to={`/subjects/${s.id}`} className="card block transition-colors hover:border-slate-500">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="text-xs muted">{s.code} · need {s.requiredPercentage}%</p>
                  </div>
                  <StatusBadge state={s.state} />
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <p className="text-2xl font-bold">{percentText(s.percentage)}</p>
                  <p className="text-xs muted">{s.totalAttended}/{s.totalHeld} attended</p>
                </div>
                <div className="mt-2"><Progress value={s.percentage} required={s.requiredPercentage} tone={toneForState(s.state)} /></div>
                <p className="mt-3 text-xs muted">{s.explanation}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {(data.attention.length > 0 || data.exams.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-semibold">Needs attention</h2>
            {data.attention.length === 0 ? <p className="text-sm muted">Nothing critical right now.</p> : (
              <div className="space-y-2">
                {data.attention.map((s) => (
                  <Link key={s.id} to={`/subjects/${s.id}`} className="flex items-center justify-between rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                    <span className="truncate">{s.name} <span className="muted">· {s.code}</span></span>
                    <span className={s.state === 'Critical' ? 'text-bad' : 'text-warn'}>{percentText(s.percentage)}</span>
                  </Link>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <h2 className="mb-3 font-semibold">Upcoming exams</h2>
            {data.exams.length === 0 ? <p className="text-sm muted">No exam dates added yet.</p> : (
              <div className="space-y-2">
                {data.exams.map((e) => (
                  <div key={e.id} className="flex items-center justify-between rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                    <span className="truncate">{e.name}</span>
                    <span className="muted">{formatDateKey(e.examDate)} · {e.daysAway}d</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
