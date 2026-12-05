import type { ReactNode } from 'react'
import type { State } from '../lib/types'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>
}

export function Spinner() {
  return <div className="flex min-h-[40vh] items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" /></div>
}

export function ErrorBanner({ message }: { message: string }) {
  return <div className="mb-4 rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">{message}</div>
}

export function EmptyState({ title, hint, action }: { title: string; hint: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-10 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-panel2 text-xl text-accent">✦</div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-sm text-sm muted">{hint}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function StatusBadge({ state }: { state: State }) {
  const styles: Record<State, string> = {
    Safe: 'border-good/40 bg-good/10 text-good',
    'At Risk': 'border-warn/40 bg-warn/10 text-warn',
    Critical: 'border-bad/40 bg-bad/10 text-bad',
    'No Data': 'border-line bg-panel2 text-muted',
  }
  return <span className={`chip ${styles[state]}`}>{state}</span>
}

export function Progress({ value, required, tone = 'accent' }: { value: number | null; required?: number; tone?: 'accent' | 'good' | 'warn' | 'bad' }) {
  const pct = Math.max(0, Math.min(100, value ?? 0))
  const colors = { accent: 'bg-accent', good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad' }
  return (
    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-panel2">
      <div className={`h-full rounded-full ${colors[tone]} transition-[width]`} style={{ width: `${pct}%` }} />
      {required !== undefined && (
        <div className="absolute top-0 h-full w-0.5 bg-slate-300/70" style={{ left: `${Math.min(100, required)}%` }} />
      )}
    </div>
  )
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-panel p-5 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="rounded-lg px-2 py-1 text-xl muted" onClick={onClose} aria-label="Close">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel2 px-3 py-3">
      <p className="text-[11px] uppercase tracking-wide muted">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
      {hint && <p className="text-[11px] muted">{hint}</p>}
    </div>
  )
}

export function percentText(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

export function toneForState(state: State): 'accent' | 'good' | 'warn' | 'bad' {
  return state === 'Safe' ? 'good' : state === 'At Risk' ? 'warn' : state === 'Critical' ? 'bad' : 'accent'
}
