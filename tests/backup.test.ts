import 'dotenv/config'
import assert from 'node:assert/strict'
import test from 'node:test'

process.env.DATABASE_URL = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL

const { runAutomatedBackup, buildFullBackup } = await import('../server/services/backup')
const { query, pool } = await import('../server/db')

function stubDrive(initial: Array<{ id: string; name: string }> = []) {
  const files = [...initial]
  let uploaded = ''
  return {
    files,
    get uploaded() { return uploaded },
    async upload(name: string, content: string) {
      uploaded = content
      const file = { id: `id-${name}`, name }
      files.unshift(file)
      return file
    },
    async list() { return [...files] },
    async remove(id: string) {
      const index = files.findIndex((f) => f.id === id)
      if (index >= 0) files.splice(index, 1)
    },
    async download() { return uploaded },
  }
}

test('full backup contains data but no credentials', async () => {
  const backup = await buildFullBackup()
  const text = JSON.stringify(backup)
  assert.ok(text.includes('"users"'))
  assert.ok(text.includes('"attendance"'))
  assert.equal(text.includes('password_hash'), false)
  assert.equal(text.includes('token_hash'), false)
})

test('automated backup uploads, audits and prunes beyond 150 files', async () => {
  const old = [{ id: 'duplicate', name: 'attendwise-backup-2026-12-11.json' }, ...Array.from({ length: 160 }, (_, i) => ({
    id: `old-${i}`,
    name: `attendwise-backup-2025-01-${String((i % 28) + 1).padStart(2, '0')}.json`,
  }))]
  const drive = stubDrive(old)
  const result = await runAutomatedBackup(drive, '2026-12-11')
  assert.equal(result.ok, true)
  assert.equal(result.name, 'attendwise-backup-2026-12-11.json')
  assert.equal(drive.files.length, 150)
  assert.equal(drive.uploaded.includes('password_hash'), false)
  const audit = await query("SELECT action FROM audit_events WHERE action='automated_backup_created' ORDER BY created_at DESC LIMIT 1")
  assert.equal(audit.length, 1)
  await query("DELETE FROM audit_events WHERE action='automated_backup_created'")
  await pool.end()
})
