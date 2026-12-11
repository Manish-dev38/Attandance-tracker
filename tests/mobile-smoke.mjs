import 'dotenv/config'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

const cached = path.join(os.homedir(), 'AppData/Local/ms-playwright/chromium-1254/chrome-win64/chrome.exe')
const executablePath = fs.existsSync(cached) ? cached : undefined
const email = `mobile-smoke-${Date.now()}@example.com`
const password = 'mobiletest123'
const base = 'http://127.0.0.1:5173'
fs.mkdirSync('screenshots', { recursive: true })
const browser = await chromium.launch({ headless: true, executablePath })
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('response', (r) => { if (r.url().includes('/api/')) console.log('API', r.status(), r.url()) })
page.on('console', (m) => {
  if (m.type() === 'error') {
    const text = m.text()
    // Initial /auth/me probe is a 401 by design; favicon 404 is cosmetic.
    if (!text.includes('401 (Unauthorized)') && !text.includes('404 (Not Found)')) errors.push(text)
  }
})

function log(step) { console.log(`✓ ${step}`) }

try {
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByPlaceholder('e.g. Manish').fill('Mobile Tester')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByPlaceholder('At least 8 characters').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('heading', { name: 'Your attendance' }).waitFor()
  log('register and dashboard render at 390x844')

  const bottomNavVisible = await page.getByRole('navigation').last().isVisible()
  const sidebarVisible = await page.locator('aside').isVisible()
  if (!bottomNavVisible || sidebarVisible) throw new Error('Mobile navigation is wrong')
  log('bottom navigation visible, sidebar hidden')

  await page.getByRole('link', { name: /Subjects/ }).click()
  await page.getByRole('button', { name: '+ Add' }).click()
  await page.getByPlaceholder('Mathematics').fill('Mathematics')
  await page.getByPlaceholder('MA101').fill('MA101')
  await page.locator('input[type=number]').nth(1).fill('20')
  await page.getByRole('button', { name: 'Add subject' }).click()
  await page.locator('div.card').filter({ hasText: 'Mathematics' }).first().waitFor()
  log('add subject through mobile UI')

  await page.getByRole('button', { name: /Menu/ }).click()
  await page.screenshot({ path: 'screenshots/mobile-menu.png' })
  await page.getByRole('link', { name: /Semesters/ }).click()
  await page.getByRole('button', { name: /New semester/ }).click()
  await page.getByPlaceholder('6th Semester 2026-27').fill('Mobile Smoke Semester')
  await page.locator('input[type=date]').first().fill('2026-01-01')
  await page.locator('input[type=date]').nth(1).fill('2027-12-31')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  const istDay = new Date(Date.now() + 330 * 60000).getUTCDay()
  await page.locator('textarea').first().fill(`${dayNames[istDay]} 1=Mathematics`)
  await page.getByRole('button', { name: 'Save timetable' }).click()
  const weekdayValue = ((istDay + 6) % 7) + 1
  const shortDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  await page.getByRole('button', { name: shortDays[weekdayValue - 1], exact: true }).click()
  await page.locator('div.card').filter({ hasText: 'P1 · Mathematics' }).first().waitFor()
  log('create semester and configure a timetable period')

  await page.getByRole('link', { name: /Day/ }).click()
  await page.getByRole('heading', { name: 'Mark attendance' }).waitFor()
  await page.getByRole('button', { name: 'Present', exact: true }).first().waitFor()
  await page.screenshot({ path: 'screenshots/mobile-day.png' })
  await page.getByRole('button', { name: 'Present', exact: true }).first().click()
  await page.getByText('Period 1 marked present.').waitFor()
  log('mark a class present with one tap')

  await page.getByRole('link', { name: /Home/ }).click({ force: true })
  await page.getByText('100.0%').first().waitFor()
  log('dashboard uses the active semester and recalculates')

  await page.screenshot({ path: 'screenshots/mobile-dashboard.png', fullPage: true })
  if (errors.length) throw new Error(`Browser errors: ${errors.join(' | ')}`)
  console.log('MOBILE_SMOKE_OK')
} catch (error) {
  console.error('MOBILE_SMOKE_FAILED', error)
  await page.screenshot({ path: 'screenshots/mobile-failure.png', fullPage: true }).catch(() => {})
  process.exitCode = 1
} finally {
  const { query, pool } = await import('../server/db.ts')
  await query('DELETE FROM users WHERE email=$1', [email])
  await pool.end()
  await browser.close()
}
