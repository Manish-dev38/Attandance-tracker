import 'dotenv/config'
import pg from 'pg'
import { SCHEMA_SQL } from './schema.js'

const url = process.argv.includes('--test') ? process.env.DATABASE_URL_TEST : process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL

if (!url) {
  console.error('Missing database URL')
  process.exit(1)
}

const pool = new pg.Pool({ connectionString: url, max: 1 })

try {
  await pool.query(SCHEMA_SQL)
  console.log('Schema applied successfully')
} catch (error) {
  console.error('Migration failed:', error)
  process.exitCode = 1
} finally {
  await pool.end()
}
