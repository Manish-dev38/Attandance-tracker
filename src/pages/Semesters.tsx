import { useCallback, useEffect, useState } from 'react'
import { api, del, post, put } from '../lib/api'
import { parseTimetablePaste } from '../../shared/timetable-paste'
import { formatDateKey, WEEKDAYS } from '../../shared/time'
import type { Subject } from '../lib/types'
import { Card, EmptyState, ErrorBanner, Modal, Spinner } from '../components/ui'

interface Semester {
  id: string
  name: string
  start_date: string
  end_date: string
  is_active: boolean
  default_room: string | null
  slots: number
  subjects: number
}
interface Period {
  id: string
  period_number: number
  start_time: string | null
  end_time: string | null
  is_break: boolean
  label: string | null
}
interface Slot {
  id: string
  weekday: number
  period_number: number
  subject_id: string | null
  subject_name: string | null
  start_time: string | null
  end_time: string | null
  is_class: boolean
  block_label: string | null
  room: string | null
}
interface Detail {
  semester: Semester
  periods: Period[]
  slots: Slot[]
  holidays: Array<{ id: string; holiday_date: string; description: string }>
}

const SAMPLE_PASTE = `MON 1=CN 2=DevOps 3=DAA 4=PPL 5-7="CN LAB(324)"
TUE 1=CG 2=IPR 3=DAA 4=DevOps 5=CN 6=CG 7=PPL
WED 1=DAA 2=CN 3=CG 4=DevOps 5-7="DevOps Lab(124)"
THU 1-4="ACS LAB" 5=IPR 6=PPL 7=SPORTS
FRI 1=DevOps 2=CG 3=IPR 4=LIB! 5=PPL 6=DAA 7=CG
SAT 1=PPL 2=CN 3-4="Flutter LAB(124)" 5=DevOps 6=DAA 7=LIB!`

