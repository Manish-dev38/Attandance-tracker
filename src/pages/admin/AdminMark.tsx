import { useEffect, useState } from 'react'
import { api, post } from '../../lib/api'
import { istDateKey } from '../../../shared/time'
import type { Status, Subject } from '../../lib/types'
import { Card, ErrorBanner } from '../../components/ui'

interface Planned {
  studentName: string
  rollNumber: string | null
  periodNumber: number
  subjectName: string
}
interface Preview {
  date: string
  status: Status
  subject: string
  codes: string[]
  planned: Planned[]
  conflicts: Planned & { status: Status }[]
  ambiguous: Array<{ code: string; students: Array<{ name: string; roll_number: string | null }> }>
  notFound: string[]
  notScheduled: Array<{ studentName: string; reason: string }>
}
interface Result {
  created: Planned[]
  skipped: Planned[]
  conflicts: unknown[]
  ambiguous: unknown[]
  notFound: string[]
  notScheduled: unknown[]
}

export function AdminMark() {
  const [mode, setMode] = useState<'bulk' | 'manual'>('bulk')
  const [date, setDate] = useState(istDateKey())
  const [status, setStatus] = useState<Status>('Present')
  const [subject, setSubject] = useState('all')
  const [subjects, setSubjects] = useState<Array<{ name: string; code: string }>>([])
  const [codes, setCodes] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [roll, setRoll] = useState('')
  const [student, setStudent] = useState<{ id: string; name: string; roll_number: string | null } | null>(null)
  const [studentSubjects, setStudentSubjects] = useState<Subject[]>([])
  const [manualSubject, setManualSubject] = useState('')
  const [period, setPeriod] = useState(1)

  useEffect(() => {
    api<{ subjects: Array<{ name: string; code: string }> }>('/admin/subjects')
      .then((r) => setSubjects(r.subjects))
      .catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    if (!roll.trim()) { setStudent(null); return }
    let alive = true
    api<{ student: typeof student }>(`/admin/resolve?roll=${encodeURIComponent(roll.trim())}`)
      .then((r) => {
        if (!alive) return
        setStudent(r.student)
        if (r.student) api<{ subjects: Subject[] }>(`/admin/students/${r.student.id}`).then((d) => {
          if (!alive) return
          setStudentSubjects(d.subjects)
          setManualSubject(d.subjects[0]?.id ?? '')
        }).catch(() => {})
      })
      .catch((e) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [roll])

  async function showPreview() {
    setError(''); setResult(null); setBusy(true)
    try {
      setPreview(await post<Preview>('/admin/mark/bulk/preview', { date, status, subject, codes }))
    } catch (e) { setError(e instanceof Error ? e.message : 'Preview failed') } finally { setBusy(false) }
  }

  async function apply() {
    setBusy(true)
    try {
      setResult(await post<Result>('/admin/mark/bulk/apply', { date, status, subject, codes }))
      setPreview(null)
    } catch (e) { setError(e instanceof Error ? e.message : 'Apply failed') } finally { setBusy(false) }
  }

  async function manualMark() {
    if (!student || !manualSubject) return
    setError(''); setBusy(true)
    try {
      const response = await post<{ status: string }>('/admin/mark/single', {
        studentId: student.id, subjectId: manualSubject, attendanceDate: date, periodNumber: Number(period), status,
      })
      if (response.status === 'conflict') setError('That date and period already has a record for this student.')
      else setResult({ created: [{ studentName: student.name, rollNumber: student.roll_number, periodNumber: Number(period), subjectName: studentSubjects.find((s) => s.id === manualSubject)?.name ?? '' }], skipped: [], conflicts: [], ambiguous: [], notFound: [], notScheduled: [] })
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not mark attendance') } finally { setBusy(false) }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Admin</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Mark attendance</h1>
        <p className="mt-1 text-sm muted">Changes are immediate on the server and appear on student apps after refresh.</p>
      </div>
      {error && <ErrorBanner message={error} />}

      <div className="flex gap-2">
        <button className={`btn ${mode === 'bulk' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('bulk')}>Bulk roll numbers</button>
        <button className={`btn ${mode === 'manual' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setMode('manual')}>Single student</button>
      </div>

      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className="label">Date</label><input className="field" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div><label className="label">Status</label>
            <select className="field" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
              <option>Present</option><option>Absent</option><option>Cancelled</option>
            </select>
          </div>
          {mode === 'bulk' && (
            <div><label className="label">Subject</label>
              <select className="field" value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="all">All scheduled subjects</option>
                {subjects.map((s) => <option key={`${s.code}-${s.name}`} value={s.name}>{s.name} ({s.code})</option>)}
              </select>
            </div>
          )}
        </div>
      </Card>

      {mode === 'bulk' ? (
        <>
          <Card>
            <label className="label">Roll numbers (last 3 digits, separated by commas, spaces or new lines)</label>
            <textarea className="field min-h-32" value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="041, 052\n103" />
            <p className="mt-2 text-xs muted">Up to 200 codes. Ambiguous or unknown codes are reported, never guessed.</p>
            <button className="btn btn-primary mt-3" disabled={busy || !codes.trim()} onClick={showPreview}>{busy ? 'Working…' : 'Preview'}</button>
          </Card>

          {preview && (
            <Card>
              <h2 className="mb-3 text-lg font-semibold">Confirm {preview.planned.length} mark(s)</h2>
              <p className="text-sm muted">{preview.date} · {preview.status} · {preview.subject === 'all' ? 'All scheduled subjects' : preview.subject}</p>
              <div className="mt-3 space-y-1">
                {preview.planned.map((p, i) => (
                  <div key={i} className="rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                    P{p.periodNumber} · {p.subjectName} · {p.studentName} ({p.rollNumber ?? '—'})
                  </div>
                ))}
              </div>
              {preview.conflicts.length > 0 && <p className="mt-3 text-sm text-warn">{preview.conflicts.length} conflict(s) will be skipped.</p>}
              {preview.ambiguous.length > 0 && <p className="mt-2 text-sm text-warn">Ambiguous codes: {preview.ambiguous.map((a) => a.code).join(', ')}</p>}
              {preview.notFound.length > 0 && <p className="mt-2 text-sm text-warn">Not found: {preview.notFound.join(', ')}</p>}
              {preview.notScheduled.length > 0 && <p className="mt-2 text-sm muted">Not scheduled: {preview.notScheduled.map((n) => n.studentName).join(', ')}</p>}
              <div className="mt-4 flex gap-2">
                <button className="btn btn-ghost flex-1" onClick={() => setPreview(null)}>Cancel</button>
                <button className="btn btn-primary flex-1" disabled={busy || preview.planned.length === 0} onClick={apply}>{busy ? 'Applying…' : 'Confirm and apply'}</button>
              </div>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <div className="space-y-3">
            <div><label className="label">Full roll number</label><input className="field" value={roll} onChange={(e) => setRoll(e.target.value)} placeholder="e.g. 2026CS041" /></div>
            {student && <p className="text-sm">Matched: <span className="font-semibold">{student.name}</span> ({student.roll_number})</p>}
            {roll.trim() && !student && <p className="text-sm text-warn">No student found for this roll number.</p>}
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Subject</label>
                <select className="field" value={manualSubject} onChange={(e) => setManualSubject(e.target.value)}>
                  {studentSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div><label className="label">Period</label><input className="field" type="number" min={1} max={99} value={period} onChange={(e) => setPeriod(Number(e.target.value))} /></div>
            </div>
            <button className="btn btn-primary w-full" disabled={busy || !student || !manualSubject} onClick={manualMark}>{busy ? 'Saving…' : 'Mark attendance'}</button>
          </div>
        </Card>
      )}

      {result && (
        <Card>
          <h2 className="mb-2 text-lg font-semibold">Result</h2>
          <p className="text-sm text-good">{result.created.length} record(s) created.</p>
          {result.created.map((c, i) => <p key={i} className="mt-1 text-xs muted">P{c.periodNumber} · {c.subjectName} · {c.studentName}</p>)}
          {(result.skipped.length > 0 || result.notFound.length > 0) && (
            <p className="mt-3 text-sm text-warn">Skipped: {result.skipped.length} conflict(s), {result.notFound.length} not found.</p>
          )}
        </Card>
      )}
    </div>
  )
}
