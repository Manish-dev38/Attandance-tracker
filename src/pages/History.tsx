import { useCallback, useEffect, useState } from 'react'
import { api, del, put } from '../lib/api'
import { formatDateKey } from '../../shared/time'
import type { AttendanceRecord, Status, Subject } from '../lib/types'
import { Card, ErrorBanner, Modal, Spinner } from '../components/ui'

interface HistoryData {
  rows: AttendanceRecord[]
  total: number
  page: number
  limit: number
}
interface Summary { date: string; present: number; absent: number; cancelled: number; total: number }

export function History() {
  const [filters, setFilters] = useState({ subjectId: '', status: '', from: '', to: '', q: '', page: 1 })
  const [data, setData] = useState<HistoryData | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [summaries, setSummaries] = useState<Summary[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<AttendanceRecord | null>(null)
  const [editStatus, setEditStatus] = useState<Status>('Present')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const params = new URLSearchParams({ page: String(filters.page), limit: '30' })
      Object.entries(filters).forEach(([k, v]) => { if (v && k !== 'page') params.set(k, String(v)) })
      const [result, subjectResult, summaryResult] = await Promise.all([
        api<HistoryData>(`/attendance/history?${params}`),
        api<{ subjects: Subject[] }>('/subjects'),
        api<{ summaries: Summary[] }>('/attendance/summaries'),
      ])
      setData(result); setSubjects(subjectResult.subjects); setSummaries(summaryResult.summaries)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load history') }
    finally { setBusy(false) }
  }, [filters])

  useEffect(() => { void load() }, [load])

  async function saveEdit() {
    if (!editing) return
    try { await put(`/attendance/${editing.id}`, { status: editStatus }); setEditing(null); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not update record') }
  }

  async function remove(record: AttendanceRecord) {
    if (!window.confirm('Delete this record permanently?')) return
    try { await del(`/attendance/${record.id}`); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete record') }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Records</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Attendance history</h1>
        <p className="mt-1 text-sm muted">Cancelled classes stay visible but never affect percentages.</p>
      </div>
      {error && <ErrorBanner message={error} />}

      <Card>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <select className="field" value={filters.subjectId} onChange={(e) => setFilters({ ...filters, subjectId: e.target.value, page: 1 })}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select className="field" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
            <option value="">All statuses</option>
            <option>Present</option><option>Absent</option><option>Cancelled</option>
          </select>
          <input className="field" type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value, page: 1 })} aria-label="From date" />
          <input className="field" type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value, page: 1 })} aria-label="To date" />
          <input className="field" placeholder="Search subject" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} />
        </div>
      </Card>

      {!data ? <Spinner /> : (
        <>
          <Card>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">{data.total} record{data.total === 1 ? '' : 's'}</h2>
              <div className="flex items-center gap-2 text-xs">
                <button className="btn btn-ghost px-2.5 py-1" disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>←</button>
                <span className="muted">{filters.page}/{pages}</span>
                <button className="btn btn-ghost px-2.5 py-1" disabled={filters.page >= pages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>→</button>
              </div>
            </div>
            {data.rows.length === 0 ? <p className="py-8 text-center text-sm muted">No records match these filters.</p> : (
              <div className="divide-y divide-line">
                {data.rows.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{r.subject_name} <span className="muted">· {r.subject_code}</span></p>
                      <p className="text-[11px] muted">{formatDateKey(r.attendance_date)} · Period {r.period_number}{r.cancellation_source ? ` · ${r.cancellation_source} cancellation` : ''}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`chip ${r.status === 'Present' ? 'border-good/40 text-good' : r.status === 'Absent' ? 'border-bad/40 text-bad' : 'border-warn/40 text-warn'}`}>{r.status}</span>
                      <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => { setEditing(r); setEditStatus(r.status) }}>Edit</button>
                      <button className="btn btn-danger px-2 py-1 text-xs" onClick={() => remove(r)}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {summaries.length > 0 && (
            <Card>
              <h2 className="mb-3 font-semibold">Daily summaries</h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {summaries.map((s) => (
                  <div key={s.date} className="rounded-xl border border-line bg-panel2 px-3 py-2 text-xs">
                    <p className="mb-1 text-sm font-medium">{formatDateKey(s.date)}</p>
                    <p className="muted">{s.present} present · {s.absent} absent · {s.cancelled} cancelled · {s.total} total</p>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit attendance">
        <div className="space-y-3">
          <p className="text-sm muted">{editing?.subject_name} · {editing && formatDateKey(editing.attendance_date)} · Period {editing?.period_number}</p>
          <div><label className="label">Status</label>
            <select className="field" value={editStatus} onChange={(e) => setEditStatus(e.target.value as Status)}>
              <option>Present</option><option>Absent</option><option>Cancelled</option>
            </select>
          </div>
          <p className="text-xs muted">Corrections are logged in the audit history.</p>
          <button className="btn btn-primary w-full" onClick={saveEdit}>Save correction</button>
        </div>
      </Modal>
    </div>
  )
}
