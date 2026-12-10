import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../lib/api'
import { Card, ErrorBanner, Spinner, percentText } from '../../components/ui'

interface Student {
  id: string
  name: string
  email: string
  roll_number: string | null
  totalHeld: number
  totalAttended: number
  totalAbsences: number
  percentage: number | null
  safeLeaves: number
  subjectCount: number
}

export function AdminOverview() {
  const [students, setStudents] = useState<Student[]>([])
  const [screenTime, setScreenTime] = useState<Record<string, { minutes: number; shared: boolean }>>({})
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'percentage' | 'roll'>('percentage')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    Promise.all([
      api<{ students: Student[] }>(`/admin/students?q=${encodeURIComponent(query)}`),
      api<{ students: Array<{ userId: string; todayMinutes: number; shared: boolean }> }>('/admin/screentime'),
    ])
      .then(([studentResult, timeResult]) => {
        if (!alive) return
        setStudents(studentResult.students)
        setScreenTime(Object.fromEntries(timeResult.students.map((s) => [s.userId, { minutes: s.todayMinutes, shared: s.shared }])))
      })
      .catch((e) => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [query])

  const sorted = [...students].sort((a, b) =>
    sort === 'roll'
      ? (a.roll_number ?? '~').localeCompare(b.roll_number ?? '~')
      : (a.percentage ?? -1) - (b.percentage ?? -1),
  )

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Admin</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">All students</h1>
        <p className="mt-1 text-sm muted">Attendance across every registered student. Open a student to review their history.</p>
      </div>
      {error && <ErrorBanner message={error} />}

      <Card>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1" placeholder="Search by name, email or roll number" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select className="field w-auto" value={sort} onChange={(e) => setSort(e.target.value as 'percentage' | 'roll')}>
            <option value="percentage">Lowest percentage first</option>
            <option value="roll">Roll number</option>
          </select>
          <Link to="/admin/mark" className="btn btn-primary text-sm">Mark attendance</Link>
        </div>
      </Card>

      {loading ? <Spinner /> : sorted.length === 0 ? (
        <Card><p className="py-8 text-center text-sm muted">No students match this search.</p></Card>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((s) => (
            <Link key={s.id} to={`/admin/students/${s.id}`} className="card block transition-colors hover:border-slate-500">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="text-xs muted">{s.roll_number ?? 'No roll number'} · {s.subjectCount} subjects</p>
                </div>
                <p className={`text-xl font-bold ${s.percentage !== null && s.percentage < 75 ? 'text-bad' : ''}`}>{percentText(s.percentage)}</p>
              </div>
              <div className="mt-3 flex justify-between text-xs muted">
                <span>{s.totalAttended}/{s.totalHeld} attended</span>
                <span>{s.safeLeaves} safe leaves</span>
              </div>
              <div className="mt-1 text-xs muted">
                Screen time today: {screenTime[s.id]?.shared ? `${Math.floor((screenTime[s.id].minutes ?? 0) / 60)}h ${(screenTime[s.id].minutes ?? 0) % 60}m` : 'Not shared'}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
