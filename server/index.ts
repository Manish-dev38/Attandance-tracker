import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cookieParser from 'cookie-parser'
import express from 'express'
import { api } from './routes.js'

export const app = express()

app.disable('x-powered-by')

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  next()
})

app.use(express.json({ limit: '5mb' }))
app.use(cookieParser())
app.get('/api/health', (_req, res) => res.json({ ok: true, timeZone: 'Asia/Kolkata' }))
app.use('/api', api)

app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found' }))

const here = path.dirname(fileURLToPath(import.meta.url))
const dist = path.resolve(here, '../dist')
app.use(express.static(dist))
app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))

app.use((error: Error & { status?: number; code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error.code === '23505') {
    res.status(409).json({ error: 'A record with these details already exists' })
    return
  }
  if (error.code === '23514' || error.code === '23503') {
    res.status(400).json({ error: 'The data violates a validation rule' })
    return
  }
  if (!error.status) console.error(error)
  res.status(error.status ?? 500).json({ error: error.status ? error.message : 'Something went wrong. Please try again' })
})

export function startServer() {
  const port = Number(process.env.PORT ?? 3001)
  app.listen(port, '0.0.0.0', () => console.log(`Attendwise API listening on http://0.0.0.0:${port}`))
}

if (process.env.VERCEL !== '1' && process.env.NO_LISTEN !== '1') startServer()