export function Semesters() {
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [newSemester, setNewSemester] = useState({ name: '', startDate: '', endDate: '', defaultRoom: '', isActive: true })
  const [paste, setPaste] = useState(SAMPLE_PASTE)
  const [day, setDay] = useState(1)
  const [editing, setEditing] = useState<{ open: boolean; slot?: Slot | null }>({ open: false })
  const [slotForm, setSlotForm] = useState({ periodNumber: 1, subjectId: '', isClass: true, blockLabel: '', room: '' })
  const [periods, setPeriods] = useState<Period[]>([])

  const loadList = useCallback(async () => {
    try { setSemesters((await api<{ semesters: Semester[] }>('/semesters')).semesters) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load semesters') }
    finally { setLoading(false) }
  }, [])

  const loadDetail = useCallback(async (id: string) => {
    try {
      const [d, s] = await Promise.all([
        api<Detail>(`/semesters/${id}`),
        api<{ subjects: Subject[] }>(`/subjects?semesterId=${id}`),
      ])
      setDetail(d); setPeriods(d.periods); setSubjects(s.subjects)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load semester') }
  }, [])

  useEffect(() => { void loadList() }, [loadList])
  useEffect(() => {
    if (!semesters.length) return
    const target = selectedId ?? semesters.find((s) => s.is_active)?.id ?? semesters[0].id
    if (target !== detail?.semester.id) void loadDetail(target)
  }, [semesters, selectedId, detail?.semester.id, loadDetail])

  async function createSemester() {
    try {
      const result = await post<{ semester: Semester }>('/semesters', {
        ...newSemester,
        defaultRoom: newSemester.defaultRoom || null,
      })
      setCreateOpen(false)
      setNewSemester({ name: '', startDate: '', endDate: '', defaultRoom: '', isActive: true })
      setSelectedId(result.semester.id)
      await loadList()
      await loadDetail(result.semester.id)
      setNotice('Semester created. Add its timetable below.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create semester') }
  }

  async function activate(id: string) {
    try { await post(`/semesters/${id}/activate`, {}); setSelectedId(id); await loadList(); await loadDetail(id); setNotice('Semester is now active.') }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not activate') }
  }

  async function savePeriods() {
    if (!detail) return
    try {
      await put(`/semesters/${selectedId ?? detail.semester.id}/periods`, {
        periods: periods.map((p) => ({
          periodNumber: p.period_number,
          startTime: p.start_time,
          endTime: p.end_time,
          isBreak: p.is_break,
          label: p.label,
        })),
      })
      await loadDetail(detail.semester.id)
      setNotice('Period times saved.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save times') }
  }

  async function savePaste() {
    if (!detail) return
    try {
      const result = await post<{ created: unknown[] }>(`/semesters/${selectedId ?? detail.semester.id}/timetable/paste`, { text: paste })
      await loadDetail(detail.semester.id)
      await loadList()
      setNotice(`Timetable saved: ${result.created.length} period(s).`)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save timetable') }
  }

  function openSlot(slot?: Slot | null) {
    setSlotForm(slot ? {
      periodNumber: slot.period_number,
      subjectId: slot.subject_id ?? '',
      isClass: slot.is_class,
      blockLabel: slot.block_label ?? '',
      room: slot.room ?? '',
    } : { periodNumber: 1, subjectId: subjects[0]?.id ?? '', isClass: true, blockLabel: '', room: '' })
    setEditing({ open: true, slot })
  }

  async function saveSlot() {
    if (!detail) return
    try {
      const body = {
        weekday: day,
        periodNumber: Number(slotForm.periodNumber),
        subjectId: slotForm.isClass ? slotForm.subjectId || null : null,
        isClass: slotForm.isClass,
        blockLabel: slotForm.blockLabel || null,
        room: slotForm.room || null,
      }
      if (editing.slot) await put(`/timetable/${editing.slot.id}`, body)
      else await post('/timetable', body)
      setEditing({ open: false })
      await loadDetail(detail.semester.id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save slot') }
  }

  async function removeSlot(id: string) {
    if (!detail || !window.confirm('Remove this period?')) return
    try { await del(`/timetable/${id}`); await loadDetail(detail.semester.id) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not remove slot') }
  }

  let parsed: ReturnType<typeof parseTimetablePaste> = []
  try { parsed = parseTimetablePaste(paste) } catch { parsed = [] }
  const daySlots = detail?.slots.filter((s) => s.weekday === day).sort((a, b) => a.period_number - b.period_number) ?? []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-accent">Schedule</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Semesters</h1>
          <p className="mt-1 text-sm muted">A new term gets its own timetable. Old semesters stay in history.</p>
        </div>
        <button className="btn btn-primary text-sm" onClick={() => setCreateOpen(true)}>+ New semester</button>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="text-sm text-good">{notice}</p>}

      {loading ? <Spinner /> : semesters.length === 0 ? (
        <EmptyState title="No semesters yet" hint="Create one to start building a timetable." action={<button className="btn btn-primary" onClick={() => setCreateOpen(true)}>Create semester</button>} />
      ) : (
        <Card>
          <div className="space-y-2">
            {semesters.map((s) => (
              <div key={s.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${s.is_active ? 'border-accent bg-accent/10' : 'border-line bg-panel2'}`}>
                <button className="min-w-0 text-left" onClick={() => { setSelectedId(s.id); void loadDetail(s.id) }}>
                  <p className="truncate font-semibold">{s.name} {s.is_active && <span className="chip ml-2 border-accent/40 text-accent">Active</span>}</p>
                  <p className="text-xs muted">{formatDateKey(s.start_date)} – {formatDateKey(s.end_date)} · {s.slots} periods · {s.subjects} subjects</p>
                </button>
                {!s.is_active && <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => activate(s.id)}>Set active</button>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {detail && (
        <>
          <Card>
            <h2 className="font-semibold">Period times</h2>
            <p className="mt-1 text-xs muted">Period 0 is a break and is never treated as a class.</p>
            <div className="mt-3 space-y-2">
              {periods.map((p, i) => (
                <div key={p.id} className="grid grid-cols-[3rem_1fr_1fr_1fr] items-center gap-2">
                  <span className="text-xs muted">{p.is_break ? 'Break' : `P${p.period_number}`}</span>
                  <input type="time" className="field" value={p.start_time ?? ''} onChange={(e) => setPeriods(periods.map((x, j) => j === i ? { ...x, start_time: e.target.value || null } : x))} />
                  <input type="time" className="field" value={p.end_time ?? ''} onChange={(e) => setPeriods(periods.map((x, j) => j === i ? { ...x, end_time: e.target.value || null } : x))} />
                  <input className="field" value={p.label ?? ''} placeholder="Label" onChange={(e) => setPeriods(periods.map((x, j) => j === i ? { ...x, label: e.target.value || null } : x))} />
                </div>
              ))}
            </div>
            <button className="btn btn-ghost mt-3" onClick={savePeriods}>Save period times</button>
          </Card>

          <Card>
            <h2 className="font-semibold">Paste a timetable</h2>
            <p className="mt-1 text-xs muted">One line per day: <code>MON 1=CN 5-7=&quot;CN LAB(324)&quot; 4=LIB!</code>. Add ! for non-class slots.</p>
            <textarea className="field mt-3 min-h-44 font-mono text-xs" value={paste} onChange={(e) => setPaste(e.target.value)} />
            <p className="mt-2 text-xs muted">Preview: {parsed.length} period(s) across {new Set(parsed.map((p) => p.weekday)).size} day(s).</p>
            <button className="btn btn-primary mt-2" onClick={savePaste}>Save timetable</button>
          </Card>

          <Card>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">Weekly grid</h2>
              <button className="btn btn-ghost text-xs" onClick={() => openSlot(null)}>+ Add period</button>
            </div>
            <div className="hide-scrollbar flex gap-2 overflow-x-auto pb-2">
              {WEEKDAYS.map((name, i) => (
                <button key={name} onClick={() => setDay(i + 1)} className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs ${day === i + 1 ? 'border-accent bg-accent/10 text-accent' : 'border-line bg-panel2 muted'}`}>{name.slice(0, 3)}</button>
              ))}
            </div>
            <div className="mt-3 space-y-2">
              {daySlots.length === 0 ? <p className="py-5 text-center text-sm muted">No periods for this day.</p> : daySlots.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium">P{s.period_number} · {s.subject_name ?? s.block_label ?? s.subject_id ?? 'Slot'}</p>
                    <p className="text-[11px] muted">{s.start_time ?? '—'}{s.end_time ? ` – ${s.end_time}` : ''}{s.room ? ` · ${s.room}` : ''}{!s.is_class ? ' · Non-class' : ''}{s.block_label ? ` · ${s.block_label}` : ''}</p>
                  </div>
                  <div className="flex gap-2">
                    <button className="btn btn-ghost px-2 py-1 text-xs" onClick={() => openSlot(s)}>Edit</button>
                    <button className="btn btn-danger px-2 py-1 text-xs" onClick={() => removeSlot(s.id)}>Delete</button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="New semester">
        <div className="space-y-3">
          <div><label className="label">Name</label><input className="field" value={newSemester.name} onChange={(e) => setNewSemester({ ...newSemester, name: e.target.value })} placeholder="6th Semester 2026-27" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Start date</label><input className="field" type="date" value={newSemester.startDate} onChange={(e) => setNewSemester({ ...newSemester, startDate: e.target.value })} /></div>
            <div><label className="label">End date</label><input className="field" type="date" value={newSemester.endDate} onChange={(e) => setNewSemester({ ...newSemester, endDate: e.target.value })} /></div>
          </div>
          <div><label className="label">Default room</label><input className="field" value={newSemester.defaultRoom} onChange={(e) => setNewSemester({ ...newSemester, defaultRoom: e.target.value })} placeholder="306" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newSemester.isActive} onChange={(e) => setNewSemester({ ...newSemester, isActive: e.target.checked })} /> Make this the active semester</label>
          <button className="btn btn-primary w-full" onClick={createSemester} disabled={!newSemester.name || !newSemester.startDate || !newSemester.endDate}>Create</button>
        </div>
      </Modal>

      <Modal open={editing.open} onClose={() => setEditing({ open: false })} title={editing.slot ? 'Edit period' : 'Add period'}>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Period</label><input className="field" type="number" min={1} max={99} value={slotForm.periodNumber} onChange={(e) => setSlotForm({ ...slotForm, periodNumber: Number(e.target.value) })} /></div>
            <div><label className="label">Room</label><input className="field" value={slotForm.room} onChange={(e) => setSlotForm({ ...slotForm, room: e.target.value })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={slotForm.isClass} onChange={(e) => setSlotForm({ ...slotForm, isClass: e.target.checked, subjectId: e.target.checked ? (subjects[0]?.id ?? '') : '' })} /> Counts as a class</label>
          {slotForm.isClass && (
            <div><label className="label">Subject</label>
              <select className="field" value={slotForm.subjectId} onChange={(e) => setSlotForm({ ...slotForm, subjectId: e.target.value })}>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
              </select>
            </div>
          )}
          <div><label className="label">Lab block label</label><input className="field" value={slotForm.blockLabel} onChange={(e) => setSlotForm({ ...slotForm, blockLabel: e.target.value })} placeholder="CN LAB" /></div>
          <button className="btn btn-primary w-full" onClick={saveSlot}>Save period</button>
        </div>
      </Modal>
    </div>
  )
}
