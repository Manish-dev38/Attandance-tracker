import { Capacitor, registerPlugin } from '@capacitor/core'
import { downloadText } from './api'

interface DriveBackupPlugin {
  saveDocument(options: { name: string; content: string; mimeType: string }): Promise<{ saved: boolean }>
  pickDocument(options: { accept: string }): Promise<{ name: string; content: string }>
}

const DriveBackup = registerPlugin<DriveBackupPlugin>('DriveBackup')

export async function saveFile(name: string, content: string, mimeType: string) {
  if (Capacitor.isNativePlatform()) {
    await DriveBackup.saveDocument({ name, content, mimeType })
    return
  }
  downloadText(name, content, mimeType)
}

function webPick(accept: string): Promise<{ name: string; content: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      resolve({ name: file.name, content: await file.text() })
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

export async function pickFile(accept = '.json,.csv,application/json,text/csv'): Promise<{ name: string; content: string } | null> {
  if (Capacitor.isNativePlatform()) {
    try { return await DriveBackup.pickDocument({ accept }) }
    catch { return null }
  }
  return webPick(accept)
}
