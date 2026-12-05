import { useCallback, useEffect, useState } from 'react'
import { api, del, post, put } from '../lib/api'
import { formatDateKey, WEEKDAYS } from '../../shared/time'
import type { Holiday, Subject, TimetableSlot } from '../lib/types'
import { Card, EmptyState, ErrorBanner, Modal, Spinner } from '../components/ui'
import { SubjectForm } from '../components/SubjectForm'

export function Timetable() {
  const [slots, setSlots] = useState<TimetableSlot[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [day, setDay] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [slotModal, setSlotModal] = useState<{ open: boolean; slot?: TimetableSlot | null }>({ open: false })
  const [subjectModal, setSubjectModal] = useState(false)
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayDescription, setHolidayDescription] = useState('')
  const [form, setForm] = useState({ weekday: 1, periodNumber: 1, subjectId: '', startTime: '', endTime: '', isActive: true })

  const load = useCallback(async () => {
    try {
      const [t, s, h] = await Promise.all([
        api<{ slots: TimetableSlot[] }>('/timetable'),
        api<{ subjects: Subject[] }>('/subjects'),
        api<{ holidays: Holiday[] }>('/holidays'),
      ])
      setSlots(t.slots); setSubjects(s.subjects); setHolidays(h.holidays)
      if (!form.subjectId && s.subjects.length) setForm((f) => ({ ...f, subjectId: s.subjects[0].id }))
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load timetable') }
    finally { setLoading(false) }
  }, [form.subjectId])

  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function openSlot(slot?: TimetableSlot | null) {
    setForm(slot ? {
      weekday: slot.weekday, periodNumber: slot.period_number, subjectId: slot.subject_id,
      startTime: slot.start_time ?? '', endTime: slot.end_time ?? '', isActive: slot.is_active,
    } : { weekday: day, periodNumber: 1, subjectId: subjects[0]?.id ?? '', startTime: '', endTime: '', isActive: true })
    setSlotModal({ open: true, slot })
  }

  async function saveSlot() {
    try {
      const payload = {
        weekday: Number(form.weekday), periodNumber: Number(form.periodNumber), subjectId: form.subjectId,
        startTime: form.startTime || null, endTime: form.endTime || null, isActive: form.isActive,
      }
      if (slotModal.slot) await put(`/timetable/${slotModal.slot.id}`, payload)
      else await post('/timetable', payload)
      setSlotModal({ open: false }); await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save period') }
  }

  async function removeSlot(id: string) {
    if (!window.confirm('Remove this period from your timetable?')) return
    try { await del(`/timetable/${id}`); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not remove period') }
  }

  async function addHoliday() {
    if (!holidayDate) return
    try { await post('/holidays', { holidayDate, description: holidayDescription }); setHolidayDate(''); setHolidayDescription(''); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not add holiday') }
  }

  if (loading) return <Spinner />
  const daySlots = slots.filter((s) => s.weekday === day).sort((a, b) => a.period_number - b.period_number)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-accent">Schedule</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Timetable</h1>
          <p className="mt-1 text-sm muted">The 9 PM job uses these periods to know which classes to cancel.</p>
        </div>
        <button className="btn btn-primary text-sm" onClick={() => openSlot(null)} disabled={subjects.length === 0}>+ Add period</button>
      </div>
      {error && <ErrorBanner message={error} />}

      {subjects.length === 0 && (
        <EmptyState title="Add a subject first" hint="Timetable periods must belong to one of your subjects." action={<button className="btn btn-primary text-sm" onClick={() => setSubjectModal(true)}>Add subject</button>} />
      )}

      <div className="hide-scrollbar flex gap-2 overflow-x-auto pb-1">
        {WEEKDAYS.map((name, i) => (
          <button key={name} onClick={() => setDay(i + 1)} className={`shrink-0 rounded-xl border px-4 py-2 text-sm ${day === i + 1 ? 'border-accent bg-accent/10 text-accent' : 'border-line bg-panel text-muted'}`}>
            {name.slice(0, 3)}
          </button>
        ))}
      </div>

      <Card>
        <h2 className="mb-3 font-semibold">{WEEKDAYS[day - 1]}</h2>
        {daySlots.length === 0 ? (
          <p className="py-6 text-center text-sm muted">No periods configured for {WEEKDAYS[day - 1]}.</p>
        ) : (
          <div className="space-y-2">
            {daySlots.map((s) => (
              <div key={s.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2.5 ${s.is_active ? '' : 'opacity-50'}`}>
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/15 text-xs font-bold text-accent">{s.period_number}</span>
                  <div>
                    <p className="text-sm font-semibold">{s.subject_name} <span className="muted">· {s.subject_code}</span></p>
                    <p className="text-[11px] muted">{s.start_time ? `${s.start_time}${s.end_time ? ` – ${s.end_time}` : ''}` : 'No time set'}{s.is_active ? '' : ' · Inactive'}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-ghost px-2.5 py-1.5 text-xs" onClick={() => openSlot(s)}>Edit</button>
                  <button className="btn btn-danger px-2.5 py-1.5 text-xs" onClick={() => removeSlot(s.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Holidays</h2>
        <div className="flex flex-wrap gap-2">
          <input type="date" className="field w-auto" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} />
          <input className="field min-w-[180px] flex-1" placeholder="Description (optional)" value={holidayDescription} onChange={(e) => setHolidayDescription(e.target.value)} />
          <button className="btn btn-ghost" onClick={addHoliday}>Add holiday</button>
        </div>
        <p className="mt-2 text-xs muted">Holidays are never treated as scheduled classes and are ignored by the cancellation job.</p>
        {holidays.length > 0 && (
          <div className="mt-3 space-y-2">
            {holidays.map((h) => (
              <div key={h.id} className="flex items-center justify-between rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                <span>{formatDateKey(h.holiday_date)} <span className="muted">· {h.description || 'Holiday'}</span></span>
                <button className="text-xs muted" onClick={async () => { await del(`/holidays/${h.id}`); await load() }}>✕</button>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal open={slotModal.open} onClose={() => setSlotModal({ open: false })} title={slotModal.slot ? 'Edit period' : 'Add period'}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Day</label><select className="field" value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>{WEEKDAYS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select></div>
            <div><label className="label">Period</label><input className="field" type="number" min={1} max={99} value={form.periodNumber} onChange={(e) => setForm({ ...form, periodNumber: Number(e.target.value) })} /></div>
          </div>
          <div><label className="label">Subject</label><select className="field" value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })}>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Start time</label><input className="field" type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></div>
            <div><label className="label">End time</label><input className="field" type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active period</label>
          <button className="btn btn-primary w-full" onClick={saveSlot}>Save period</button>
        </div>
      </Modal>
      <Modal open={subjectModal} onClose={() => setSubjectModal(false)} title="Add subject">
        <SubjectForm onCancel={() => setSubjectModal(false)} onDone={async () => { setSubjectModal(false); await load() }} />
      </Modal>
    </div>
  )
}
