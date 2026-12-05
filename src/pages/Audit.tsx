import { useCallback, useEffect, useState } from 'react'
import { api, post } from '../lib/api'
import { formatDateKey } from '../../shared/time'
import { Card, EmptyState, ErrorBanner, Spinner } from '../components/ui'

interface Event {
  id: string
  action: string
  created_at: string
  attendance_date: string | null
  period_number: number | null
  subject_name: string | null
  record_status: string | null
  trigger_source: string | null
  details: Record<string, unknown>
}

const labels: Record<string, string> = {
  auto_cancelled: 'Automatically cancelled',
  manual_cancelled: 'Manually cancelled on day close',
  status_corrected: 'Status corrected',
  record_deleted: 'Record deleted',
  imported: 'Imported',
}

export function Audit() {
  const [events, setEvents] = useState<Event[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [testDate, setTestDate] = useState('')

  const load = useCallback(async () => {
    try { setEvents((await api<{ events: Event[] }>('/audit')).events) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load audit') }
    finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function runTest() {
    if (!testDate) return
    try {
      const result = await post<{ recordsCreated: number }>('/cron/test', { date: testDate })
      setNotice(`Test run created ${result.recordsCreated} cancellation record(s). Running it again is safe.`)
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Test run failed') }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Transparency</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Cancellation audit</h1>
        <p className="mt-1 text-sm muted">Every automatic closure and later correction is recorded here.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="rounded-xl border border-good/30 bg-good/10 px-4 py-2 text-sm text-good">{notice}</p>}

      <Card>
        <h2 className="mb-2 font-semibold">Test the 9 PM job</h2>
        <p className="mb-3 text-sm muted">Run the same server-side cancellation rules for a past date. Existing Present, Absent and Cancelled records are never changed.</p>
        <div className="flex flex-wrap gap-2">
          <input type="date" className="field w-auto" value={testDate} onChange={(e) => setTestDate(e.target.value)} />
          <button className="btn btn-ghost" onClick={runTest} disabled={!testDate}>Run test for this account</button>
        </div>
      </Card>

      {loading ? <Spinner /> : events.length === 0 ? (
        <EmptyState title="No audit events yet" hint="Automatic cancellations and corrections will appear here." />
      ) : (
        <Card>
          <div className="divide-y divide-line">
            {events.map((e) => (
              <div key={e.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{labels[e.action] ?? e.action}</p>
                  <p className="text-[11px] muted">{new Date(e.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
                </div>
                {e.attendance_date && (
                  <p className="mt-1 text-xs muted">{formatDateKey(e.attendance_date)} · Period {e.period_number} · {e.subject_name}{e.trigger_source ? ` · ${e.trigger_source}` : ''}{e.record_status ? ` · now ${e.record_status}` : ''}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
