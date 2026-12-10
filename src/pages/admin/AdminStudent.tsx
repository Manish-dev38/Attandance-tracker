import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, put } from '../../lib/api'
import { formatDateKey } from '../../../shared/time'
import type { AttendanceRecord, Subject } from '../../lib/types'
import { Card, ErrorBanner, Progress, Spinner, StatusBadge, percentText, toneForState } from '../../components/ui'

interface Detail {
  student: { id: string; name: string; email: string; roll_number: string | null }
  subjects: Subject[]
  records: AttendanceRecord[]
  summaries: Array<{ date: string; present: number; absent: number; cancelled: number; total: number }>
}

export function AdminStudent() {
  const { id } = useParams()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  const [roll, setRoll] = useState('')
  const [notice, setNotice] = useState('')
  const [screenTime, setScreenTime] = useState<{ shared: boolean; days: Array<{ date: string; minutes: number }> } | null>(null)

  const load = useCallback(async () => {
    try {
      const [data, time] = await Promise.all([
        api<Detail>(`/admin/students/${id}`),
        api<{ shared: boolean; days: Array<{ date: string; minutes: number }> }>(`/admin/screentime/${id}`),
      ])
      setDetail(data)
      setScreenTime(time)
      setRoll(data.student.roll_number ?? '')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load student') }
  }, [id])

  useEffect(() => { void load() }, [load])

  async function saveRoll() {
    try {
      await put(`/admin/students/${id}/roll-number`, { rollNumber: roll || null })
      setNotice('Roll number saved.')
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save roll number') }
  }

  if (error && !detail) return <ErrorBanner message={error} />
  if (!detail) return <Spinner />

  return (
    <div className="space-y-5">
      <div>
        <Link to="/admin" className="text-xs text-accent">← All students</Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">{detail.student.name}</h1>
        <p className="text-sm muted">{detail.student.email}</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="text-sm text-good">{notice}</p>}

      <Card>
        <h2 className="mb-3 font-semibold">Roll number</h2>
        <div className="flex flex-wrap gap-2">
          <input className="field flex-1" value={roll} onChange={(e) => setRoll(e.target.value)} placeholder="Full roll number" />
          <button className="btn btn-ghost" onClick={saveRoll}>Save</button>
        </div>
        <p className="mt-2 text-xs muted">Bulk marking uses the last three digits. Opening this page is logged.</p>
      </Card>

      <section>
        <h2 className="mb-3 font-semibold">Subjects</h2>
        {detail.subjects.length === 0 ? <p className="text-sm muted">No subjects yet.</p> : (
          <div className="grid gap-2 sm:grid-cols-2">
            {detail.subjects.map((s) => (
              <Card key={s.id}>
                <div className="flex justify-between gap-2">
                  <p className="truncate font-semibold">{s.name} <span className="muted">· {s.code}</span></p>
                  <StatusBadge state={s.calculation.state} />
                </div>
                <p className="mt-2 text-2xl font-bold">{percentText(s.calculation.percentage)}</p>
                <div className="mt-2"><Progress value={s.calculation.percentage} required={Number(s.required_percentage)} tone={toneForState(s.calculation.state)} /></div>
                <p className="mt-2 text-xs muted">{s.calculation.totalAttended}/{s.calculation.totalHeld} attended · {s.calculation.safeLeaves} safe leaves · need {s.required_percentage}%</p>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Card>
        <h2 className="mb-3 font-semibold">Screen time</h2>
        {!screenTime?.shared ? <p className="text-sm muted">Not shared.</p> : (
          <div className="divide-y divide-line">
            {screenTime.days.map((day) => (
              <div key={day.date} className="flex justify-between py-2 text-sm">
                <span>{formatDateKey(day.date)}</span>
                <span className="muted">{Math.floor(day.minutes / 60)}h {day.minutes % 60}m</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Attendance history</h2>
        {detail.records.length === 0 ? <p className="text-sm muted">No records yet.</p> : (
          <div className="divide-y divide-line">
            {detail.records.map((r) => (
              <div key={r.id} className="flex justify-between gap-2 py-2 text-sm">
                <span className="truncate">{formatDateKey(r.attendance_date)} · P{r.period_number} · {r.subject_name}</span>
                <span className="muted">{r.status}{r.recorded_by_admin ? ' · admin' : r.cancellation_source ? ` · ${r.cancellation_source}` : ''}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {detail.summaries.length > 0 && (
        <Card>
          <h2 className="mb-3 font-semibold">Daily summaries</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {detail.summaries.map((s) => (
              <div key={s.date} className="rounded-xl border border-line bg-panel2 px-3 py-2 text-xs">
                <p className="mb-1 text-sm font-medium">{formatDateKey(s.date)}</p>
                <p className="muted">{s.present} present · {s.absent} absent · {s.cancelled} cancelled</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
