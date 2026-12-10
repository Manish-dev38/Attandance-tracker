import { useCallback, useEffect, useState } from 'react'
import { api, post } from '../lib/api'
import { formatDateKey, addDaysToKey, istDateKey } from '../../shared/time'
import {
  getUsageRange,
  hasUsageAccess,
  isScreenTimeSupported,
  openUsageSettings,
  type UsageApp,
} from '../lib/screentime'
import { Card, EmptyState, ErrorBanner, Spinner } from '../components/ui'

interface TrendDay { date: string; minutes: number; shared: boolean }
interface ScreenTimeData { date: string; totalMinutes: number; shared: boolean; apps: UsageApp[]; trend: TrendDay[] }

function duration(minutes: number) {
  if (minutes <= 0) return '0m'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return hours ? `${hours}h ${rest}m` : `${rest}m`
}

export function ScreenTime() {
  const [supported, setSupported] = useState(isScreenTimeSupported())
  const [granted, setGranted] = useState(false)
  const [checking, setChecking] = useState(true)
  const [data, setData] = useState<ScreenTimeData | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      setData(await api<ScreenTimeData>('/screentime'))
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load screen time') }
  }, [])

  useEffect(() => {
    let alive = true
    async function start() {
      if (!supported) { setChecking(false); return }
      try {
        const permission = await hasUsageAccess()
        if (!alive) return
        setGranted(permission)
        if (permission) {
          const today = istDateKey()
          const from = addDaysToKey(today, -6)
          const native = await getUsageRange(from, today)
          for (const day of native.days) {
            await post('/screentime/sync', { date: day.date, apps: day.apps })
          }
          await load()
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Could not read usage stats')
      } finally { if (alive) setChecking(false) }
    }
    void start()
    return () => { alive = false }
  }, [supported, load])

  async function requestAccess() {
    try {
      await openUsageSettings()
      setNotice('Enable Usage access for Attendwise in Android Settings, then return to the app.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open Settings') }
  }

  if (!supported) {
    return (
      <div className="space-y-5">
        <div><p className="text-xs uppercase tracking-widest text-accent">Wellbeing</p><h1 className="mt-1 text-2xl font-bold tracking-tight">Screen time</h1></div>
        <Card><p className="text-sm muted">Screen time is available in the Android app only. Open Attendwise on an Android phone to see it.</p></Card>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Wellbeing</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Screen time</h1>
        <p className="mt-1 text-sm muted">See which apps take your time. Only app names and foreground minutes are read.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="text-sm text-good">{notice}</p>}
      {checking ? <Spinner /> : !granted ? (
        <Card>
          <h2 className="text-lg font-semibold">Usage access needed</h2>
          <p className="mt-2 text-sm muted">Android requires you to allow Attendwise to see app usage. No data is collected until you grant it.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={requestAccess}>Open Android Settings</button>
            <button className="btn btn-ghost" onClick={async () => { setChecking(true); const value = await hasUsageAccess(); setGranted(value); setChecking(false); if (value) await load() }}>I've granted it</button>
          </div>
        </Card>
      ) : !data ? <Spinner /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card><p className="text-xs uppercase tracking-wide muted">Today</p><p className="mt-1 text-3xl font-bold">{duration(data.totalMinutes)}</p></Card>
            <Card><p className="text-xs uppercase tracking-wide muted">Apps used</p><p className="mt-1 text-3xl font-bold">{data.apps.length}</p></Card>
            <Card><p className="text-xs uppercase tracking-wide muted">7-day average</p><p className="mt-1 text-3xl font-bold">{duration(Math.round(data.trend.reduce((s, d) => s + d.minutes, 0) / 7))}</p></Card>
          </div>

          <Card>
            <h2 className="mb-3 font-semibold">Today by app</h2>
            {data.apps.length === 0 ? <p className="text-sm muted">No app usage recorded for today yet.</p> : (
              <div className="space-y-2">
                {data.apps.map((app) => (
                  <div key={app.packageName} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel2 px-3 py-2 text-sm">
                    <span className="truncate">{app.appLabel}</span>
                    <span className="shrink-0 font-semibold">{duration(app.minutes)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="mb-3 font-semibold">Last 7 days</h2>
            <div className="flex h-32 items-end gap-2">
              {data.trend.map((day) => {
                const max = Math.max(...data.trend.map((d) => d.minutes), 1)
                return (
                  <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                    <div className="w-full rounded-t bg-accent/80" style={{ height: `${Math.max(4, (day.minutes / max) * 100)}%` }} title={`${duration(day.minutes)}`} />
                    <span className="text-[10px] muted">{formatDateKey(day.date).split(' ')[0]}</span>
                  </div>
                )
              })}
            </div>
            <p className="mt-2 text-[11px] muted">“Not shared” days show no bar rather than zero.</p>
          </Card>
        </>
      )}
    </div>
  )
}
