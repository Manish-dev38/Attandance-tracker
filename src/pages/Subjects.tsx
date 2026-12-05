import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, del } from '../lib/api'
import type { Subject } from '../lib/types'
import { Card, EmptyState, ErrorBanner, Modal, Progress, Spinner, StatusBadge, percentText, toneForState } from '../components/ui'
import { SubjectForm } from '../components/SubjectForm'

export function Subjects() {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<{ open: boolean; subject?: Subject | null }>({ open: false })
  const navigate = useNavigate()

  const load = useCallback(async () => {
    try {
      const data = await api<{ subjects: Subject[] }>('/subjects')
      setSubjects(data.subjects)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load subjects') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function remove(subject: Subject) {
    if (!window.confirm(`Delete ${subject.name} and all its attendance records? This cannot be undone.`)) return
    try { await del(`/subjects/${subject.id}`); await load() }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not delete') }
  }

  if (loading) return <Spinner />

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-accent">Manage</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Subjects</h1>
        </div>
        <button className="btn btn-primary text-sm" onClick={() => setModal({ open: true, subject: null })}>+ Add</button>
      </div>
      {error && <ErrorBanner message={error} />}
      {subjects.length === 0 ? (
        <EmptyState title="No subjects yet" hint="Add subjects with their own required percentage, historical counts, remaining classes and exam date." action={<button className="btn btn-primary text-sm" onClick={() => setModal({ open: true, subject: null })}>Add your first subject</button>} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {subjects.map((s) => (
            <Card key={s.id}>
              <div className="flex items-start justify-between gap-2">
                <button className="min-w-0 text-left" onClick={() => navigate(`/subjects/${s.id}`)}>
                  <p className="truncate font-semibold">{s.name}</p>
                  <p className="text-xs muted">{s.code} · need {s.required_percentage}%</p>
                </button>
                <StatusBadge state={s.calculation.state} />
              </div>
              <div className="mt-3 flex items-end justify-between">
                <p className="text-2xl font-bold">{percentText(s.calculation.percentage)}</p>
                <p className="text-xs muted">{s.calculation.totalAttended}/{s.calculation.totalHeld} attended</p>
              </div>
              <div className="mt-2"><Progress value={s.calculation.percentage} required={Number(s.required_percentage)} tone={toneForState(s.calculation.state)} /></div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Link className="btn btn-ghost px-3 py-1.5 text-xs" to={`/subjects/${s.id}`}>Details</Link>
                <button className="btn btn-ghost px-3 py-1.5 text-xs" onClick={() => setModal({ open: true, subject: s })}>Edit</button>
                <button className="btn btn-danger px-3 py-1.5 text-xs" onClick={() => remove(s)}>Delete</button>
                <span className="ml-auto text-xs muted">{s.calculation.safeLeaves} safe leaves</span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modal.open} onClose={() => setModal({ open: false })} title={modal.subject ? `Edit ${modal.subject.name}` : 'Add subject'}>
        <SubjectForm
          key={modal.subject?.id ?? 'new'}
          subject={modal.subject}
          onCancel={() => setModal({ open: false })}
          onDone={async () => { setModal({ open: false }); await load() }}
        />
      </Modal>
    </div>
  )
}
