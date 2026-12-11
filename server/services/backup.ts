import { JWT, OAuth2Client } from 'google-auth-library'
import { istDateKey } from '../../shared/time.js'
import { query } from '../db.js'

export interface DriveFile { id: string; name: string; size?: number }
export interface DriveClient {
  upload(name: string, content: string): Promise<DriveFile>
  list(): Promise<DriveFile[]>
  remove(id: string): Promise<void>
  download(id: string): Promise<string>
}

export function buildFileName(date = istDateKey()) {
  return `attendwise-backup-${date}.json`
}

export async function buildFullBackup() {
  const [users, subjects, attendance, semesters, semesterPeriods, timetable, holidays, screenTime, cancellationRuns, audit] = await Promise.all([
    query('SELECT id, name, email, roll_number, is_admin, created_at FROM users ORDER BY created_at'),
    query('SELECT * FROM subjects ORDER BY created_at'),
    query('SELECT * FROM attendance_records ORDER BY attendance_date, period_number'),
    query('SELECT * FROM semesters ORDER BY start_date'),
    query('SELECT * FROM semester_periods ORDER BY period_number'),
    query('SELECT * FROM timetable ORDER BY weekday, period_number'),
    query('SELECT * FROM holidays ORDER BY holiday_date'),
    query('SELECT * FROM screen_time_daily ORDER BY usage_date'),
    query('SELECT * FROM cancellation_runs ORDER BY created_at'),
    query('SELECT * FROM audit_events ORDER BY created_at'),
  ])
  return {
    format: 'attendwise-backup',
    version: 3,
    scope: 'all-accounts',
    exportedAt: new Date().toISOString(),
    timezone: 'Asia/Kolkata',
    users,
    subjects,
    attendance,
    semesters,
    semesterPeriods,
    timetable,
    holidays,
    screenTime,
    cancellationRuns,
    audit,
  }
}

class GoogleDriveClient implements DriveClient {
  private folderId = process.env.GOOGLE_DRIVE_FOLDER_ID ?? ''
  private client: JWT | OAuth2Client | null = null

  private auth() {
    if (!this.client) {
      if (!this.folderId) throw new Error('Google Drive backup is not configured')
      const refreshToken = process.env.GOOGLE_OAUTH_REFRESH_TOKEN
      const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID
      const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET
      if (refreshToken && clientId && clientSecret) {
        const oauth = new OAuth2Client(clientId, clientSecret)
        oauth.setCredentials({ refresh_token: refreshToken })
        this.client = oauth
      } else {
        const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
        if (!raw) throw new Error('Google Drive backup is not configured')
        const credentials = JSON.parse(raw) as { client_email: string; private_key: string }
        this.client = new JWT({
          email: credentials.client_email,
          key: credentials.private_key,
          scopes: ['https://www.googleapis.com/auth/drive.file'],
        })
      }
    }
    return this.client
  }

  private async token() {
    const result = await this.auth().getAccessToken()
    if (!result.token) throw new Error('Could not obtain Google Drive access token')
    return result.token
  }

  async upload(name: string, content: string): Promise<DriveFile> {
    const boundary = 'attendwise-backup-boundary'
    const metadata = JSON.stringify({ name, parents: [this.folderId] })
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`
    const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size', {
      method: 'POST',
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    if (!response.ok) throw new Error(`Drive upload failed: ${response.status} ${await response.text()}`)
    return response.json() as Promise<DriveFile>
  }

  async list(): Promise<DriveFile[]> {
    const params = new URLSearchParams({
      q: `'${this.folderId}' in parents and name starts with 'attendwise-backup-' and trashed = false`,
      fields: 'files(id,name,size)',
      orderBy: 'name desc',
      pageSize: '1000',
    })
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${await this.token()}` },
    })
    if (!response.ok) throw new Error(`Drive list failed: ${response.status} ${await response.text()}`)
    const data = await response.json() as { files?: DriveFile[] }
    return data.files ?? []
  }

  async remove(id: string) {
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${await this.token()}` },
    })
    if (!response.ok) throw new Error(`Drive delete failed: ${response.status} ${await response.text()}`)
  }

  async download(id: string) {
    const response = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
      headers: { Authorization: `Bearer ${await this.token()}` },
    })
    if (!response.ok) throw new Error(`Drive download failed: ${response.status} ${await response.text()}`)
    return response.text()
  }
}

export function getDriveClient(): DriveClient {
  return new GoogleDriveClient()
}

async function writeAudit(action: string, details: Record<string, unknown>) {
  const users = await query<{ id: string }>('SELECT id FROM users ORDER BY created_at LIMIT 1')
  if (!users.length) return
  await query(
    `INSERT INTO audit_events (user_id, actor_user_id, action, details) VALUES ($1,NULL,$2,$3)`,
    [users[0].id, action, JSON.stringify(details)],
  )
}

export async function runAutomatedBackup(client: DriveClient = getDriveClient(), date = istDateKey()) {
  try {
    const data = await buildFullBackup()
    const content = JSON.stringify(data)
    const name = buildFileName(date)
    const existing = await client.list()
    for (const duplicate of existing.filter((item) => item.name === name)) {
      await client.remove(duplicate.id)
    }
    const file = await client.upload(name, content)
    const files = await client.list()
    let deleted = 0
    for (const old of files.slice(150)) {
      await client.remove(old.id)
      deleted++
    }
    await writeAudit('automated_backup_created', {
      name,
      fileId: file.id,
      users: data.users.length,
      attendance: data.attendance.length,
      deletedOld: deleted,
    })
    return { ok: true, name, fileId: file.id, deletedOld: deleted }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await writeAudit('automated_backup_failed', { date, error: message })
    return { ok: false, error: message }
  }
}

export async function listAutomatedBackups(client: DriveClient = getDriveClient()) {
  const files = await client.list()
  return files.map((file) => ({ ...file, date: file.name.replace(/^attendwise-backup-|\.json$/g, '') }))
}

export async function downloadAutomatedBackup(id: string, client: DriveClient = getDriveClient()) {
  return client.download(id)
}
