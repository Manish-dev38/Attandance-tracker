import { useState, type FormEvent } from 'react'
import { post, put } from '../lib/api'
import type { Subject } from '../lib/types'
import { ErrorBanner } from './ui'

const empty = {
  name: '', code: '', requiredPercentage: 75,
  historicalHeld: 0, historicalAttended: 0, remainingClasses: 0, examDate: '',
}

export function SubjectForm({ subject, onDone, onCancel }: { subject?: Subject | null; onDone: () => void; onCancel: () => void }) {
  const [form, setForm] = useState({
    name: subject?.name ?? empty.name,
    code: subject?.code ?? empty.code,
    requiredPercentage: Number(subject?.required_percentage ?? 75),
    historicalHeld: subject?.historical_held ?? 0,
    historicalAttended: subject?.historical_attended ?? 0,
    remainingClasses: subject?.remaining_classes ?? 0,
    examDate: subject?.exam_date ?? '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form, value: string | number) => setForm((f) => ({ ...f, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const payload = { ...form, examDate: form.examDate || null }
      if (subject) await put(`/subjects/${subject.id}`, payload)
      else await post('/subjects', payload)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save subject')
    } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {error && <ErrorBanner message={error} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Subject name</label><input className="field" required value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Mathematics" /></div>
        <div><label className="label">Subject code</label><input className="field" required value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="MA101" /></div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div><label className="label">Required %</label><input className="field" type="number" min={0} max={100} step="0.5" value={form.requiredPercentage} onChange={(e) => set('requiredPercentage', Number(e.target.value))} /></div>
        <div><label className="label">Past classes held</label><input className="field" type="number" min={0} value={form.historicalHeld} onChange={(e) => set('historicalHeld', Number(e.target.value))} /></div>
        <div><label className="label">Past attended</label><input className="field" type="number" min={0} value={form.historicalAttended} onChange={(e) => set('historicalAttended', Number(e.target.value))} /></div>
        <div><label className="label">Remaining classes</label><input className="field" type="number" min={0} value={form.remainingClasses} onChange={(e) => set('remainingClasses', Number(e.target.value))} /></div>
        <div className="col-span-2 sm:col-span-1"><label className="label">Exam date</label><input className="field" type="date" value={form.examDate} onChange={(e) => set('examDate', e.target.value)} /></div>
      </div>
      <p className="text-xs muted">Past attended cannot exceed past held. Cancelled classes are never counted.</p>
      <div className="flex gap-2 pt-2">
        <button type="button" className="btn btn-ghost flex-1" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : subject ? 'Save changes' : 'Add subject'}</button>
      </div>
    </form>
  )
}
