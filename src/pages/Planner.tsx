import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { formatDateKey } from '../../shared/time'
import type { Calculation, Subject } from '../lib/types'
import { Card, EmptyState, ErrorBanner, Progress, Spinner, percentText, toneForState } from '../components/ui'

interface PlannerSubject {
  id: string; name: string; code: string; examDate: string | null
  remainingClasses: number; calculation: Calculation
}

export function Planner() {
  const [subjects, setSubjects] = useState<PlannerSubject[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api<{ subjects: PlannerSubject[] }>('/planner')
      .then((r) => setSubjects(r.subjects))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <Spinner />
  if (error) return <ErrorBanner message={error} />

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Planning</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Exam planner</h1>
        <p className="mt-1 text-sm muted">Test a leave before you take it. Projections use your own requirement and remaining classes.</p>
      </div>

      {subjects.length === 0 ? (
        <EmptyState title="No subjects to plan" hint="Add subjects and exam dates first." action={<Link to="/subjects" className="btn btn-primary text-sm">Add subjects</Link>} />
      ) : subjects.map((s) => {
        const c = s.calculation
        return (
          <Card key={s.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{s.name} <span className="muted">· {s.code}</span></p>
                <p className="text-xs muted">{s.examDate ? `Exam ${formatDateKey(s.examDate)}` : 'No exam date set'} · {s.remainingClasses} classes left · need {c.requiredPercentage}%</p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">{percentText(c.percentage)}</p>
                <p className="text-xs muted">{c.safeLeaves} safe leaves</p>
              </div>
            </div>
            <div className="mt-2"><Progress value={c.percentage} required={c.requiredPercentage} tone={toneForState(c.state)} /></div>

            <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide muted">Leave simulator</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[0, 1, 2, 3].map((missed) => {
                const scenario = c.scenarios[missed]
                return (
                  <div key={missed} className={`rounded-xl border px-3 py-2 ${scenario.meetsRequirement ? 'border-line bg-panel2' : 'border-bad/50 bg-bad/10'}`}>
                    <p className="text-[11px] muted">{missed === 0 ? 'Attend all' : `Miss ${missed}`}</p>
                    <p className={`text-lg font-semibold ${scenario.meetsRequirement ? '' : 'text-bad'}`}>{percentText(scenario.projectedPercentage)}</p>
                  </div>
                )
              })}
              <div className="rounded-xl border border-good/40 bg-good/10 px-3 py-2">
                <p className="text-[11px] muted">Best case</p>
                <p className="text-lg font-semibold text-good">{percentText(c.percentageIfAttendAll)}</p>
              </div>
            </div>
            {c.scenarios.slice(1, 4).some((s) => !s.meetsRequirement) && (
              <p className="mt-3 rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">Warning: at least one planned leave would drop you below {c.requiredPercentage}%.</p>
            )}
            {!c.canReachTarget && (
              <p className="mt-2 rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">Even perfect future attendance cannot reach the target.</p>
            )}
            <Link to="/subjects" className="mt-3 inline-block text-xs font-semibold text-accent">Edit exam date or remaining classes →</Link>
          </Card>
        )
      })}
    </div>
  )
}
