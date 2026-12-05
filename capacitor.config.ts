import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.attendwise.app',
  appName: 'Attendwise',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
  },
}

export default config
