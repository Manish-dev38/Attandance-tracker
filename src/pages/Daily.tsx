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

const DATE_KEY = 'attendwise.day.date'
const SCROLL_KEY = 'attendwise.day.scroll'

function withStatus(day: DayOverview, periodNumber: number, status: Status): DayOverview {
  const items = day.items.map((item) =>
    item.periodNumber === periodNumber
      ? { ...item, status, cancellationSource: null, recordId: item.recordId ?? `pending-${periodNumber}` }
      : item,
  )
  const present = items.filter((i) => i.status === 'Present').length
  const absent = items.filter((i) => i.status === 'Absent').length
  const cancelled = items.filter((i) => i.status === 'Cancelled').length
  const unmarked = items.filter((i) => i.scheduled && i.status === null).length
  return {
    ...day,
    items,
    counts: { ...day.counts, present, absent, cancelled, unmarked, recorded: present + absent + cancelled },
    missingPeriods: items.filter((i) => i.scheduled && i.status === null).map((i) => i.periodNumber),
  }
}

export function Daily() {
  const [date, setDate] = useState(() => localStorage.getItem(DATE_KEY) || istDateKey())
  const [day, setDay] = useState<DayOverview | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [created, setCreated] = useState<Array<{ date: string; periodNumber: number; subjectName: string }>>([])
  const [busy, setBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ subjectId: '', periodNumber: 1, status: 'Present' as Status })
  const tick = useRefresh()

  useEffect(() => { localStorage.setItem(DATE_KEY, date) }, [date])

  useEffect(() => {
    let alive = true
    api<{ subjects: Subject[] }>('/subjects')
      .then((r) => {
        if (!alive) return
        setSubjects(r.subjects)
        setForm((f) => f.subjectId ? f : { ...f, subjectId: r.subjects[0]?.id ?? '' })
      })
      .catch((e) => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [])

  const load = useCallback(async () => {
    setRefreshing(true)
    try {
      setDay(await api<DayOverview>(`/attendance/day?date=${date}`))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load this day')
    } finally { setRefreshing(false) }
  }, [date])

  useEffect(() => { void load() }, [date, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!day || day.date !== date) return
    const saved = Number(localStorage.getItem(SCROLL_KEY) ?? 0)
    if (saved > 0) requestAnimationFrame(() => window.scrollTo(0, saved))
  }, [date, day?.date]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onScroll = () => localStorage.setItem(SCROLL_KEY, String(window.scrollY))
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  async function mark(periodNumber: number, status: Status, subjectId: string | null) {
    if (!subjectId) return
    const snapshot = day
    setDay((current) => current ? withStatus(current, periodNumber, status) : current)
    setNotice(''); setCreated([])
    try {
      await post('/attendance', { subjectId, attendanceDate: date, periodNumber, status })
      setNotice(`Period ${periodNumber} marked ${status.toLowerCase()}.`)
    } catch (e) {
      setDay(snapshot)
      setError(e instanceof Error ? e.message : 'Could not save')
    }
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
          <button className="btn btn-ghost px-3" onClick={() => void load()} aria-label="Refresh day" disabled={refreshing}>↻</button>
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
          {refreshing && <p className="text-center text-[11px] muted">Updating…</p>}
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
