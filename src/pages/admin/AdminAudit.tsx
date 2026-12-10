import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { Card, ErrorBanner, Spinner } from '../../components/ui'

interface Event {
  id: string
  action: string
  created_at: string
  actor_name: string | null
  student_name: string | null
  details: Record<string, unknown>
}

const labels: Record<string, string> = {
  admin_marked: 'Attendance marked',
  admin_corrected: 'Roll number / record corrected',
  admin_viewed: 'Student history viewed',
  admin_exported: 'Data exported',
  admin_screentime_exported: 'Screen time exported',
}

export function AdminAudit() {
  const [events, setEvents] = useState<Event[]>([])
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    api<{ events: Event[] }>('/admin/audit')
      .then((r) => setEvents(r.events))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const shown = filter === 'all' ? events : events.filter((e) => e.action === filter)

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Admin</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Admin audit</h1>
        <p className="mt-1 text-sm muted">Every admin mark, correction, history view and export is recorded here.</p>
      </div>
      {error && <ErrorBanner message={error} />}

      <Card>
        <div className="flex flex-wrap gap-2">
          <select className="field w-auto" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All actions</option>
            <option value="admin_marked">Marks</option>
            <option value="admin_corrected">Corrections</option>
            <option value="admin_viewed">History views</option>
            <option value="admin_exported">Exports</option>
          </select>
          <a className="btn btn-ghost" href="/api/admin/export/attendance.csv" target="_blank" rel="noreferrer">Attendance CSV</a>
          <a className="btn btn-ghost" href="/api/admin/export/subjects.csv" target="_blank" rel="noreferrer">Subjects CSV</a>
          <a className="btn btn-ghost" href="/api/admin/screentime.csv" target="_blank" rel="noreferrer">Screen time CSV</a>
        </div>
      </Card>

      {loading ? <Spinner /> : shown.length === 0 ? (
        <Card><p className="py-8 text-center text-sm muted">No admin events yet.</p></Card>
      ) : (
        <Card>
          <div className="divide-y divide-line">
            {shown.map((e) => (
              <div key={e.id} className="py-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-medium">{labels[e.action] ?? e.action}</p>
                  <p className="text-[11px] muted">{new Date(e.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
                </div>
                <p className="mt-1 text-xs muted">{e.actor_name ?? 'Admin'} · {e.student_name ?? 'All students'} · {JSON.stringify(e.details)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
