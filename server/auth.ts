import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { query } from './db.js'

export interface AuthUser {
  id: string
  name: string
  email: string
  is_admin: boolean
  roll_number: string | null
}

export function isAdminEmail(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  return list.includes(email.trim().toLowerCase())
}

async function syncAdminFlag(userId: string, email: string): Promise<boolean> {
  const expected = isAdminEmail(email)
  await query('UPDATE users SET is_admin=$1 WHERE id=$2 AND is_admin<>$1', [expected, userId])
  return expected
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
      sessionToken?: string
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${derived}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected)
}

const tokenHash = (token: string) => crypto.createHash('sha256').update(token).digest('hex')

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('base64url')
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  await query(
    'INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [userId, tokenHash(token), expires],
  )
  return token
}

export function sessionCookie(res: Response, token: string) {
  res.cookie('aw_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  })
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = (req.cookies?.aw_session as string | undefined) ?? null
  if (!token) {
    res.status(401).json({ error: 'Please log in to continue' })
    return
  }
  const rows = await query<AuthUser>(
    `SELECT u.id, u.name, u.email, u.is_admin, u.roll_number FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash(token)],
  )
  if (rows.length === 0) {
    res.status(401).json({ error: 'Your session has expired. Please log in again' })
    return
  }
  const admin = await syncAdminFlag(rows[0].id, rows[0].email)
  rows[0].is_admin = admin
  req.user = rows[0]
  req.sessionToken = token
  void maybeCatchUp()
  next()
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.is_admin) {
    res.status(403).json({ error: 'Admin access required' })
    return
  }
  next()
}

/** Server-side catch-up fallback: scheduled cron is primary, this covers missed runs. */
let lastCatchUp = 0
async function maybeCatchUp() {
  if (process.env.ENABLE_LAZY_CATCHUP === 'false') return
  if (Date.now() - lastCatchUp < 10 * 60 * 1000) return
  lastCatchUp = Date.now()
  try {
    const { runCatchup } = await import('./services/cancellation.js')
    const result = await runCatchup('catchup')
    if (result.failed) console.error('Catch-up completed with failures', result)
  } catch (error) {
    console.error('Catch-up failed', error)
  }
}

const attempts = new Map<string, { count: number; until: number }>()

export function rateLimited(key: string, limit = 10, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now()
  const entry = attempts.get(key)
  if (!entry || entry.until < now) {
    attempts.set(key, { count: 1, until: now + windowMs })
    return false
  }
  entry.count++
  return entry.count > limit
}
