import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, del } from '../lib/api'
import { formatDateKey } from '../../shared/time'
import type { AttendanceRecord, Subject } from '../lib/types'
import { Card, ErrorBanner, Modal, Progress, Spinner, Stat, StatusBadge, percentText, toneForState } from '../components/ui'
import { SubjectForm } from '../components/SubjectForm'

interface Detail { subject: Subject; records: AttendanceRecord[] }

export function SubjectDetail() {
  const { id } = useParams()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    try { setDetail(await api<Detail>(`/subjects/${id}`)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load subject') }
  }, [id])

  useEffect(() => { void load() }, [load])

  if (error && !detail) return <ErrorBanner message={error} />
  if (!detail) return <Spinner />
  const { subject, records } = detail
  const c = subject.calculation

  async function remove(recordId: string) {
    if (!window.confirm('Delete this attendance record?')) return
    try { await del(`/attendance/${recordId}`); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete') }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/subjects" className="text-xs text-accent">← Subjects</Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">{subject.name}</h1>
          <p className="text-sm muted">{subject.code} · required {subject.required_percentage}%</p>
        </div>
        <button className="btn btn-ghost text-sm" onClick={() => setEditing(true)}>Edit subject</button>
      </div>
      {error && <ErrorBanner message={error} />}

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm muted">Current attendance</p><p className="text-4xl font-bold">{percentText(c.percentage)}</p></div>
          <StatusBadge state={c.state} />
        </div>
        <div className="mt-3"><Progress value={c.percentage} required={c.requiredPercentage} tone={toneForState(c.state)} /></div>
        <p className="mt-3 text-sm muted">{c.explanation}</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Held" value={c.totalHeld} />
          <Stat label="Attended" value={c.totalAttended} />
          <Stat label="Missed" value={c.totalAbsent} />
          <Stat label="Safe leaves" value={c.safeLeaves} />
        </div>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Safe leave calculator</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Stat label="Max future absences" value={c.maximumFutureAbsences} hint={`${subject.remaining_classes} classes remain`} />
          <Stat label="Consecutive classes to attend to recover" value={c.recoveryClasses === null ? 'Not possible' : `${c.recoveryClasses} class(es)`} />
          <Stat label="If you miss one more class" value={percentText(c.percentageIfMissOneClass)} />
          <Stat label="If you attend all remaining" value={percentText(c.percentageIfAttendAll)} />
        </div>
        {!c.canReachTarget && (
          <p className="mt-3 rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">Even with perfect attendance for every remaining class, you cannot reach {c.requiredPercentage}%. Speak to your college about the shortfall.</p>
        )}
        <p className="mt-3 text-xs muted">Calculation: held = past held + Present + Absent. Attended = past attended + Present. Cancelled classes never count. Remaining classes and this subject's own requirement are included.</p>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Recent records</h2>
        {records.length === 0 ? <p className="text-sm muted">No attendance recorded for this subject yet.</p> : (
          <div className="divide-y divide-line">
            {records.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="truncate">{formatDateKey(r.attendance_date)} · Period {r.period_number}</p>
                  <p className="text-[11px] muted">{r.cancellation_source ? `${r.cancellation_source} cancellation` : 'Recorded manually'}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`chip ${r.status === 'Present' ? 'border-good/40 text-good' : r.status === 'Absent' ? 'border-bad/40 text-bad' : 'border-warn/40 text-warn'}`}>{r.status}</span>
                  <button className="text-xs muted" onClick={() => remove(r.id)}>✕</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit subject">
        <SubjectForm subject={subject} onCancel={() => setEditing(false)} onDone={async () => { setEditing(false); await load() }} />
      </Modal>
    </div>
  )
}
