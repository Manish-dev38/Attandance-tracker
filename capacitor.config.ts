import type { CapacitorConfig } from '@capacitor/cli'

const androidApiUrl = process.env.ANDROID_API_URL

const config: CapacitorConfig = {
  appId: 'com.attendwise.app',
  appName: 'Attendwise',
  webDir: 'dist',
  ...(androidApiUrl ? { server: { url: androidApiUrl, cleartext: true } } : {}),
  android: {
    allowMixedContent: true,
  },
}

export default config
