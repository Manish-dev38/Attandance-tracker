import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { User } from '../lib/types'
import { ErrorBanner } from '../components/ui'

export function Login() {
  const { user, loading, setUser } = useAuth()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (loading) return <div className="flex min-h-screen items-center justify-center muted">Loading…</div>
  if (user) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await api<{ user: User }>(`/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(mode === 'register' ? { name, email, password } : { email, password }),
      })
      setUser(result.user)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to continue')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ink px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-2xl font-black text-black">A</div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight">Attendwise</h1>
          <p className="mt-2 text-sm muted">Know your attendance. Plan your leave.<br />Your data stays private to you.</p>
        </div>

        <form onSubmit={submit} className="card space-y-4">
          {error && <ErrorBanner message={error} />}
          {mode === 'register' && (
            <div>
              <label className="label">Your name</label>
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} placeholder="e.g. Manish" />
            </div>
          )}
          <div>
            <label className="label">Email</label>
            <input className="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" autoCapitalize="none" />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters" />
          </div>
          <button className="btn btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}</button>
          <p className="text-center text-xs muted">
            {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
            <button type="button" className="font-semibold text-accent" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>
              {mode === 'login' ? 'Create an account' : 'Log in'}
            </button>
          </p>
        </form>
        <p className="mt-6 text-center text-[11px] muted">Attendance is recorded in India Standard Time (Asia/Kolkata).</p>
      </div>
    </div>
  )
}
