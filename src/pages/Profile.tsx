import { useEffect, useState } from 'react'
import { api, put } from '../lib/api'
import { useAuth } from '../lib/auth'
import { Card, ErrorBanner } from '../components/ui'

export function Profile() {
  const { user, setUser } = useAuth()
  const [roll, setRoll] = useState(user?.roll_number ?? '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { setRoll(user?.roll_number ?? '') }, [user?.roll_number])

  async function save() {
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await api<{ user: typeof user }>('/profile/roll-number', {
        method: 'PUT',
        body: JSON.stringify({ rollNumber: roll || null }),
        headers: { 'Content-Type': 'application/json' },
      })
      setUser(result.user)
      setNotice('Roll number saved.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save') } finally { setBusy(false) }
  }

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Account</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Profile</h1>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="text-sm text-good">{notice}</p>}
      <Card>
        <p className="text-sm font-medium">{user?.name}</p>
        <p className="text-xs muted">{user?.email}</p>
        <div className="mt-5">
          <label className="label">Full roll number</label>
          <input className="field" value={roll} onChange={(e) => setRoll(e.target.value)} placeholder="e.g. 2026CS041" />
          <p className="mt-2 text-xs muted">Your admin uses the last three digits for quick bulk marking. This is unique across all students.</p>
          <button className="btn btn-primary mt-3" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save roll number'}</button>
        </div>
      </Card>
    </div>
  )
}
