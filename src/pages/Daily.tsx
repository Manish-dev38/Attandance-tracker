import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, del, post } from '../lib/api'
import { useRefresh } from '../lib/useRefresh'
import { addDaysToKey, formatDateKey, istDateKey } from '../../shared/time'
import type { DayOverview, Status, Subject } from '../lib/types'
import { Card, EmptyState, ErrorBanner, Modal, Spinner } from '../components/ui'

const STATUSES: Status[] = ['Present', 'Absent', 'Cancelled']
const statusStyle: Record<Status, string> = {
  Present: 'border-good/50 bg-good/15 text-good',
  Absent: 'border-bad/50 bg-bad/15 text-bad',
  Cancelled: 'border-warn/40 bg-warn/10 text-warn',
}

export function Daily() {
  const [date, setDate] = useState(istDateKey())
  const [day, setDay] = useState<DayOverview | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [created, setCreated] = useState<Array<{ date: string; periodNumber: number; subjectName: string }>>([])
  const [busy, setBusy] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ subjectId: '', periodNumber: 1, status: 'Present' as Status })
  const tick = useRefresh()

  const load = useCallback(async () => {
    setError('')
    try {
      const [d, s] = await Promise.all([
        api<DayOverview>(`/attendance/day?date=${date}`),
        api<{ subjects: Subject[] }>('/subjects'),
      ])
      setDay(d)
      setSubjects(s.subjects)
      if (!form.subjectId && s.subjects.length) setForm((f) => ({ ...f, subjectId: s.subjects[0].id }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load this day')
    }
  }, [date, form.subjectId])

  useEffect(() => { void load() }, [date, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  async function mark(periodNumber: number, status: Status, subjectId: string | null) {
    if (!subjectId) return
    setBusy(true)
    setNotice(''); setCreated([])
    try {
      await post('/attendance', { subjectId, attendanceDate: date, periodNumber, status })
      await load()
      setNotice(`Period ${periodNumber} marked ${status.toLowerCase()}.`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }

  async function closeDay() {
    setBusy(true)
    try {
      const result = await post<{ recordsCreated: number; createdRecords: Array<{ date: string; periodNumber: number; subjectName: string }> }>('/attendance/close-day', { attendanceDate: date })
      setNotice(`${result.recordsCreated} unmarked period(s) cancelled.`)
      setCreated(result.createdRecords)
      setCloseOpen(false)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not close the day') } finally { setBusy(false) }
  }

  async function addManual() {
    if (!form.subjectId) return
    setBusy(true)
    try {
      await post('/attendance', { subjectId: form.subjectId, attendanceDate: date, periodNumber: Number(form.periodNumber), status: form.status })
      setAddOpen(false)
      await load()
      setNotice('Attendance saved.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }

  async function remove(id: string) {
    if (!window.confirm('Delete this attendance record?')) return
    try { await del(`/attendance/${id}`); await load(); setNotice('Record deleted.') }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete') }
  }

  if (error && !day) return <ErrorBanner message={error} />

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-accent">Daily tracking</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Mark attendance</h1>
          <p className="mt-1 text-sm muted">A few taps per class. Corrections are always allowed.</p>
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost px-3" onClick={() => setDate(addDaysToKey(date, -1))} aria-label="Previous day">←</button>
          <input type="date" className="field w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn btn-ghost px-3" onClick={() => setDate(addDaysToKey(date, 1))} aria-label="Next day">→</button>
          <button className="btn btn-ghost text-xs" onClick={() => setDate(istDateKey())}>Today</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}
      {notice && (
        <div className="rounded-xl border border-good/30 bg-good/10 px-4 py-3 text-sm text-good">
          <p>{notice}</p>
          {created.map((r) => <p key={r.periodNumber} className="mt-1 text-xs">Period {r.periodNumber} · {r.subjectName} · {r.date} → Cancelled</p>)}
        </div>
      )}

      {!day ? <Spinner /> : (
        <>
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{formatDateKey(date)}</h2>
              <span className="text-xs muted">{day.counts.scheduled} scheduled</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[['Present', day.counts.present, 'text-good'], ['Absent', day.counts.absent, 'text-bad'], ['Cancelled', day.counts.cancelled, 'text-warn'], ['Unmarked', day.counts.unmarked, 'text-muted']].map(([label, value, color]) => (
                <div key={String(label)} className="rounded-xl border border-line bg-panel2 py-2">
                  <p className={`text-lg font-semibold ${color}`}>{value}</p>
                  <p className="text-[10px] uppercase tracking-wide muted">{label}</p>
                </div>
              ))}
            </div>
            {day.holiday && <p className="mt-3 rounded-xl border border-line bg-panel2 px-3 py-2 text-sm muted">Holiday · {day.holiday.description}. No classes were scheduled.</p>}
          </Card>

          {day.counts.scheduled === 0 && subjects.length === 0 ? (
            <EmptyState title="Nothing to mark yet" hint="Add subjects and then configure your weekly timetable. Your scheduled periods will appear here." action={<Link to="/timetable" className="btn btn-primary text-sm">Set up timetable</Link>} />
          ) : (
            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">Periods</h2>
                <button className="text-xs font-semibold text-accent" onClick={() => setAddOpen(true)}>+ Add manual entry</button>
              </div>
              {day.items.length === 0 ? (
                <p className="py-6 text-center text-sm muted">No classes scheduled for this weekday. Enjoy the day!</p>
              ) : (
                <div className="space-y-2">
                  {day.items.map((item) => (
                    <div key={item.periodNumber} className="rounded-xl border border-line bg-panel2 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-xs font-bold text-accent">{item.periodNumber}</span>
                            <p className="truncate text-sm font-semibold">{item.subjectName}</p>
                            {!item.scheduled && <span className="chip text-[10px]">Extra</span>}
                          </div>
                          <p className="mt-1 pl-9 text-[11px] muted">
                            {item.startTime ? `${item.startTime}${item.endTime ? ` – ${item.endTime}` : ''} · ` : ''}
                            {item.room ? `${item.room} · ` : ''}
                            {!item.isClass ? 'Non-class slot' : item.cancellationSource === 'Automatic' ? 'Auto-cancelled at 9 PM' : item.cancellationSource === 'Manual' ? 'Cancelled manually' : item.scheduled ? 'Scheduled' : 'Manual entry'}
                          </p>
                        </div>
                        {item.recordId && <button className="px-1 text-xs muted" onClick={() => remove(item.recordId!)} aria-label="Delete record">✕</button>}
                      </div>
                      {item.isClass ? (
                        <div className="mt-3 grid grid-cols-3 gap-1.5">
                          {STATUSES.map((status) => (
                            <button
                              key={status}
                              disabled={busy}
                              onClick={() => mark(item.periodNumber, status, item.subjectId)}
                              className={`rounded-lg border px-1 py-2 text-[11px] font-medium whitespace-nowrap ${item.status === status ? statusStyle[status] : 'border-line bg-panel text-muted'}`}
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 pl-9 text-[11px] muted">No attendance needed for this slot.</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {day.counts.unmarked > 0 && (
                <button className="btn btn-ghost mt-4 w-full" onClick={() => setCloseOpen(true)}>
                  Close this day ({day.counts.unmarked} unmarked)
                </button>
              )}
            </Card>
          )}
        </>
      )}

      <Modal open={closeOpen} onClose={() => setCloseOpen(false)} title="Close this day?">
        <p className="text-sm muted">The following scheduled periods have no Present or Absent entry. They will be marked Cancelled and will not affect your attendance percentage.</p>
        <div className="mt-3 space-y-2">
          {day?.items.filter((i) => i.scheduled && i.status === null).map((i) => (
            <div key={i.periodNumber} className="flex justify-between rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
              <span>Period {i.periodNumber}</span><span className="muted">{i.subjectName}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex gap-2">
          <button className="btn btn-ghost flex-1" onClick={() => setCloseOpen(false)}>Keep open</button>
          <button className="btn btn-primary flex-1" onClick={closeDay} disabled={busy}>{busy ? 'Closing…' : 'Confirm cancellation'}</button>
        </div>
      </Modal>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add attendance entry">
        <div className="space-y-3">
          <div><label className="label">Subject</label>
            <select className="field" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Period</label><input className="field" type="number" min={1} max={99} value={form.periodNumber} onChange={(e) => setForm({ ...form, periodNumber: Number(e.target.value) })} /></div>
            <div><label className="label">Status</label>
              <select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <p className="text-xs muted">Date: {formatDateKey(date)}. An existing record for this period will be updated.</p>
          <button className="btn btn-primary w-full" onClick={addManual} disabled={busy || !form.subjectId}>{busy ? 'Saving…' : 'Save entry'}</button>
        </div>
      </Modal>
    </div>
  )
}
