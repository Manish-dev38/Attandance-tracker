import type { VercelRequest, VercelResponse } from '@vercel/node'
import { app } from '../server/index.js'

/** Vercel catch-all: preserves the original /api/... URL for the Express router. */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req, res)
}
