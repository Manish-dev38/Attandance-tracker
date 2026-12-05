import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

const cached = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe')
const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(cached) ? cached : undefined,
  args: ['--no-proxy-server'],
})
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`) })
page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`))
const url = process.env.APP_LAN_URL || 'http://192.168.29.30:3001'

try {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 })
  console.log('HTTP_STATUS', response?.status())
  await page.getByRole('heading', { name: 'Attendwise' }).waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: 'Log in' }).waitFor({ timeout: 10000 })
  console.log('APP_VISIBLE_OK')
} catch (error) {
  console.log('APP_VISIBLE_FAILED', String(error))
  await page.screenshot({ path: 'screenshots/lan-failure.png', fullPage: true }).catch(() => {})
} finally {
  console.log('ERRORS', JSON.stringify(errors))
  await browser.close()
}
