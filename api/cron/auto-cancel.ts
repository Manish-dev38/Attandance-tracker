import type { VercelRequest, VercelResponse } from '@vercel/node'
import { app } from '../../server/index.js'

/** Dedicated Vercel Cron entry point for the 9 PM IST cancellation job. */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return app(req, res)
}
