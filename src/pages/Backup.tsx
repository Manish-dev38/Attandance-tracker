import { useState } from 'react'
import { api, post } from '../lib/api'
import { Capacitor } from '@capacitor/core'
import { pickFile, saveFile } from '../lib/drive'
import { Card, ErrorBanner } from '../components/ui'

export function Backup() {
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const native = Capacitor.isNativePlatform()

  async function run(label: string, work: () => Promise<void>) {
    setError(''); setNotice(''); setBusy(true)
    try { await work(); setNotice(`${label} completed.`) }
    catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong') }
    finally { setBusy(false) }
  }

  async function backupJson() {
    await run('Backup', async () => {
      const data = await api('/data/backup.json')
      await saveFile('attendwise-backup.json', JSON.stringify(data, null, 2), 'application/json')
    })
  }

  async function restoreJson() {
    const file = await pickFile('.json,application/json')
    if (!file) return
    await run('Restore', async () => {
      const result = await post('/data/restore.json', JSON.parse(file.content))
      setNotice(`Restored ${result.subjects} subjects, ${result.attendance} new records, ${result.timetable} timetable slots and ${result.holidays} holidays.`)
    })
  }

  async function importCsv() {
    const file = await pickFile('.csv,text/csv')
    if (!file) return
    await run('CSV import', async () => {
      const result = await post('/data/import/attendance.csv', { csv: file.content })
      setNotice(`Imported ${result.imported} record(s). ${result.errors.length ? result.errors.slice(0, 3).join(' | ') : ''}`)
    })
  }

  async function exportCsv(kind: 'attendance' | 'subjects') {
    await run('Export', async () => {
      const text = await api<string>(`/data/export/${kind}.csv`)
      await saveFile(`attendwise-${kind}.csv`, text, 'text/csv')
    })
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-widest text-accent">Your data</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">Backup & data</h1>
        <p className="mt-1 text-sm muted">Your data lives in a private PostgreSQL database. Keep a backup on your phone or in Google Drive.</p>
      </div>
      {error && <ErrorBanner message={error} />}
      {notice && <p className="rounded-xl border border-good/30 bg-good/10 px-4 py-3 text-sm text-good">{notice}</p>}

      <Card>
        <h2 className="font-semibold">Full backup</h2>
        <p className="mt-1 text-sm muted">Includes subjects, attendance, timetable, holidays and audit history. Restore merges safely without duplicating records.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <button className="btn btn-primary" disabled={busy} onClick={backupJson}>{native ? 'Save backup to Google Drive' : 'Download backup (JSON)'}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={restoreJson}>{native ? 'Restore from Google Drive' : 'Upload backup (JSON)'}</button>
        </div>
        {native && <p className="mt-2 text-xs muted">The Android file picker shows Google Drive as a save and open location. No Google account connection is needed.</p>}
      </Card>

      <Card>
        <h2 className="font-semibold">Spreadsheets</h2>
        <p className="mt-1 text-sm muted">CSV files work in Google Sheets, Excel and the restore/import flow.</p>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <button className="btn btn-ghost" disabled={busy} onClick={() => exportCsv('attendance')}>Attendance CSV</button>
          <button className="btn btn-ghost" disabled={busy} onClick={() => exportCsv('subjects')}>Subject summary CSV</button>
          <button className="btn btn-ghost" disabled={busy} onClick={importCsv}>Import attendance CSV</button>
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Safety notes</h2>
        <ul className="mt-2 space-y-2 text-sm muted">
          <li>• Neon keeps point-in-time recovery for the hosted database.</li>
          <li>• Keep your backup file somewhere safe; it contains your attendance history.</li>
          <li>• Deleting a subject deletes its attendance records, but restore can bring them back from a backup.</li>
        </ul>
      </Card>
    </div>
  )
}
