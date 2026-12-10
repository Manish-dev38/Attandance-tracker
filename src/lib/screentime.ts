import { Capacitor, registerPlugin } from '@capacitor/core'

export interface UsageApp {
  packageName: string
  appLabel: string
  minutes: number
}

interface ScreenTimePlugin {
  hasPermission(): Promise<{ granted: boolean }>
  openSettings(): Promise<void>
  getUsageForDate(options: { date: string }): Promise<{ date: string; apps: UsageApp[] }>
  getUsageRange(options: { from: string; to: string }): Promise<{ days: Array<{ date: string; apps: UsageApp[] }> }>
}

const ScreenTime = registerPlugin<ScreenTimePlugin>('ScreenTime')

export function isScreenTimeSupported() {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export async function hasUsageAccess() {
  if (!isScreenTimeSupported()) return false
  const result = await ScreenTime.hasPermission()
  return result.granted
}

export async function openUsageSettings() {
  if (!isScreenTimeSupported()) return
  await ScreenTime.openSettings()
}

export async function getUsageForDate(date: string) {
  return ScreenTime.getUsageForDate({ date })
}

export async function getUsageRange(from: string, to: string) {
  return ScreenTime.getUsageRange({ from, to })
}
