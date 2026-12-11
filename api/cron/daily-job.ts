import type { VercelRequest, VercelResponse } from '@vercel/node'
import { app } from '../../server/index.js'

/** 16:30 UTC / 10:00 PM IST: cancellation catch-up plus automated backup. */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req, res)
}
